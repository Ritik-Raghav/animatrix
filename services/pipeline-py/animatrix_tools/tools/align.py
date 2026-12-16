"""Forced alignment of narration clips: the start and end of every word (F14)."""
from __future__ import annotations

import re

from ..audio import Aligner, load
from ..contract import ToolInputError, need
from ..textnorm import word_parts


def run(job: dict, progress) -> dict:
    clips = need(job, "clips", list)
    if not clips:
        raise ToolInputError("'clips' is empty.")
    aligner = Aligner(job.get("device"))
    out = []
    for i, clip in enumerate(clips):
        w, sr = load(clip["path"])
        tokens = clip["text"].split()
        parts = [word_parts(t) for t in tokens]
        flat = [p for ps in parts for p in ps]
        if not flat:
            raise ToolInputError(f"Clip {clip['id']} has no words to align.")
        spans = aligner.spans(w, sr, flat)
        words, k = [], 0
        for token, ps in zip(tokens, parts):
            if not ps:
                continue
            s, e = spans[k][0], spans[k + len(ps) - 1][1]
            k += len(ps)
            words.append({"w": re.sub(r"[^\w'’-]", "", token), "s": round(s, 3), "e": round(e, 3)})
        duration = len(w) / sr
        problems = [f"non-monotonic at '{b['w']}'" for a, b in zip(words, words[1:]) if b["s"] < a["s"]]
        if words and words[-1]["e"] > duration + 0.05:
            problems.append("last word ends after the clip")
        tiny = [x["w"] for x in words if x["e"] - x["s"] < 0.04]
        if tiny:
            problems.append(f"very short words {tiny[:4]}")
        out.append({"id": clip["id"], "duration": round(duration, 3), "words": words, "problems": problems})
        progress((i + 1) / len(clips) * 100, "aligning", clip["id"])
    return {"clips": out}
