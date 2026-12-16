"""A tool with no dependencies, for testing the contract and the Node runner."""
from __future__ import annotations

import time

from ..contract import ToolInputError, need


def run(job: dict, progress) -> dict:
    steps = need(job, "steps", int)
    pause = job.get("sleepMs", 0) / 1000
    for i in range(steps):
        progress((i + 1) / steps * 100, "counting", f"step {i + 1}")
        time.sleep(pause)
    if job.get("fail") == "validation":
        raise ToolInputError("The selftest was asked to reject its input.")
    if job.get("fail") == "crash":
        raise RuntimeError("The selftest was asked to crash.")
    return {"echo": job.get("echo")}
