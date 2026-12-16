"""The one contract every tool follows (ARCHITECTURE.md section 8.2).

    python -m animatrix_tools <tool> --input job.json --output result.json

stdout carries newline-delimited JSON progress events; the result goes to the output file.
Exit 0 = success, 2 = the input was invalid, 1 = the tool failed (the reason is on stderr).
"""
from __future__ import annotations

import json
import sys


class ToolInputError(Exception):
    """The job is invalid: exit code 2, with this message on stderr."""


def progress(pct: float, stage: str, msg: str = "") -> None:
    event = {"type": "progress", "pct": max(0, min(100, int(pct))), "stage": stage}
    if msg:
        event["msg"] = msg
    sys.stdout.write(json.dumps(event) + "\n")
    sys.stdout.flush()


def need(job: dict, key: str, kind: type | tuple[type, ...]):
    value = job.get(key)
    if not isinstance(value, kind):
        name = kind.__name__ if isinstance(kind, type) else " or ".join(k.__name__ for k in kind)
        raise ToolInputError(f"'{key}' must be a {name}.")
    return value
