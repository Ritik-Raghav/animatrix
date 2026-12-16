"""Build the narration from the chosen takes (F13), as video-studio's `voice2.py build` did:
master each paragraph's take gently to -19 LUFS, split it into its lines midway between them by
forced alignment, join everything with 0.35 s between paragraphs and 0.9 s between sections,
write the review mp3, then check every built line clip again for drawl and a low voice (a split
clip can land just over a limit its take was under)."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

from ..contract import ToolInputError, need
from ..rules import MS_PER_LETTER, drawl_issues
from ..textnorm import word_parts, words_with_punctuation

MASTER = (
    "highpass=f=70,deesser=i=0.25,"
    "acompressor=threshold=-21dB:ratio=2:attack=12:release=220:makeup=1.5,alimiter=limit=0.9:level=false"
)
TARGET_LUFS = -19.0
GAP_PARAGRAPH, GAP_SECTION = 0.35, 0.9
FADE_SECONDS = 0.004


def cuts(bounds: list[tuple[float, float]], total: float) -> list[float]:
    """Cut points for a paragraph's lines: midway between one line's end and the next's start."""
    return [0.0] + [(bounds[i][1] + bounds[i + 1][0]) / 2 for i in range(len(bounds) - 1)] + [total]


def gap_before(previous_section: str | None, section: str) -> float:
    """Silence before a paragraph: none first, longer when a new section starts."""
    if previous_section is None:
        return 0.0
    return GAP_SECTION if section != previous_section else GAP_PARAGRAPH


def _lufs(path: Path) -> float:
    out = subprocess.run(
        ["ffmpeg", "-nostats", "-i", str(path), "-af", "ebur128", "-f", "null", "-"],
        capture_output=True,
        text=True,
    ).stderr
    found = re.findall(r"I:\s+(-?[\d.]+) LUFS", out)
    if not found:
        raise RuntimeError(f"ffmpeg couldn't measure the loudness of {path.name}.")
    return float(found[-1])


def master(src: str, dst: Path, sr: int, target: float = TARGET_LUFS) -> None:
    """voice2's gentle mastering chain, then a gain to the target loudness and a ceiling."""
    tmp = dst.with_suffix(".tmp.wav")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-af", MASTER, "-ar", str(sr), str(tmp)],
        check=True,
    )
    gain = target - _lufs(tmp)
    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp),
            "-af", f"volume={gain:.2f}dB,alimiter=limit=0.89:level=false",
            "-ar", str(sr), "-c:a", "pcm_s16le", str(dst),
        ],
        check=True,
    )  # fmt: skip
    tmp.unlink()


def run(job: dict, progress) -> dict:
    import numpy as np
    import soundfile as sf

    from ..audio import Aligner, effort, load, peaks

    paragraphs = need(job, "paragraphs", list)
    if not paragraphs:
        raise ToolInputError("'paragraphs' is empty.")
    out_dir = Path(need(job, "outDir", str))
    voice = job.get("voice") or {}
    per_letter = voice.get("msPerLetter") or MS_PER_LETTER
    ref = voice.get("ref")
    ref = {"f0_hz": ref["f0Hz"], "level_db": ref["levelDb"], "tilt_db": ref["tiltDb"]} if ref else None
    target = job.get("targetLufs") or TARGET_LUFS
    for p in paragraphs:
        if not Path(p["take"]).is_file():
            raise ToolInputError(f"The take for {p['id']} isn't there: {p['take']}.")
    (out_dir / "paragraphs").mkdir(parents=True, exist_ok=True)
    (out_dir / "lines").mkdir(parents=True, exist_ok=True)

    aligner = Aligner("cpu")
    pieces, lines, t, previous, rate = [], [], 0.0, None, None
    for n, p in enumerate(paragraphs):
        sr = load(p["take"])[1]
        rate = rate or sr
        # If only a single line changed, keep the neighbours sample-for-sample.
        if any(not line.get("reuse") and not line.get("replacement") for line in p["lines"]):
            mastered = out_dir / "paragraphs" / f"{p['id']}.wav"
            master(p["take"], mastered, rate, target)
            w, _ = load(str(mastered))
            texts = [line["text"] for line in p["lines"]]
            if len(texts) > 1:
                per = [[x for tok in text.split() for x in word_parts(tok)] for text in texts]
                seg = aligner.spans(w, rate, [x for ws in per for x in ws])
                bounds, k = [], 0
                for ws in per:
                    bounds.append((seg[k][0], seg[k + len(ws) - 1][1]))
                    k += len(ws)
                points = cuts(bounds, len(w) / rate)
            else:
                points = [0.0, len(w) / rate]
        gap = 0 if job.get("preserveGaps") else gap_before(previous, p["lines"][0].get("section", ""))
        if gap:
            pieces.append(np.zeros(int(rate * gap), dtype=np.float32))
            t += gap
        for i, line in enumerate(p["lines"]):
            if cached := line.get("reuse"):
                clip, _ = load(cached["file"])
                warnings, timed = cached["warnings"], cached["words"]
            else:
                if replacement := line.get("replacement"):
                    part = out_dir / "paragraphs" / f"replacement-{line['id']}.wav"
                    master(replacement, part, rate, target)
                    clip, _ = load(str(part))
                else:
                    clip = w[int(points[i] * rate) : int(points[i + 1] * rate)].copy()
                fade = min(len(clip) // 4, int(FADE_SECONDS * rate))
                if fade:
                    clip[:fade] *= np.linspace(0, 1, fade)
                    clip[-fade:] *= np.linspace(1, 0, fade)
                words, punct = words_with_punctuation(line["text"])
                spans = aligner.spans(clip, rate, words)
                timed = [{"w": word, "s": float(a), "e": float(b)} for word, (a, b) in zip(words, spans)]
                warnings = drawl_issues(words, punct, spans, per_letter)["issues"]
                warnings += effort(clip, rate, ref)["issues"]
            path = out_dir / "lines" / f"{line['id']}.wav"
            sf.write(path, clip, rate, subtype="PCM_16")
            lines.append(
                {
                    "id": line["id"],
                    "para": p["id"],
                    "words": timed,
                    "file": str(path),
                    "start": round(t, 3),
                    "duration": round(len(clip) / rate, 3),
                    "warnings": warnings,
                }
            )
            pieces.append(clip)
            t += len(clip) / rate
        previous = p["lines"][-1].get("section", "")
        progress((n + 1) / len(paragraphs) * 95, "building", p["id"])

    wav = out_dir / "narration.wav"
    joined = np.concatenate(pieces)
    sf.write(wav, joined, rate, subtype="PCM_16")
    mp3 = out_dir / "narration.mp3"
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-codec:a", "libmp3lame", "-b:a", "192k", str(mp3)],
        check=True,
    )
    progress(100, "built")
    return {"peaks": peaks(joined), "lines": lines, "wav": str(wav), "mp3": str(mp3), "duration": round(t, 3)}
