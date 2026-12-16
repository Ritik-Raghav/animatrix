"""Audio measurements: pitch and pauses, vocal effort, forced alignment, signal health.

Ported from video-studio's voice2.py and align.py, where these were tuned on real takes.
Heavy imports (librosa, torch) happen inside the functions, so the command-line contract and the
pure rules load without them.
"""
from __future__ import annotations

import math

import numpy as np

from .rules import hush_issues

NOISE_LIMIT_DBFS = -40.0


def load(path: str) -> tuple[np.ndarray, int]:
    """Mono float32 samples and the sample rate."""
    import soundfile as sf

    w, sr = sf.read(path, dtype="float32", always_2d=True)
    return w.mean(axis=1), sr


def prosody(w: np.ndarray, sr: int) -> tuple[float, float]:
    """Pitch variety (semitone standard deviation) and the longest pause inside the take, in s."""
    import librosa

    y = librosa.resample(w, orig_sr=sr, target_sr=16000)
    f0, voiced, _ = librosa.pyin(y, fmin=65, fmax=320, sr=16000, frame_length=1024, hop_length=320)
    f0 = f0[voiced & np.isfinite(f0)]
    semis = 12 * np.log2(f0 / np.median(f0)) if f0.size > 10 else np.zeros(1)
    win = 320
    n = len(y) // win
    rms = 20 * np.log10(np.sqrt((y[: n * win].reshape(n, win) ** 2).mean(1)) + 1e-9)
    run = best = 0
    for quiet in (rms < -40)[10:-10]:  # pauses at the very edges don't count
        run = run + 1 if quiet else 0
        best = max(best, run)
    return float(np.std(semis)), best * win / 16000


def effort(w: np.ndarray, sr: int, ref: dict | None = None) -> dict:
    """Median pitch overall and in the second half, level and spectral tilt of voiced frames."""
    import librosa

    y = librosa.resample(w, orig_sr=sr, target_sr=16000)
    f0, vf, _ = librosa.pyin(y, fmin=65, fmax=320, sr=16000, frame_length=1024, hop_length=320)
    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=320)[0][: len(vf)]
    spoken = rms > rms.max() * 0.03
    v = vf & spoken
    spec = np.abs(librosa.stft(y, n_fft=1024, hop_length=320))[:, : len(vf)]
    fr = librosa.fft_frequencies(sr=16000, n_fft=1024)
    lo, hi = spec[(fr > 80) & (fr < 1000)].sum(0), spec[(fr > 1000) & (fr < 4000)].sum(0)
    half = len(vf) // 2
    fallback = (ref or {}).get("f0_hz", 139.0)
    med = float(np.nanmedian(f0[v])) if v.any() else fallback
    tail = float(np.nanmedian(f0[half:][v[half:]])) if v[half:].any() else med
    m = {
        "f0Hz": round(med, 1),
        "tailF0Hz": round(tail, 1),
        "levelDb": round(float(20 * np.log10(np.sqrt((rms[spoken] ** 2).mean()) + 1e-9)), 1),
        "tiltDb": round(float(20 * np.log10((hi[v].sum() + 1e-9) / (lo[v].sum() + 1e-9))), 1),
    }
    m["issues"] = hush_issues(m, ref)
    return m


def health(w: np.ndarray, sr: int) -> dict:
    """Clipping, noise floor and sample rate: the signal checks on every take."""
    peak = float(np.max(np.abs(w))) if w.size else 0.0
    clipped = int(np.sum(np.abs(w) >= 0.999))
    win = max(1, sr // 50)  # 20 ms
    n = len(w) // win
    if n:
        frames = 20 * np.log10(np.sqrt((w[: n * win].reshape(n, win) ** 2).mean(1)) + 1e-9)
        noise = float(np.percentile(frames, 10))
    else:
        noise = -120.0
    issues = []
    if clipped > 3:
        issues.append(f"clipped in {clipped} samples")
    # Audible hiss. Clean TTS sits near -47 dBFS between words; a good room, below -60.
    if noise > NOISE_LIMIT_DBFS:
        issues.append(f"noise floor {noise:.0f} dBFS")
    if sr < 16000:
        issues.append(f"sample rate {sr} Hz is too low")
    return {
        "peakDbfs": round(20 * math.log10(peak), 1) if peak > 0 else -120.0,
        "noiseFloorDbfs": round(noise, 1),
        "sampleRate": sr,
        "issues": issues,
    }


class Aligner:
    """Forced alignment with MMS (wav2vec2 CTC): the start and end of every word."""

    def __init__(self, device: str | None = None):
        import torch
        import torchaudio

        self.torch, self.ta = torch, torchaudio
        bundle = torchaudio.pipelines.MMS_FA
        self.sr = bundle.sample_rate
        self.device = device or ("cuda:0" if torch.cuda.is_available() else "cpu")
        self.model = bundle.get_model(with_star=False).to(self.device)
        self.tokenizer, self.aligner = bundle.get_tokenizer(), bundle.get_aligner()

    def reading_spans(self, w, sr, words):
        """Keep the expensive encoder bounded, then align one continuous CTC sequence.

        MMS produces a frame every 320 samples. Trim one second of overlapping context
        at each internal seam. Padding covers the encoder receptive field at the end.
        """
        samples = self.ta.functional.resample(self.torch.from_numpy(w), sr, self.sr)
        stride, window, context = 320, 15 * self.sr, self.sr
        emissions = []
        with self.torch.inference_mode():
            for start in range(0, samples.numel(), window):
                left = max(0, start - context)
                segment = samples[left:start + window + context]
                if start + window + context >= samples.numel():
                    segment = self.torch.nn.functional.pad(segment, (0, stride))
                output, _ = self.model(segment.unsqueeze(0).to(self.device))
                first = (start - left) // stride
                emissions.append(output[0, first:first + window // stride].cpu())
        tokens = self.tokenizer(words)
        found = self.aligner(self.torch.cat(emissions), tokens)
        scale = stride / self.sr
        return [(s[0].start * scale, s[-1].end * scale) for s in found]

    def spans(self, w: np.ndarray, sr: int, words: list[str]) -> list[tuple[float, float]]:
        x = self.ta.functional.resample(self.torch.from_numpy(w).unsqueeze(0), sr, self.sr).to(self.device)
        with self.torch.inference_mode():
            emission, _ = self.model(x)
        found = self.aligner(emission[0].cpu() if self.device != "cpu" else emission[0], self.tokenizer(words))
        ratio = x.size(1) / emission.size(1) / self.sr
        return [(s[0].start * ratio, s[-1].end * ratio) for s in found]


def peaks(w):
    """A compact peak envelope for the review player, without sending PCM in project JSON."""
    size = max(1, len(w) // 256)
    values = np.abs(w[:size * 256])
    if len(values) < 256:
        return []
    return np.round(values.reshape(256, size).max(axis=1), 3).tolist()
