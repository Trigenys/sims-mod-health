"""Prepare an explicitly reviewed catalog candidate; no production writes.

Requires exact report digest, matching input catalog revision, explicit version
selection and new revision. Untrusted observations never become compatibility
claims. The caller must review the source pages before selecting records.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import re
from datetime import date
from pathlib import Path

from app.sources.ea_patch_notes import allowed_article

MAX_REPORT_BYTES = 8_000_000
VERSION = re.compile(r"1\.\d+\.\d+\.\d+")
HEX = re.compile(r"[a-f0-9]{64}")


def key(row: dict) -> tuple[str, str]:
    return row["platform"], row["version"]


def stage_review(history: dict, report_bytes: bytes, *, report_sha256: str,
                 selections: list[tuple[str, str]], catalog_version: str,
                 evidence_run: str, evidence_artifact: str) -> dict:
    if len(report_bytes) > MAX_REPORT_BYTES or hashlib.sha256(report_bytes).hexdigest() != report_sha256:
        raise ValueError("report digest or size mismatch")
    report = json.loads(report_bytes)
    if report.get("schema_version") != 1 or report.get("catalog_version") != history["catalog_version"]:
        raise ValueError("report must target exact catalog revision")
    if report.get("conflicts"):
        raise ValueError("report contains conflicts; reconcile separately")
    if not selections or len(set(selections)) != len(selections):
        raise ValueError("select distinct explicitly reviewed builds")
    if not re.fullmatch(r"\d+", evidence_run) or not re.fullmatch(r"\d+", evidence_artifact):
        raise ValueError("numeric workflow and artifact references required")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}\.\d+", catalog_version) or catalog_version == history["catalog_version"]:
        raise ValueError("new catalog revision required")
    output = copy.deepcopy(history)
    existing = {key(row) for row in output["official_builds"]}
    candidates = {}
    for row in report.get("candidates", []):
        pair = key(row)
        if pair in candidates:
            raise ValueError("duplicate candidate in report")
        candidates[pair] = row
    if not set(selections) <= candidates.keys():
        raise ValueError("review selection not present in report")
    for pair in selections:
        row = candidates[pair]
        if pair[0] not in {"windows", "mac"} or not VERSION.fullmatch(pair[1]):
            raise ValueError("invalid explicit platform/build")
        released = date.fromisoformat(row["released_on"])
        if not date(2014, 9, 2) <= released <= date.today():
            raise ValueError("release date outside game history")
        if not allowed_article(row["source_url"]) or not HEX.fullmatch(row["page_sha256"]):
            raise ValueError("invalid publisher provenance")
        if pair in existing or any(x["version"] == row["version"] for x in output["official_builds"]):
            raise ValueError("existing or cross-platform version conflict")
        if any(x["platform"] == row["platform"] and x["released_on"] == row["released_on"]
               for x in output["official_builds"]):
            raise ValueError("same-day publisher conflict requires review")
        output["official_builds"].append({
            "platform": row["platform"], "version": row["version"],
            "released_on": row["released_on"], "source_url": row["source_url"],
            "page_sha256": row["page_sha256"], "evidence_run": evidence_run,
            "evidence_artifact": evidence_artifact, "report_sha256": report_sha256,
            "retrieval_status": "live_collector_reviewed",
        })
        existing.add(pair)
    output["official_builds"].sort(key=lambda row: (row["released_on"], row["platform"], row["version"]))
    output["catalog_version"] = catalog_version
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--report-sha256", required=True)
    parser.add_argument("--select", action="append", required=True, metavar="PLATFORM:VERSION")
    parser.add_argument("--catalog-version", required=True)
    parser.add_argument("--evidence-run", required=True)
    parser.add_argument("--evidence-artifact", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    pairs = [tuple(item.split(":", 1)) for item in args.select]
    if any(len(pair) != 2 for pair in pairs):
        parser.error("select must be PLATFORM:VERSION")
    if args.report.stat().st_size > MAX_REPORT_BYTES:
        parser.error("report too large")
    result = stage_review(json.loads(args.catalog.read_text(encoding="utf-8")),
                          args.report.read_bytes(), report_sha256=args.report_sha256,
                          selections=pairs, catalog_version=args.catalog_version,
                          evidence_run=args.evidence_run, evidence_artifact=args.evidence_artifact)
    # Exclusive creation; never overwrite catalog, report or existing output.
    with args.output.open("x", encoding="utf-8") as handle:
        json.dump(result, handle, indent=2, ensure_ascii=False)
        handle.write("\n")


if __name__ == "__main__":
    main()
