"""Check narration takes against the script (F13): accuracy by Whisper, drawl by forced
alignment, hush by vocal effort, and signal health. Multi-line takes are also checked line by
line, cut the way the build cuts them, because the listener hears lines."""
from __future__ import annotations

import gc

from ..audio import Aligner, effort, health, load, prosody, peaks
from ..contract import ToolInputError, need
from ..rules import MS_PER_LETTER, TARGET_WPS, drawl_issues, passes, score
from ..textnorm import edit_distance, normalise, word_parts, words_with_punctuation


def _transcriber(device: str):
    import torch
    from transformers import pipeline

    return pipeline(
        "automatic-speech-recognition",
        model="openai/whisper-large-v3-turbo",
        dtype=torch.float16 if device.startswith("cuda") else torch.float32,
        device=device,
    )


def _line_clips(aligner: Aligner, w, sr, line_texts: list[str]):
    """Cut a paragraph take into its lines midway between them, exactly as the build does."""
    per = [[p for t in text.split() for p in word_parts(t)] for text in line_texts]
    seg = aligner.spans(w, sr, [x for ws in per for x in ws])
    bounds, k = [], 0
    for ws in per:
        bounds.append((seg[k][0], seg[k + len(ws) - 1][1]))
        k += len(ws)
    cuts = [0.0] + [(bounds[i][1] + bounds[i + 1][0]) / 2 for i in range(len(bounds) - 1)] + [len(w) / sr]
    return [w[int(cuts[i] * sr) : int(cuts[i + 1] * sr)] for i in range(len(per))]


def run(job: dict, progress) -> dict:
    takes = need(job, "takes", list)
    if not takes:
        raise ToolInputError("'takes' is empty.")
    hard = job.get("hardWords", [])
    voice = job.get("voice") or {}
    per_letter = voice.get("msPerLetter") or MS_PER_LETTER
    ref = voice.get("ref")
    ref = {"f0_hz": ref["f0Hz"], "level_db": ref["levelDb"], "tilt_db": ref["tiltDb"]} if ref else None
    target = job.get("targetWps") or TARGET_WPS
    device = job.get("device") or "cuda:0"
    results = []

    # Pass 1: transcription on the graphics card, then free it for the next job.
    if job.get("transcribe", True):
        import torch

        if device == "auto":
            device = "cuda:0" if torch.cuda.is_available() else "cpu"
        import librosa

        if job.get("recordings"):
            from ..recordings import prepare
            prepare(job["recordings"], takes, device, progress)
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        asr = _transcriber(device)
        for i, t in enumerate(takes):
            w, sr = load(t["path"])
            # Whisper works at 16 kHz. Resample here: handed 48 kHz audio, the pipeline mishears
            # badly (a word-perfect take came back as nonsense in testing).
            y = librosa.resample(w, orig_sr=sr, target_sr=16000) if sr != 16000 else w
            hyp = asr(
                {"raw": y, "sampling_rate": 16000},
                return_timestamps=True,
                generate_kwargs={"language": "english", "task": "transcribe"},
            )["text"].strip()
            t["_transcript"] = hyp
            progress((i + 1) / len(takes) * 50, "transcribing", t["id"])
        del asr
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

    # Pass 2: alignment on the processor (MMS is quick there), effort and health.
    aligner = Aligner("cpu")
    for i, t in enumerate(takes):
        w, sr = load(t["path"])
        duration = len(w) / sr
        transcript = t.get("_transcript", t.get("transcript", t["text"]))
        dist, bad = edit_distance(normalise(t["text"]), normalise(transcript))
        wer = dist / max(1, len(normalise(t["text"])))
        wps = len(t["text"].split()) / duration
        pitch, pause = prosody(w, sr)
        words, punct = words_with_punctuation(t["text"])
        spans = aligner.spans(w, sr, words)
        drawl = drawl_issues(words, punct, spans, per_letter)
        line_issues: list[str] = []
        measured: list[dict] = []
        lines = t.get("lines") or []
        if len(lines) > 1:
            for line, clip in zip(lines, _line_clips(aligner, w, sr, [x["text"] for x in lines])):
                lw, lp = words_with_punctuation(line["text"])
                d = drawl_issues(lw, lp, aligner.spans(clip, sr, lw), per_letter)
                e = effort(clip, sr, ref)
                line_issues += [f"{line['id']}: {x}" for x in d["issues"] + e["issues"]]
                # Kept so the hush rules can re-apply against another register (voice_rank).
                measured.append({"id": line["id"], "drawl": d, "effort": e})
        result = {
            "id": t["id"],
            "transcript": transcript,
            "peaks": peaks(w),
            "words": [{"w": word, "s": float(a), "e": float(b)} for word, (a, b) in zip(words, spans)],
            "wer": round(wer, 3),
            "mismatch": bad[:10],
            "duration": round(duration, 2),
            "wordsPerSec": round(wps, 2),
            "pitchSemitonesSd": round(pitch, 2),
            "longestPause": round(pause, 2),
            "score": score(pitch, wps, pause, target),
            "drawl": drawl,
            "effort": effort(w, sr, ref),
            "lineIssues": line_issues,
            "lines": measured,
            "health": health(w, sr),
        }
        result["pass"] = passes(result, hard) and not result["health"]["issues"]
        results.append(result)
        progress(50 + (i + 1) / len(takes) * 50, "checking", t["id"])
    return {"takes": results}
