"""Operator-only ingestion of explicitly reviewed source identifiers."""
from __future__ import annotations

import argparse
import json
import re
from dataclasses import asdict

from app.config import get_settings
from app.db.session import SessionFactory
from app.services.curseforge_sync import CurseForgeSyncService
from app.services.github_releases_sync import GitHubReleasesSyncService
from app.sources.curseforge.client import CurseForgeClient
from app.sources.github_releases.client import GitHubReleasesClient


def github_repo(value: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,99}/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}", value):
        raise argparse.ArgumentTypeError("Expected owner/repository, not a URL")
    return value


def curseforge_id(value: str) -> int:
    if not re.fullmatch(r"[0-9]{1,10}", value) or not 0 < int(value) <= 2147483647:
        raise argparse.ArgumentTypeError("Expected a positive project ID")
    return int(value)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--github", action="append", type=github_repo, default=[])
    parser.add_argument("--curseforge", action="append", type=curseforge_id, default=[])
    args = parser.parse_args(argv)
    github = list(dict.fromkeys(item.lower() for item in args.github))
    curseforge = list(dict.fromkeys(args.curseforge))
    if not 0 < len(github) + len(curseforge) <= 100:
        parser.error("Provide between 1 and 100 explicitly reviewed sources")
    settings = get_settings()
    if curseforge and not settings.curseforge_api_key:
        parser.error("CURSEFORGE_API_KEY is required for CurseForge metadata ingestion")

    failed = False
    # Serial database writes deliberately avoid cross-source identity races.
    # Each source commits or rolls back independently.
    for provider, identifiers in (("github", github), ("curseforge", curseforge)):
        for identifier in identifiers:
            try:
                with SessionFactory() as session:
                    if provider == "github":
                        owner, repo = str(identifier).split("/")
                        with GitHubReleasesClient(settings.github_releases_token) as client:
                            result = GitHubReleasesSyncService(session, client).sync_repository(owner, repo)
                    else:
                        with CurseForgeClient(settings.curseforge_api_key) as client:
                            result = CurseForgeSyncService(session, client).sync_mod(int(identifier))
                print(json.dumps({"provider": provider, **asdict(result)}, default=str), flush=True)
                failed |= result.status != "updated"
                # Do not keep sending requests after a provider signals a retry window.
                if result.retry_after_seconds is not None:
                    failed = True
                    break
            except Exception:
                # Do not log request headers, database URLs, or provider tokens.
                print(json.dumps({"provider": provider, "source": identifier, "status": "error"}), flush=True)
                failed = True
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
