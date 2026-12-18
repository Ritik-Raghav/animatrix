"""Synthesise the custom sound effects for "The Middle of Everything" (our own sounds: no licence needed).

  ~/AI/tts-studio/.venv/bin/python tools/synth_sfx.py videos/middle-of-everything

Writes 48 kHz 24-bit stereo WAVs into <video>/sound/sfx/:
  step-up-0..9, step-down-0..9   the "scale tone": a glassy bell per ×10 step (pitch follows the step)
  shepard-down, shepard-up        endless falling / rising Shepard–Risset glissandi (the Planck plunge, the zoom-out)
  heartbeat                       two soft low beats (the egg cell)
  rewind                          tape-rewind warble (s33)
  digit-spin                      fast ticking that settles (counters)
  glitch                          digital break-up (the equations shatter)
  foam-boil                       granular bubbling (Planck foam, loopable)
  void-drone                      sub drone + air (inside the atom, loopable)
  glass-ping                      a single crystalline ping
  warm-chord                      a slow, warm major-chord swell (the rail lights up)
  sparkle                         twinkling high pings (stars, the deep field)
  light-beam                      a soft rising sine sweep (light crossing space)
  stretch                         a rubbery, slowly bending tone (space stretching)
  suck-out                        a reverse swell that cuts to silence (the floor, before the reveal)
"""
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

SR = 48000
rng = np.random.default_rng(2026)


def t_(sec):
    return np.arange(int(SR * sec)) / SR


def env_ad(n, a, d, curve=4.0):
    """Attack (s) then exponential decay to the end."""
    t = np.arange(n) / SR
    att = np.clip(t / max(a, 1e-4), 0, 1)
    dec = np.exp(-curve * np.clip(t - a, 0, None) / max(d, 1e-4))
    return att * dec


def fade(x, fi=0.005, fo=0.02):
    n = len(x)
    a, b = int(SR * fi), int(SR * fo)
    w = np.ones(n)
    if a: w[:a] = np.linspace(0, 1, a)
    if b: w[-b:] = np.minimum(w[-b:], np.linspace(1, 0, b))
    return x * w


def lp(x, f, order=2):
    return sosfilt(butter(order, f, 'low', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, 'high', fs=SR, output='sos'), x)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)


def reverb(x, sec=1.6, wet=0.25):
    """Cheap stereo reverb: decaying filtered noise convolution (different per channel)."""
    n = int(SR * sec)
    out = []
    for ch in range(2):
        ir = rng.normal(size=n) * np.exp(-6 * np.arange(n) / n)
        ir = lp(ir, 6000)
        ir /= np.sqrt((ir ** 2).sum())
        out.append(np.convolve(x, ir)[: len(x) + n - 1])
    dry = np.pad(x, (0, n - 1))
    return np.stack([dry * (1 - wet) + out[0] * wet * 3, dry * (1 - wet) + out[1] * wet * 3], 1)


def stereo(x, width=0.0):
    if x.ndim == 2:
        return x
    return np.stack([x, x], 1)


def norm(x, peak=0.89):
    m = np.abs(x).max()
    return x / m * peak if m > 0 else x


def bell(freq, dur=1.4, bright=1.0):
    """Glassy FM-ish bell: inharmonic partials with their own decays."""
    t = t_(dur)
    parts = [(1.0, 1.0, 1.0), (2.76, 0.42 * bright, 0.55), (5.40, 0.22 * bright, 0.35), (8.93, 0.10 * bright, 0.2), (2.0, 0.25, 0.8)]
    y = np.zeros_like(t)
    for ratio, amp, dk in parts:
        y += amp * np.sin(2 * np.pi * freq * ratio * t + 0.3 * np.sin(2 * np.pi * freq * 0.5 * t)) * env_ad(len(t), 0.002, dur * dk)
    return y


def shepard(dur, direction=-1, voices=8, base=40.0, octaves=8, rate=0.12):
    """Shepard–Risset glissando: octave-spaced voices sliding forever under a fixed bell-shaped loudness."""
    t = t_(dur)
    y = np.zeros_like(t)
    for v in range(voices):
        pos = (v / voices + direction * rate * t) % 1.0  # position across the octave span, 0..1
        f = base * 2 ** (pos * octaves)
        phase = 2 * np.pi * np.cumsum(f) / SR
        amp = np.exp(-((pos - 0.5) ** 2) / (2 * 0.16 ** 2))  # loudest in the middle of the span
        y += amp * (np.sin(phase) + 0.25 * np.sin(2 * phase))
    return y


def main(vdir: Path):
    out = vdir / "sound/sfx"
    out.mkdir(parents=True, exist_ok=True)
    made = {}

    def save(name, x, rev=None):
        x = stereo(x)
        if rev:
            x = reverb(x[:, 0], *rev)
        x = norm(np.stack([fade(x[:, 0]), fade(x[:, 1])], 1))
        sf.write(out / f"{name}.wav", x, SR, subtype="PCM_24")
        made[name] = len(x) / SR

    # the scale tone: pentatonic, 10 steps each way (down falls, up rises)
    penta = [0, 2, 4, 7, 9]
    for k in range(10):
        semis = penta[k % 5] + 12 * (k // 5)
        save(f"step-up-{k}", bell(523.25 * 2 ** (semis / 12) / 2, 1.3), (1.4, 0.3))
        save(f"step-down-{k}", bell(523.25 * 2 ** (-semis / 12), 1.3, bright=0.8), (1.4, 0.3))

    save("shepard-down", lp(shepard(9.0, -1), 9000) * env_ad(int(9.0 * SR), 1.2, 30), (2.0, 0.3))
    save("shepard-up", lp(shepard(3.4, +1, rate=0.45), 10000) * env_ad(int(3.4 * SR), 0.4, 20), (1.2, 0.2))

    # heartbeat: lub-dub, a low sine thump with a pitch drop + a soft click
    hb = np.zeros(int(SR * 1.6))
    for at, g in [(0.0, 1.0), (0.28, 0.7)]:
        tt = t_(0.32)
        f = 70 * np.exp(-tt * 6) + 38
        thump = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(len(tt), 0.006, 0.18, 5) * g
        click = lp(rng.normal(size=len(tt)), 900) * env_ad(len(tt), 0.001, 0.02, 6) * 0.15 * g
        i = int(at * SR)
        hb[i:i + len(tt)] += thump + click
    save("heartbeat", lp(hb, 400), (1.2, 0.15))

    # tape rewind: warbling high-pitched chirps sweeping up and down
    t = t_(2.6)
    sweep = 900 + 700 * np.sin(2 * np.pi * 7 * t) * np.sin(2 * np.pi * 0.9 * t) + 1400 * t / t[-1]
    rw = np.sin(2 * np.pi * np.cumsum(sweep) / SR) * 0.5 + bp(rng.normal(size=len(t)), 1500, 6000) * 0.25
    save("rewind", rw * env_ad(len(t), 0.08, 6), (0.6, 0.1))

    # digit spin: ticks that start fast and settle
    ds = np.zeros(int(SR * 2.2))
    tick = hp(rng.normal(size=int(SR * 0.012)), 2500) * env_ad(int(SR * 0.012), 0.0005, 0.006, 5)
    pos, gap = 0.0, 0.028
    while pos < 1.9:
        i = int(pos * SR)
        ds[i:i + len(tick)] += tick * (0.7 + 0.3 * rng.random())
        pos += gap
        gap *= 1.045
    save("digit-spin", ds)

    # glitch: bit-crushed, stuttering noise and tones
    g = np.zeros(int(SR * 1.2))
    for k in range(14):
        a = rng.random() * 1.05
        n = int(SR * (0.02 + rng.random() * 0.09))
        seg = np.sign(np.sin(2 * np.pi * (200 + rng.random() * 3000) * (np.arange(n) / SR))) * 0.5 + rng.normal(size=n) * 0.4
        seg = np.round(seg * 4) / 4
        i = int(a * SR)
        g[i:i + n] += seg[: len(g) - i] * env_ad(min(n, len(g) - i), 0.001, n / SR * 0.8, 2)
    save("glitch", bp(g, 300, 9000))

    # foam boil: dense granular bubbling (loopable texture)
    fb = np.zeros(int(SR * 8))
    for k in range(900):
        f0 = 180 + rng.random() ** 2 * 1800
        n = int(SR * (0.01 + rng.random() * 0.05))
        tt = (np.arange(n) / SR)
        grain = np.sin(2 * np.pi * (f0 * (1 + 2.5 * tt / tt[-1])) * tt) * np.hanning(n)
        i = int(rng.random() * (len(fb) - n))
        fb[i:i + n] += grain * rng.random() * 0.4
    fb += lp(rng.normal(size=len(fb)), 300) * 0.25
    save("foam-boil", fb, (1.0, 0.25))

    # void drone: sub sine + slow beating + filtered air
    t = t_(12)
    vd = 0.6 * np.sin(2 * np.pi * 41 * t) + 0.35 * np.sin(2 * np.pi * 41.6 * t) + 0.2 * np.sin(2 * np.pi * 82.3 * t)
    vd += bp(rng.normal(size=len(t)), 200, 900) * 0.12 * (0.6 + 0.4 * np.sin(2 * np.pi * 0.07 * t))
    save("void-drone", vd * env_ad(len(t), 1.5, 60), (2.0, 0.2))

    save("glass-ping", bell(1760, 2.0, bright=1.3), (2.2, 0.35))

    # warm chord: a slow swell of a D major add9 chord (soft saw through a low-pass, detuned)
    t = t_(6.0)
    wc = np.zeros_like(t)
    for f in [146.83, 220.0, 293.66, 369.99, 440.0, 659.25]:
        for det in (-0.004, 0.004):
            ph = 2 * np.pi * f * (1 + det) * t
            wc += sum(np.sin(ph * h) / h for h in range(1, 7)) * 0.12
    wc = lp(wc, 1800) * np.clip(t / 1.4, 0, 1) * np.exp(-np.clip(t - 3.5, 0, None) * 1.2)
    save("warm-chord", wc, (2.6, 0.35))

    # sparkle: scattered high pings
    sp = np.zeros(int(SR * 2.4))
    for k in range(26):
        f = 2000 + rng.random() * 4000
        p = bell(f, 0.5, bright=0.5) * (0.3 + 0.7 * rng.random())
        i = int(rng.random() * (len(sp) - len(p)))
        sp[i:i + len(p)] += p
    save("sparkle", sp, (1.5, 0.3))

    # light beam: a soft sine sweep upward with shimmer
    t = t_(3.0)
    f = 300 * 2 ** (2.5 * t / t[-1])
    lb = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.3 * np.sin(2 * np.pi * np.cumsum(f * 2.01) / SR)
    save("light-beam", lb * np.abs(np.sin(np.pi * t / t[-1])) ** 1.5, (1.8, 0.35))

    # stretch: a low tone that bends slowly downward with a wobble (space stretching)
    t = t_(5.0)
    f = 180 * 2 ** (-1.2 * t / t[-1]) * (1 + 0.01 * np.sin(2 * np.pi * 5 * t))
    st = sum(np.sin(2 * np.pi * np.cumsum(f * h) / SR) / h for h in (1, 2, 3)) * np.sin(np.pi * t / t[-1])
    save("stretch", lp(st, 1500), (2.0, 0.3))

    # suck-out: reversed swell that ends abruptly (for cutting to silence)
    t = t_(1.3)
    so = (bp(rng.normal(size=len(t)), 200, 5000) * 0.6 + np.sin(2 * np.pi * 60 * t) * 0.6) * (t / t[-1]) ** 3
    save("suck-out", so)

    for k, v in made.items():
        print(f"{k:16s} {v:5.2f}s")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
