"""Rank a paragraph's takes from their stored QC (no audio needed). Re-applies the current rules,
so a rule change reaches old takes without measuring them again."""
from __future__ import annotations

from ..contract import need
from ..rules import hush_issues, passes, rank


def run(job: dict, progress) -> dict:
    takes = need(job, "takes", list)
    hard = job.get("hardWords", [])
    ref = job.get("voiceRef")
    ref = {"f0_hz": ref["f0Hz"], "level_db": ref["levelDb"], "tilt_db": ref["tiltDb"]} if ref else None
    for t in takes:
        if "effort" in t:
            t["effort"]["issues"] = hush_issues(t["effort"], ref)
        # Lines measured on their own are judged again too, against the same register.
        if t.get("lines"):
            t["lineIssues"] = [
                f"{line['id']}: {x}"
                for line in t["lines"]
                for x in line["drawl"]["issues"] + hush_issues(line["effort"], ref)
            ]
        t["pass"] = passes(t, hard)
    ranked = rank(takes, hard)
    progress(100, "ranked")
    # Nothing passed: the least-wrong take, for the creator to judge (never chosen automatically).
    fallback = min(takes, key=lambda t: t["wer"])["id"] if takes and not ranked else None
    return {
        "ranked": ranked,
        "chosen": ranked[0] if ranked else None,
        "leastBad": fallback,
        "takes": [
            {
                "id": t["id"],
                "pass": t["pass"],
                "effortIssues": t.get("effort", {}).get("issues", []),
                "lineIssues": t.get("lineIssues", []),
            }
            for t in takes
        ],
    }
