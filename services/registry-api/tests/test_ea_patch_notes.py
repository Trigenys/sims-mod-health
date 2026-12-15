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
