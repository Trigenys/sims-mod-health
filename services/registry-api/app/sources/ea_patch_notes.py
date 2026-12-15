"""Bounded publisher-only collection. Stage candidates, never mutate production."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import unicodedata
from datetime import date, datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import httpx

from app.services.game_patch_history import load_history

ROOT = "https://www.ea.com/games/the-sims/the-sims-4/news"
MAX_BYTES = 4_000_000
MAX_PAGES = 240
LIVE_SAMPLE_URLS = (ROOT + "/update-12-10-2026", ROOT + "/update-3-17-2026")
ARTICLE = re.compile(r"^/(?:(?:en|en-us|fr|fr-fr)/)?games/the-sims/the-sims-4/news/update-\d{1,2}-\d{1,2}-\d{2,4}/?$")
# Older EA content has been indexed under other official EA news paths.
# Only explicitly reviewed exact aliases are accepted; never crawl other games.
REVIEWED_ALIASES = frozenset({
    "https://www.ea.com/games/battlefield/news/update-notes-jan-21-2021",
    "https://www.ea.com/games/battlefield/news/update-3-23-2021",
    "https://www.ea.com/ea-studios/motive/news/update-4-27-2021",
    "https://www.ea.com/games/battlefield/news/update-4-28-2021",
    "https://www.ea.com/ea-studios/motive/news/update-5-27-2021",
    "https://www.ea.com/ko-kr/news/update-8-24-2021",
    "https://www.ea.com/games/battlefield/news/update-9-21-2021",
    "https://www.ea.com/fr-fr/news/update-11-30-2021",
    "https://www.ea.com/ea-studios/motive/news/update-01-25-2022",
    "https://www.ea.com/games/battlefield/news/update-notes-june-4-2020",
    "https://www.ea.com/news/update-notes-nov-17-2020",
    "https://www.ea.com/games/battlefield/news/update-notes-dec-14-2020",
})
# Known literal subtitles from individually reviewed publisher pages. Never
# accept arbitrary prose between a date and a version label.
REVIEWED_SUBTITLES = {
    "https://www.ea.com/games/battlefield/news/update-notes-june-4-2020": "Fixes for loading Save Games.",
    "https://www.ea.com/news/update-notes-nov-17-2020": "Stability Improvements",
    "https://www.ea.com/games/battlefield/news/update-notes-dec-14-2020": "Important Update",
}
DATE = re.compile(r"\bUpdate\s*:?\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})\b", re.I)
DATE_FR = re.compile(r"\bMise à jour(?: du)?\s*:?\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})\b", re.I)
BUILD = re.compile(r"\b(PC|Windows|Mac)\s*(?:Version\s*)?[:\-–]?\s*(1\.\d+\.\d+\.\d+)\b", re.I)


def allowed_article(url: str) -> bool:
    p = urlsplit(url)
    return p.scheme == "https" and p.netloc == "www.ea.com" and not p.query and not p.fragment and (bool(ARTICLE.fullmatch(p.path)) or url in REVIEWED_ALIASES)


class Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.hidden = 0
        self.text: list[str] = []
        self.links: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "template", "noscript"}:
            self.hidden += 1
        if tag == "a" and not self.hidden:
            href = dict(attrs).get("href")
            if href:
                self.links.append(href)

    def handle_endtag(self, tag):
        if tag in {"script", "style", "template", "noscript"} and self.hidden:
            self.hidden -= 1

    def handle_data(self, data):
        if not self.hidden:
            self.text.append(data)


def parse_page(html: str) -> Page:
    page = Page()
    page.feed(html)
    return page


def discover_links(html: str) -> set[str]:
    return {url for href in parse_page(html).links if allowed_article(url := urljoin(ROOT + "/", href))}


def parse_article(url: str, html: str) -> list[dict]:
    if not allowed_article(url):
        raise ValueError("unapproved publisher article URL")
    visible = " ".join(parse_page(html).text)
    visible = "".join(ch for ch in unicodedata.normalize("NFKC", visible) if unicodedata.category(ch) != "Cf")
    if re.search(r"we (?:are|'re) sorry, we can't seem to find the page", visible, re.I):
        raise ValueError("publisher soft 404")
    # An EA article can contain consecutive desktop and console update dates.
    # A console-only date must never be attached to a PC/Mac build.
    console_date = re.compile(r"\bConsole\s+" + DATE.pattern, re.I)
    desktop_date = re.compile(r"\b(?:PC\s*/\s*Mac|PC|Windows|Mac)\s+" + DATE.pattern, re.I)
    if console_date.search(visible):
        if not desktop_date.search(visible):
            raise ValueError("console date without explicit desktop date")
        visible = console_date.sub(" ", visible)
    dates = sorted([(match, False) for match in DATE.finditer(visible)] + [(match, True) for match in DATE_FR.finditer(visible)], key=lambda item: item[0].start())
    if not dates:
        raise ValueError("explicit update date missing")
    headers: dict[tuple[str, str], str] = {}
    for i, (match, day_first) in enumerate(dates):
        # The headline can repeat the date before the actual platform header.
        # Never cross the next dated header or arbitrary prose to find a build.
        stop = min(match.end() + 400, dates[i + 1][0].start() if i + 1 < len(dates) else len(visible))
        header = visible[match.end():stop]
        first = BUILD.search(header)
        if not first:
            continue
        preamble = header[:first.start()].strip()
        # Some official notes print a console version before PC/Mac. Consume
        # only an explicit numeric console header, never arbitrary prose.
        preamble = re.sub(r"^(?:Console|Consoles)\s*:\s*(?:Version\s*)?\d+(?:\.\d+){1,3}\s*[/;–—-]?\s*", "", preamble, count=1, flags=re.I)
        allowed_subtitle = REVIEWED_SUBTITLES.get(url)
        if not re.fullmatch(r"[\s:;–—\-]*", preamble) and preamble != allowed_subtitle:
            continue
        m, day, y = map(int, match.groups())
        if day_first:
            m, day = day, m
        if len(match.group(3)) == 2:
            y += 2000  # The Sims 4 was released in 2014.
        if not 2014 <= y <= 2100:
            raise ValueError("update year outside supported range")
        released = date(y, m, day).isoformat()
        last_end = first.start()
        for entry in BUILD.finditer(header, first.start()):
            if not re.fullmatch(r"[\s/|,;:–—\-]*", header[last_end:entry.start()]):
                break
            platform = "mac" if entry[1].lower() == "mac" else "windows"
            key = (released, platform)
            if key in headers and headers[key] != entry[2]:
                raise ValueError("conflicting platform builds in header")
            headers[key] = entry[2]
            last_end = entry.end()
    if not headers:
        raise ValueError("explicit platform build missing")
    if len({day for day, platform in headers}) != 1:
        raise ValueError("conflicting dated platform headers")
    released = next(iter(headers))[0]
    found = {platform: version for (_, platform), version in headers.items()}
    return [
        {"platform": platform, "version": version, "released_on": released,
         "source_url": url, "page_sha256": hashlib.sha256(html.encode("utf-8")).hexdigest()}
        for platform, version in sorted(found.items())
    ]


def date_urls(history: dict) -> set[str]:
    result = set()
    for entry in history["archive"]:
        day = date.fromisoformat(entry["reported_date"])
        result.add(f"{ROOT}/update-{day.month}-{day.day}-{day.year}")
    for entry in [*history.get("community_builds", []), *history.get("numbered_builds", [])]:
        day = date.fromisoformat(entry["released_on"])
        result.add(f"{ROOT}/update-{day.month}-{day.day}-{day.year}")
    return result


def fetch(client: httpx.Client, url: str) -> str:
    if url != ROOT and not allowed_article(url):
        raise ValueError("unapproved URL")
    with client.stream("GET", url, follow_redirects=False) as response:
        response.raise_for_status()
        if "html" not in response.headers.get("content-type", "").lower():
            raise ValueError("unexpected content type")
        chunks = bytearray()
        for chunk in response.iter_bytes():
            chunks.extend(chunk)
            if len(chunks) > MAX_BYTES:
                raise ValueError("page size limit exceeded")
        return chunks.decode(response.encoding or "utf-8", errors="replace")


def article_variants(url: str) -> list[str]:
    """Try dated aliases without changing the publisher's date or build facts."""
    match = re.search(r"/update-(\d{1,2})-(\d{1,2})-(\d{4})/?$", url)
    if not match or url in REVIEWED_ALIASES:
        return [url]
    month, day, year = map(int, match.groups())
    root = url[:match.start()]
    return list(dict.fromkeys([url, f"{root}/update-{month:02d}-{day:02d}-{year}", f"{root}/update-{month}-{day:02d}-{year}", f"{root}/update-{month:02d}-{day}-{year}"]))


def fetch_article(client: httpx.Client, url: str) -> list[dict]:
    last_error = None
    for candidate in article_variants(url):
        try:
            return parse_article(candidate, fetch(client, candidate))
        except httpx.HTTPStatusError as error:
            if error.response.status_code not in {404, 410}:
                raise
            last_error = error
        except ValueError as error:
            last_error = error
    if last_error:
        raise last_error
    raise ValueError("No article variant")


def gap_urls(history: dict, year: int | None = None) -> list[str]:
    """Plan unique dates with at least one unmatched numbered platform build."""
    confirmed = {(row["platform"], row["version"]) for row in history["official_builds"]}
    dates = {
        date.fromisoformat(row["released_on"])
        for row in history.get("numbered_builds", [])
        if (row["platform"], row["version"]) not in confirmed
        and (year is None or int(row["released_on"][:4]) == year)
    }
    return [f"{ROOT}/update-{day.month}-{day.day}-{day.year}" for day in sorted(dates, reverse=True)]


def collect(client: httpx.Client, history: dict, mode: str = "recent", *,
            year: int | None = None, max_pages: int = MAX_PAGES,
            batch: int = 0) -> dict:
    if not 1 <= max_pages <= MAX_PAGES:
        raise ValueError("invalid page budget")
    if batch < 0 or (batch and mode != "gaps"):
        raise ValueError("invalid gap batch")
    if year is not None and (mode != "gaps" or not 2014 <= year <= 2100):
        raise ValueError("year filter requires gaps mode and a supported year")
    errors: list[dict] = []
    urls: set[str] = set()
    if mode == "sample":
        urls.update(LIVE_SAMPLE_URLS)
    elif mode == "gaps":
        urls.update(gap_urls(history, year))
    else:
        try:
            urls.update(discover_links(fetch(client, ROOT)))
        except (httpx.HTTPError, ValueError) as error:
            errors.append({"url": ROOT, "reason": str(error)})
    if mode == "historical":
        urls.update(date_urls(history))
    # Revisit known recent source pages, including articles absent from the hub.
    if mode not in {"sample", "gaps"}:
        urls.update(row["source_url"] for row in history["official_builds"]
                    if allowed_article(row["source_url"]) and (mode == "historical" or row["released_on"] >= "2026-01-01"))
    known = {(r["platform"], r["version"]): r for r in history["official_builds"]}
    candidates, matches, conflicts = [], [], []
    observed: dict[tuple[str, str], dict] = {}
    ordered_urls = gap_urls(history, year) if mode == "gaps" else sorted(urls, reverse=True)
    # Rotate through disjoint slices of the current immutable plan. A failed
    # first slice must not starve older dates indefinitely.
    batch_count = max(1, (len(ordered_urls) + max_pages - 1) // max_pages)
    batch_index = batch % batch_count if mode == "gaps" else 0
    offset = batch_index * max_pages
    selected_urls = ordered_urls[offset:offset + max_pages]
    for url in selected_urls:
        try:
            rows = fetch_article(client, url)
        except (httpx.HTTPError, ValueError) as error:
            errors.append({"url": url, "reason": str(error)})
            continue
        for row in rows:
            key = row["platform"], row["version"]
            previous = known.get(key) or observed.get(key)
            if previous:
                if previous["released_on"] != row["released_on"]:
                    conflicts.append({"existing": previous, "observed": row})
                else:
                    matches.append(row)
            else:
                candidates.append(row)
                observed[key] = row
    # Different builds for a platform on one date require review, even if both
    # are real hotfixes. Preserve each observation rather than choose a winner.
    by_day: dict[tuple[str, str], list[dict]] = {}
    for row in [*known.values(), *candidates]:
        by_day.setdefault((row["platform"], row["released_on"]), []).append(row)
    for rows in by_day.values():
        if len({r["version"] for r in rows}) > 1:
            conflicts.append({"same_day_builds": rows})
    exact = {r["version"] for r in [*known.values(), *candidates]}
    prefixes = {v.rsplit(".", 1)[0] for v in exact}
    unresolved = [r for r in history["archive"] if r["reported_version"] not in (exact if r["reported_version"].count(".") == 3 else prefixes)]
    unresolved_community = [r for r in [*history.get("community_builds", []), *history.get("numbered_builds", [])] if (r["platform"], r["version"]) not in known and (r["platform"], r["version"]) not in observed]
    return {"schema_version": 1, "mode": mode, "catalog_version": history["catalog_version"],
            "retrieved_at": datetime.now(timezone.utc).isoformat(), "coverage": "partial",
            "requested_pages": len(selected_urls), "page_limit_reached": len(urls) > len(selected_urls),
            "year_filter": year, "page_budget": max_pages,
            "batch_index": batch_index, "batch_count": batch_count,
            "next_batch_index": (batch_index + 1) % batch_count,
            "planned_pages": len(ordered_urls), "requested_urls": selected_urls,
            "remaining_unrequested_pages": len(ordered_urls) - len(selected_urls),
            "candidates": candidates, "matches": matches, "conflicts": conflicts,
            "unresolved_archive": unresolved, "unresolved_community": unresolved_community, "errors": errors}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=["recent", "historical", "sample", "gaps"], default="recent")
    parser.add_argument("--year", type=int)
    parser.add_argument("--max-pages", type=int, default=MAX_PAGES)
    parser.add_argument("--batch", type=int, default=0)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    with httpx.Client(timeout=12, headers={"User-Agent": "SimsModHealth-PatchHistory/1.0", "Accept": "text/html"}) as client:
        report = collect(client, load_history(), args.mode, year=args.year, max_pages=args.max_pages, batch=args.batch)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({key: len(report[key]) for key in ("candidates", "matches", "conflicts", "unresolved_archive", "errors")}))
    if args.mode == "sample" and (report["errors"] or len(report["matches"]) != 4 or report["conflicts"]):
        raise SystemExit("Live publisher sample did not reproduce four verified builds")
    if not report["matches"] and not report["candidates"]:
        if args.mode == "gaps":
            print("Research batch found no new publisher evidence; see errors and remaining gaps. This is not a coverage certification.")
        else:
            raise SystemExit("No publisher builds could be parsed; report retained for diagnosis")


if __name__ == "__main__":
    main()
