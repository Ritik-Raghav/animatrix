"""Measure sounds for placement (F17), as video-studio did before mixing:
  effects: onset, peak, length and loudness (the mix's own `measure`, short clicks padded: lesson 22)
  music:   video-studio's `tools/music_map.py` (tempo and beat grid, section boundaries snapped to beats, loudness
           every 4 s, how the track ends) plus integrated loudness, and optionally `tools/music_vocals.py` (Whisper
           on slices: lyrics come out as consistent words, an instrumental only as Whisper's stock noise)

Input:  {files: [{name, path, kind: "sfx" | "music", vocals?: bool}], device?: "cuda" | "cpu"}
        (vocals: check that music track for singing; only new picks need it, and it's slow on the processor)
Output: {files: [{name, kind, meta}]}
"""
from __future__ import annotations

import re
from pathlib import Path

from ..contract import ToolInputError, need
from .mix import decode, ebur128, measure

# What Whisper says over instrumentals (music_vocals.py's "stock noise").
STOCK = re.compile(
    r"thank you|thanks for watching|we'll be right back|transcription by|subtitles by|please subscribe|"
    r"\bmusic\b|♪|\byou\b|\bbye\b|\boh\b|\bah\b|\bmm+\b",
    re.I,
)


def music_map(path: str) -> dict:
    """video-studio's music_map.analyse, unchanged."""
    import librosa
    import numpy as np
    from scipy.ndimage import uniform_filter1d
    from scipy.signal import find_peaks

    y, sr = librosa.load(path, sr=22050, mono=True)
    dur = len(y) / sr
    hop = 512
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop)[0]
    t = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop)
    db = 20 * np.log10(rms + 1e-9)
    per = []
    for s in np.arange(0, dur, 0.5):
        m = (t >= s) & (t < s + 0.5)
        per.append(db[m].mean() if m.any() else -90)
    per = np.array(per)
    per -= uniform_filter1d(per, 4).max()
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr, hop_length=hop)
    bt = librosa.frames_to_time(beats, sr=sr, hop_length=hop)
    hop2 = 2048
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop2)
    mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=13, hop_length=hop2)
    X = np.vstack([librosa.util.normalize(chroma, axis=0), librosa.util.normalize(mfcc, axis=1) * 0.7])
    X = librosa.util.normalize(X, axis=0)
    S = X.T @ X
    L = 16
    k = np.outer(np.r_[np.ones(L), -np.ones(L)], np.r_[np.ones(L), -np.ones(L)]) * np.outer(np.hanning(2 * L), np.hanning(2 * L))  # fmt: skip
    nov = np.zeros(S.shape[0])
    for i in range(L, S.shape[0] - L):
        nov[i] = (S[i - L:i + L, i - L:i + L] * k).sum()
    nov = np.maximum(nov, 0)
    nov /= nov.max() + 1e-9
    tn = librosa.frames_to_time(np.arange(len(nov)), sr=sr, hop_length=hop2)
    pk, _ = find_peaks(nov, height=0.25, distance=int(6 * sr / hop2))
    bounds = []
    for p in pk:
        b = tn[p]
        if len(bt):
            b = bt[np.argmin(np.abs(bt - b))]
        i = int(b / 0.5)
        before = per[max(0, i - 6):i].mean() if i > 0 else per[0]
        after = per[i:i + 6].mean()
        bounds.append([round(float(b), 2), round(float(nov[p]), 2), round(float(before), 1), round(float(after), 1)])
    loud = per > -45
    last = (np.where(loud)[0].max() + 1) * 0.5 if loud.any() else dur
    j = len(per) - 1
    while j > 0 and per[j] < per[j - 1] + 0.5 and per[j] < -6:
        j -= 1
    fade_len = (len(per) - 1 - j) * 0.5
    return {
        "duration": round(dur, 2),
        "tempo": round(float(np.atleast_1d(tempo)[0]), 1),
        "firstBeat": round(float(bt[0]), 2) if len(bt) else None,
        "bounds": bounds,
        "lastSound": round(float(last), 1),
        "ending": f"fade of ~{fade_len:.0f} s" if fade_len >= 4 else "ends on a hit/hold",
        "loud4s": [round(float(per[i:i + 8].mean()), 1) for i in range(0, len(per), 8)],
    }


def vocals(paths: list[str], device: str) -> dict[str, dict]:
    """Transcribe each track in 2-minute slices and keep what isn't stock noise."""
    import librosa
    import torch
    from transformers import pipeline

    asr = pipeline(
        "automatic-speech-recognition",
        model="openai/whisper-large-v3-turbo",
        torch_dtype=torch.float16 if device == "cuda" else torch.float32,
        device=device,
    )
    out = {}
    for path in paths:
        y, _ = librosa.load(path, sr=16000, mono=True)
        words: list[str] = []
        for a in range(0, len(y), 16000 * 120):
            res = asr(y[a:a + 16000 * 120], return_timestamps=True, generate_kwargs={"language": "en", "task": "transcribe"}, chunk_length_s=30, batch_size=4)  # fmt: skip
            for c in res["chunks"]:
                text = STOCK.sub("", c["text"]).strip(" .,!?-")
                words += re.findall(r"[a-zA-Z']+", text)
        out[path] = {"vocals": len(set(w.lower() for w in words)) >= 6, "heard": " ".join(words)[:400]}
    return out


def run(job: dict, progress) -> dict:
    files = need(job, "files", list)
    for f in files:
        if f.get("kind") not in ("sfx", "music") or not Path(f.get("path", "")).is_file():
            raise ToolInputError(f"Can't analyse {f.get('name')}: give a kind and an existing path.")
    results = []
    for n, f in enumerate(files):
        meta: dict = {}
        if f["kind"] == "sfx":
            measure(decode(f["path"]), meta)
        else:
            meta.update(music_map(f["path"]))
            meta["lufs_i"] = round(ebur128(decode(f["path"]))[0], 1)
        results.append({"name": f["name"], "kind": f["kind"], "meta": meta})
        progress((n + 1) / len(files) * (60 if any(x.get("vocals") for x in files) else 100), "measuring", f["name"])
    music = [f["path"] for f in files if f["kind"] == "music" and f.get("vocals")]
    if music:
        if music:
            device = job.get("device") or "cpu"
            heard = vocals(music, device)
            for r, f in zip(results, files):
                if f["path"] in heard:
                    r["meta"].update(heard[f["path"]])
        progress(100, "vocals")
    return {"files": results}
