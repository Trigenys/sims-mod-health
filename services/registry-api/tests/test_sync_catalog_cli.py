import argparse

import pytest

from app.sync_catalog import curseforge_id, github_repo, main


def test_source_identifiers_are_not_arbitrary_urls():
    assert github_repo("Creator/Mod") == "Creator/Mod"
    assert curseforge_id("12345") == 12345
    for value in ["https://example.com/a", "../a", "a/b/c", "a/b?token=secret"]:
        with pytest.raises(argparse.ArgumentTypeError):
            github_repo(value)
    for value in ["-1", "0", "99999999999", "abc"]:
        with pytest.raises(argparse.ArgumentTypeError):
            curseforge_id(value)


def test_empty_batch_is_rejected_without_fetching():
    with pytest.raises(SystemExit) as exc:
        main([])
    assert exc.value.code == 2
