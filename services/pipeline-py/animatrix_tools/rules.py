"""The voice QC rules, as pure functions over measurements (lessons 14, 25 and 26).

Every threshold here was tuned on real takes in the video-studio pipeline; the rules re-apply to
stored measurements, so a rule change reaches old takes without measuring them again.
"""
from __future__ import annotations

import math

MAX_WER = 0.04
TARGET_WPS = 2.6  # about 155 words a minute
MAX_CHOSEN_WPS = 3.0  # faster takes sound rushed (video 4: up to 220 wpm got chosen)
MAX_PAUSE = 1.6
WPS_RANGE = (1.9, 3.6)

# Drawl (lesson 25): a word longer than these multiples of the voice's typical time per letter,
# or a pause at a comma (or with no punctuation) longer than these limits, fails the take.
MS_PER_LETTER = 0.048  # Aiden's median seconds per letter (video 4)
DRAWL_MID, DRAWL_END = 1.9, 2.3
DRAWL_PAUSE, DRAWL_HESITATE = 0.65, 0.35

# Hush (lesson 26): a take that sits low, sinks at the end, or is both quieter and duller than the
# voice's reference register. A "what/how/why" question from a normal register falls about 4
# semitones at the end and is not a hush, so a falling end counts only when the whole line leans low.
VOICE_REF = {"f0_hz": 139.0, "level_db": -20.0, "tilt_db": -9.1}  # Aiden's medians (video 4)
HUSH_F0_ST, HUSH_TAIL_ST = 2.5, 3.5
HUSH_TAIL_ONLY_IF_BELOW_ST = 1.0
HUSH_LEVEL_DB, HUSH_TILT_DB = 3.5, 3.0

END_PUNCT = (".", "?", "!", ",", ";", ":")


def drawl_issues(
    words: list[str],
    punct: list[str],
    spans: list[tuple[float, float]],
    per_letter: float = MS_PER_LETTER,
) -> dict:
    """Drawn-out words and dramatic pauses, from forced-alignment word spans in seconds."""
    issues: list[str] = []
    mid = end = 0.0
    for i, word in enumerate(words):
        start, stop = spans[i]
        stretch = (stop - start) / max(2, len(word.replace("'", ""))) / per_letter
        # Phrase-final lengthening is natural before a comma too (video 4: "time," and "mask,"
        # ran about 2.1x in every natural take); the comma's pause is limited separately.
        final = punct[i] in END_PUNCT or i == len(words) - 1
        if final:
            end = max(end, stretch)
        else:
            mid = max(mid, stretch)
        if stretch > (DRAWL_END if final else DRAWL_MID):
            issues.append(f"'{word}' x{stretch:.1f}")
        if i < len(words) - 1 and punct[i] not in (".", "?", "!"):
            gap = spans[i + 1][0] - stop
            if gap > (DRAWL_PAUSE if punct[i] else DRAWL_HESITATE):
                issues.append(f"{gap:.2f}s pause after '{word}{punct[i]}'")
    return {"maxStretchMid": round(mid, 2), "maxStretchEnd": round(end, 2), "issues": issues}


def semitones(hz: float, ref_hz: float) -> float:
    return 12 * math.log2(hz / ref_hz)


def hush_issues(effort: dict, ref: dict | None = None) -> list[str]:
    """Hush rules on a take's effort measurements: f0Hz, tailF0Hz, levelDb, tiltDb."""
    r = {**VOICE_REF, **(ref or {})}
    whole = semitones(effort["f0Hz"], r["f0_hz"])
    tail = semitones(effort["tailF0Hz"], r["f0_hz"])
    issues: list[str] = []
    if whole < -HUSH_F0_ST:
        issues.append(f"low register {whole:+.1f} st")
    if tail < -HUSH_TAIL_ST and whole < -HUSH_TAIL_ONLY_IF_BELOW_ST:
        issues.append(f"sinks low at the end {tail:+.1f} st")
    if effort["levelDb"] < r["level_db"] - HUSH_LEVEL_DB and effort["tiltDb"] < r["tilt_db"] - HUSH_TILT_DB:
        issues.append(
            f"quiet and dull ({effort['levelDb'] - r['level_db']:+.1f} dB, "
            f"tilt {effort['tiltDb'] - r['tilt_db']:+.1f} dB)"
        )
    return issues


def only_hard(mismatch: list[str], hard_words: list[str]) -> bool:
    """True when every mismatch is a hard word (a name the recogniser can't spell)."""
    hard = [h.lower() for h in hard_words]
    return bool(mismatch) and all(any(h in x for h in hard) for x in mismatch)


def base_ok(take: dict, hard_words: list[str]) -> bool:
    """The accuracy, pause and pace part of a take's pass."""
    accurate = take["wer"] <= MAX_WER or only_hard(take["mismatch"], hard_words)
    return accurate and take["longestPause"] < MAX_PAUSE and WPS_RANGE[0] <= take["wordsPerSec"] <= WPS_RANGE[1]


def score(pitch_sd: float, wps: float, pause: float, target_wps: float = TARGET_WPS) -> float:
    """Expressiveness (pitch variety, capped), natural pace and short pauses."""
    return round(
        min(pitch_sd, 5.0) / 5.0 * 0.5
        + max(0.0, 1 - abs(wps - target_wps) / 0.9) * 0.4
        + max(0.0, 1 - max(0.0, pause - 0.8) / 0.8) * 0.1,
        3,
    )


def passes(take: dict, hard_words: list[str]) -> bool:
    """A take passes on accuracy, pace and pauses, with no drawl, hush or per-line issue."""
    return bool(
        base_ok(take, hard_words)
        and not take.get("drawl", {}).get("issues")
        and not take.get("effort", {}).get("issues")
        and not take.get("lineIssues")
    )


def rank(takes: list[dict], hard_words: list[str]) -> list[str]:
    """Passing takes, best first. A word-perfect take (or one whose only mismatches are hard
    words) beats a higher-scoring take with a real misread, e.g. "turn to glass" for "turned to
    glass" (video 3, F13-T04); then takes at a calm pace; then the score."""

    def clean(t: dict) -> bool:
        return t["wer"] == 0 or only_hard(t["mismatch"], hard_words)

    ok = [t for t in takes if passes(t, hard_words)]
    ok.sort(key=lambda t: (clean(t), t["wordsPerSec"] <= MAX_CHOSEN_WPS, t["score"]), reverse=True)
    return [t["id"] for t in ok]
