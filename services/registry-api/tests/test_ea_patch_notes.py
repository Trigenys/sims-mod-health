import httpx
import pytest

from app.sources.ea_patch_notes import ROOT, collect, discover_links, parse_article

URL = ROOT + "/update-12-2-2025"
HTML = "<h1>Patch</h1><p>Update: 12/\u200c2/\u200c2025</p><p>PC: 1.120.111.1030 / Mac: 1.120.117.1030</p>"


def test_platforms_are_explicit_and_never_derived():
    rows = parse_article(URL, HTML)
    assert {(r["platform"], r["version"], r["released_on"]) for r in rows} == {
        ("windows", "1.120.111.1030", "2025-12-02"),
        ("mac", "1.120.117.1030", "2025-12-02"),
    }
    assert len(parse_article(URL, "<p>Update 7/23/2026</p><p>PC: 1.126.73.1030</p>")) == 1
    with pytest.raises(ValueError):
        parse_article(URL, "<p>Patch 1.126.73</p>")
    with pytest.raises(ValueError):
        parse_article(URL, "<script>Update 7/23/2026 PC: 1.126.73.1030</script>")


def test_discovery_limits_host_and_path():
    assert discover_links(f'<a href="{URL}">ok</a><a href="https://evil.example/update-1-1-2026">no</a><a href="{ROOT}/other">no</a>') == {URL}


def test_collector_stages_candidates_and_conflicts():
    def handler(request):
        body = f'<a href="{URL}">patch</a>' if str(request.url) == ROOT else HTML
        return httpx.Response(200, text=body, headers={"content-type": "text/html"})
    history = {"catalog_version": "test", "archive": [], "official_builds": [
        {"platform": "windows", "version": "1.120.111.1030", "released_on": "2025-12-03", "source_url": URL}
    ]}
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        report = collect(client, history)
    assert len(report["candidates"]) == 1
    assert len(report["conflicts"]) == 1
    assert report["candidates"][0]["platform"] == "mac"
    assert history["official_builds"][0]["released_on"] == "2025-12-03"


def test_failed_fetch_does_not_invent_release():
    with httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(503))) as client:
        report = collect(client, {"catalog_version": "test", "archive": [], "official_builds": []})
    assert report["errors"]
    assert report["candidates"] == []

def test_exact_archive_suffix_does_not_match_another_platform_build():
    history = {"catalog_version": "test", "archive": [
        {"reported_version": "1.120.111.1220"},
        {"reported_version": "1.120.111"}
    ], "official_builds": [
        {"platform": "windows", "version": "1.120.111.1030", "released_on": "2025-12-02", "source_url": URL}
    ]}
    with httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(503))) as client:
        report = collect(client, history)
    assert report["unresolved_archive"] == [{"reported_version": "1.120.111.1220"}]


def test_older_publisher_format_and_padded_alias():
    from app.sources.ea_patch_notes import fetch_article

    requested = []

    def handler(request):
        requested.append(str(request.url))
        if str(request.url).endswith("update-4-26-2023"):
            return httpx.Response(404)
        return httpx.Response(200, text="<h1>Update 04.26.2023</h1><p>PC Version: 1.97.62.1020 / Mac Version: 1.97.62.1220</p>", headers={"content-type": "text/html"})

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        records = fetch_article(client, ROOT + "/update-4-26-2023")
    assert len(requested) == 2
    assert {row["version"] for row in records} == {"1.97.62.1020", "1.97.62.1220"}
    assert all(row["source_url"].endswith("update-04-26-2023") for row in records)


def test_repeated_heading_and_real_platform_header():
    html = "<h1>Update 12/14/2023</h1><p>December 14, 2023</p><p>Update 12/14/2023</p><p>PC: 1.103.315.1020 / Mac: 1.103.315.1220</p>"
    rows = parse_article(ROOT + "/update-12-14-2023", html)
    assert {(r["platform"], r["version"]) for r in rows} == {("windows", "1.103.315.1020"), ("mac", "1.103.315.1220")}


def test_does_not_read_arbitrary_prose_or_soft_404():
    with pytest.raises(ValueError, match="explicit platform build missing"):
        parse_article(URL, "<p>Update 12/2/2025</p><p>Players reported PC: 1.2.3.4</p>")
    with pytest.raises(ValueError, match="soft 404"):
        parse_article(URL, "<p>We are sorry, we can't seem to find the page you were looking for.</p>")
    with pytest.raises(ValueError, match="conflicting dated"):
        parse_article(URL, "<p>Update 12/2/2025 PC: 1.2.3.4</p><p>Update 12/3/2025 PC: 1.2.3.5</p>")


def test_two_digit_publisher_year_from_real_header():
    html = "<p>Update: 6/17/25</p><p>PC: 1.115.253.1020 / Mac: 1.115.253.1220</p>"
    rows = parse_article(ROOT + "/update-6-17-2025", html)
    assert len(rows) == 2
    assert {row["released_on"] for row in rows} == {"2025-06-17"}
    with pytest.raises(ValueError, match="outside supported"):
        parse_article(URL, "<p>Update 6/17/13 PC: 1.115.253.1020</p>")


def test_french_publisher_date_and_reviewed_alias_scope():
    from app.sources.ea_patch_notes import allowed_article, article_variants

    url = "https://www.ea.com/fr-fr/news/update-11-30-2021"
    rows = parse_article(url, "<h1>Mise à jour du 30/11/2021</h1><p>PC : 1.82.99.1030 / Mac : 1.82.99.1230</p>")
    assert {row["released_on"] for row in rows} == {"2021-11-30"}
    assert {row["version"] for row in rows} == {"1.82.99.1030", "1.82.99.1230"}
    assert article_variants(url) == [url]
    assert not allowed_article("https://www.ea.com/games/battlefield/news/update-1-1-2021")
    assert not allowed_article(url + "?redirect=evil")
    assert not allowed_article(url.replace("www.ea.com", "example.com"))


def test_separate_desktop_and_console_dates_are_not_confused():
    url = ROOT + "/update-9-18-2025"
    html = "<p>PC/Mac Update 9/18/2025</p><p>Console Update 9/23/2025</p><p>PC: 1.118.242.1030 / Mac: 1.118.242.1230</p>"
    rows = parse_article(url, html)
    assert len(rows) == 2
    assert {row["released_on"] for row in rows} == {"2025-09-18"}
    with pytest.raises(ValueError, match="without explicit desktop"):
        parse_article(url, "<p>Console Update 9/23/2025</p><p>PC: 1.118.242.1030</p>")


def test_gap_plan_only_requests_missing_platforms_and_respects_budget():
    from app.sources.ea_patch_notes import gap_urls

    history = {"catalog_version": "test", "archive": [], "official_builds": [
        {"platform": "windows", "version": "1.1.1.1", "released_on": "2021-01-02", "source_url": URL}
    ], "numbered_builds": [
        {"platform": "windows", "version": "1.1.1.1", "released_on": "2021-01-02"},
        {"platform": "mac", "version": "1.1.1.2", "released_on": "2021-10-02"},
        {"platform": "windows", "version": "1.1.1.3", "released_on": "2021-02-02"},
        {"platform": "windows", "version": "1.1.1.4", "released_on": "2020-01-02"}
    ]}
    assert gap_urls(history, 2021) == [ROOT + "/update-10-2-2021", ROOT + "/update-2-2-2021"]
    requests = []
    def handler(request):
        requests.append(str(request.url))
        return httpx.Response(200, text="<p>Update 10/2/2021 Mac: 1.1.1.2</p>", headers={"content-type":"text/html"})
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        report = collect(client, history, "gaps", year=2021, max_pages=1)
    assert requests == [ROOT + "/update-10-2-2021"]
    assert report["requested_pages"] == 1
    assert report["remaining_unrequested_pages"] == 1
    assert report["candidates"][0]["version"] == "1.1.1.2"
    assert report["year_filter"] == 2021


def test_gap_batches_cover_all_dates_before_rotating():
    history = {"catalog_version": "test", "archive": [], "official_builds": [],
               "numbered_builds": [{"platform": "windows", "version": f"1.1.1.{day}",
                                    "released_on": f"2021-01-{day:02d}"} for day in range(1, 6)]}
    requested = []
    def handler(request):
        requested.append(str(request.url))
        return httpx.Response(404)
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        reports = [collect(client, history, "gaps", max_pages=2, batch=index) for index in range(4)]
    assert [r["batch_index"] for r in reports] == [0, 1, 2, 0]
    assert [r["requested_pages"] for r in reports] == [2, 2, 1, 2]
    assert [r["next_batch_index"] for r in reports] == [1, 2, 0, 1]
    urls = [url for report in reports[:3] for url in report["requested_urls"]]
    assert len(set(urls)) == len(urls) == 5
    assert reports[0]["requested_urls"] == reports[3]["requested_urls"]
    assert all(r["coverage"] == "partial" and not r["candidates"] for r in reports)


def test_exact_reviewed_subtitle_does_not_open_general_prose_parsing():
    from app.sources.ea_patch_notes import REVIEWED_SUBTITLES
    for url, subtitle in REVIEWED_SUBTITLES.items():
        html = f"<h1>Update 11/17/2020</h1><h2>{subtitle}</h2><p>PC: 1.68.156.1020 / Mac: 1.68.156.1220</p>"
        assert len(parse_article(url, html)) == 2
        with pytest.raises(ValueError, match="explicit platform build missing"):
            parse_article(URL, html)
        with pytest.raises(ValueError, match="explicit platform build missing"):
            parse_article(url, html.replace(subtitle, "Players reported"))


def test_reviewed_report_stages_only_selected_records_and_rejects_bad_evidence():
    import hashlib
    import json
    from app.sources.review_patch_candidates import stage_review

    history = {"catalog_version": "2026-12-15.1", "official_builds": [], "coverage": "partial"}
    rows = parse_article(URL, HTML)
    report = {"schema_version": 1, "catalog_version": history["catalog_version"],
              "candidates": rows, "conflicts": []}
    def stage(report, **overrides):
        raw = json.dumps(report).encode()
        args = dict(report_sha256=hashlib.sha256(raw).hexdigest(),
                    selections=[("windows", "1.120.111.1030")], catalog_version="2026-12-15.2",
                    evidence_run="123", evidence_artifact="456")
        args.update(overrides)
        return stage_review(history, raw, **args)
    result = stage(report)
    assert len(result["official_builds"]) == 1
    assert result["official_builds"][0]["evidence_artifact"] == "456"
    assert result["official_builds"][0]["retrieval_status"] == "live_collector_reviewed"
    assert not history["official_builds"]
    assert result["coverage"] == "partial"
    with pytest.raises(ValueError, match="digest"):
        stage(report, report_sha256="0" * 64)
    with pytest.raises(ValueError, match="exact catalog"):
        stage({**report, "catalog_version": "stale"})
    with pytest.raises(ValueError, match="conflicts"):
        stage({**report, "conflicts": [{"existing": rows[0]}]})
    with pytest.raises(ValueError, match="not present"):
        stage(report, selections=[("mac", "1.0.0.0")])
    with pytest.raises(ValueError, match="provenance"):
        stage({**report, "candidates": [{**r, "source_url": "https://example.com"} for r in rows]})


def test_console_build_header_before_desktop_builds():
    url = ROOT + "/update-03-14-2023"
    html = "<h1>Update 03/14/2023</h1><p>March 14, 2023</p><p>Update 03/14/2023</p><p>Console: 1.71</p><p>PC: 1.96.365.1030 / Mac: 1.96.365.1230</p>"
    assert {(r["platform"], r["version"]) for r in parse_article(url, html)} == {("windows", "1.96.365.1030"), ("mac", "1.96.365.1230")}
    with pytest.raises(ValueError, match="explicit platform build missing"):
        parse_article(url, html.replace("Console: 1.71", "Console: 1.71 Players reported"))
