"""Synthesise the custom sound effects for "Light Never Ages" (our own sounds: no licence needed).

  ~/AI/tts-studio/.venv/bin/python tools/synth_light.py videos/light-never-ages

Writes 48 kHz 24-bit stereo WAVs into <video>/sound/sfx/ (helpers shared with tools/synth_sfx.py):
  clock-tick          the light clock: a small, clean glass tick (one per bounce)
  clock-tick-warm     the same tick, lower and softer (the clock by the sofa, the ending)
  clock-tick-lo       a lower tick for a second clock on screen (the ship's clock beside yours)
  geiger-0..3         single Geiger-counter clicks (muons arriving), four variants
  speed-rise          a smooth rising tone, 2.4 s (the speed dial climbing)
  gw-chirp            a gravitational-wave "chirp" shaped like LIGO's: frequency and loudness rise together (f ∝ (t_c − t)^−3/8), then a short ring-down
  gamma-shimmer       a bright, high shimmer (the gamma-ray flash arriving)
  magnet-hum          the LHC tunnel: mains hum, a cryogenic hiss and a slow beating (loopable, 8 s)
  key-0..3            soft key clicks (the title typing and deleting)
  strike              a quick pen-like swish (LIGHT struck out)
  spin-up             ticks accelerating into a whirr (the energy dial whirling to infinity)
  domino-0..3         small hard tile clicks (dominoes toppling), four pitches
  front-pass          a soft airy sweep (a wavefront passing a detector)
"""
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parent))
from scipy.signal import fftconvolve  # noqa: E402
from synth_sfx import SR, bell, bp, env_ad, fade, hp, lp, norm, rng, stereo, t_  # noqa: E402


def reverb(x, sec=1.6, wet=0.25):
    """Same stereo reverb as synth_sfx.reverb (decaying filtered-noise impulse per channel), via FFT convolution."""
    n = int(SR * sec)
    out = []
    for ch in range(2):
        ir = rng.normal(size=n) * np.exp(-6 * np.arange(n) / n)
        ir = lp(ir, 6000)
        ir /= np.sqrt((ir ** 2).sum())
        out.append(fftconvolve(x, ir)[: len(x) + n - 1])
    dry = np.pad(x, (0, n - 1))
    return np.stack([dry * (1 - wet) + out[0] * wet * 3, dry * (1 - wet) + out[1] * wet * 3], 1)


def tick(freq=3200.0, dur=0.35, body=0.5):
    """A glass tick: a very short, bright bell plus a click of filtered noise."""
    t = t_(dur)
    y = bell(freq, dur, bright=0.7) * env_ad(len(t), 0.0008, 0.08)
    click = hp(rng.normal(size=len(t)), 2500) * env_ad(len(t), 0.0003, 0.006) * 0.6
    thump = np.sin(2 * np.pi * 420 * t) * env_ad(len(t), 0.001, 0.02) * body
    return y + click + thump


def geiger(seed):
    """One Geiger click: a sharp broadband crack with a little tube ring."""
    r = np.random.default_rng(seed)
    t = t_(0.06)
    crack = r.normal(size=len(t)) * env_ad(len(t), 0.0002, 0.0025 + 0.001 * r.random())
    ring = np.sin(2 * np.pi * (2400 + 600 * r.random()) * t) * env_ad(len(t), 0.0002, 0.012) * 0.35
    return hp(crack, 900) + ring


def chirp(dur=1.3, f0=60.0, f1=520.0, ring=0.25):
    """Inspiral chirp: f(t) = f0 (1 − t/T)^−3/8, amplitude ∝ f^(2/3); harmonics so it reads on small speakers."""
    T = dur
    t = t_(dur)
    tau = np.clip(1 - t / T, 1e-4, 1)
    f = np.minimum(f0 * tau ** (-3 / 8), f1)
    ph = 2 * np.pi * np.cumsum(f) / SR
    amp = (f / f1) ** (2 / 3)
    y = amp * (np.sin(ph) + 0.45 * np.sin(2 * ph) + 0.2 * np.sin(3 * ph))
    # ring-down at the merger frequency
    tr = t_(ring)
    rd = np.sin(2 * np.pi * f1 * tr + ph[-1]) * np.exp(-tr / (ring / 5))
    return np.concatenate([y, rd]) * 0.9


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

    save("clock-tick", tick(3200, 0.4), (0.9, 0.22))
    save("clock-tick-warm", lp(tick(2100, 0.5, body=0.7), 5000), (1.2, 0.3))
    save("clock-tick-lo", tick(2350, 0.45, body=0.6), (0.9, 0.22))  # a second clock beside the first (the ship's)
    for k in range(4):
        save(f"geiger-{k}", geiger(100 + k))

    # the speed dial: a sine/triangle blend gliding up two octaves, easing out
    t = t_(2.4)
    f = 180 * 4 ** ((t / t[-1]) ** 0.8)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = (np.sin(ph) + 0.3 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph)) * np.clip(t / 0.15, 0, 1) * np.clip((t[-1] - t) / 0.4, 0, 1)
    save("speed-rise", lp(y, 3500), (1.0, 0.2))

    save("gw-chirp", chirp(), (1.4, 0.25))

    # gamma-ray shimmer: a cluster of high partials with fast tremolo, bright attack, long airy tail
    t = t_(2.2)
    y = np.zeros_like(t)
    for k, fr in enumerate([2637, 3136, 3951, 4699, 5274, 6272]):
        y += np.sin(2 * np.pi * fr * t + k) * (0.6 + 0.4 * np.sin(2 * np.pi * (9 + k) * t)) / (1 + k * 0.4)
    y = y * env_ad(len(t), 0.01, 1.6) + hp(rng.normal(size=len(t)), 6000) * env_ad(len(t), 0.005, 0.5) * 0.3
    save("gamma-shimmer", y, (2.0, 0.35))

    # LHC tunnel bed: hum + harmonics, a cryo hiss, a slow beat; loopable (seamless ends)
    t = t_(8.0)
    hum = sum(np.sin(2 * np.pi * 50 * h * t + h) / h for h in (1, 2, 3, 4, 6)) * (0.8 + 0.2 * np.sin(2 * np.pi * 0.25 * t))
    hiss = bp(rng.normal(size=len(t)), 1500, 9000) * 0.12
    y = lp(hum, 900) * 0.5 + hiss
    n = int(SR * 0.5)
    y[:n] = y[:n] * np.linspace(0, 1, n) + y[-n:] * np.linspace(1, 0, n)  # crossfade the loop point
    save("magnet-hum", y[:-n])

    # key clicks: a short plastic click with a little body, four variants
    for k in range(4):
        r = np.random.default_rng(300 + k)
        t = t_(0.09)
        click = bp(r.normal(size=len(t)), 1800 + 500 * k, 7000) * env_ad(len(t), 0.0004, 0.006)
        body = np.sin(2 * np.pi * (240 + 40 * k) * t) * env_ad(len(t), 0.001, 0.025) * 0.5
        save(f"key-{k}", click + body)

    # strike: a pen-like swish (band-passed noise sweeping up)
    t = t_(0.38)
    x = rng.normal(size=len(t))
    y = np.concatenate([bp(x[i:i + 1200], 800 + 9000 * i / len(t), 1600 + 12000 * i / len(t)) for i in range(0, len(t), 1200)])[: len(t)]
    save("strike", y * env_ad(len(t), 0.03, 0.25), (0.6, 0.15))

    # spin-up: ticks accelerating from 4/s to a whirr, with a rising tone underneath
    dur = 2.6
    t = t_(dur)
    y = np.zeros_like(t)
    tk = tick(2600, 0.12, body=0.2) * 0.6
    pos, rate = 0.0, 4.0
    while pos < dur - 0.1:
        i = int(pos * SR)
        seg = tk[: len(y) - i]
        y[i:i + len(seg)] += seg
        rate = min(60.0, rate * 1.18)  # capped: an uncapped geometric rate never reaches the end
        pos += 1 / rate
    f = 120 * 6 ** ((t / dur) ** 1.5)
    y += np.sin(2 * np.pi * np.cumsum(f) / SR) * (t / dur) ** 2 * 0.5
    save("spin-up", y, (1.0, 0.2))

    # domino clicks: hard, short, with a hollow tile resonance; four pitches
    for k in range(4):
        r = np.random.default_rng(400 + k)
        t = t_(0.18)
        crack = hp(r.normal(size=len(t)), 1200) * env_ad(len(t), 0.0003, 0.004)
        res = sum(np.sin(2 * np.pi * fr * t) * env_ad(len(t), 0.0005, d) for fr, d in ((1500 + 180 * k, 0.03), (3400 + 300 * k, 0.012), (620 + 60 * k, 0.04)))
        save(f"domino-{k}", crack + 0.5 * res, (0.5, 0.12))

    # a wavefront passing: airy noise swelling and falling (1.2 s)
    t = t_(1.2)
    y = bp(rng.normal(size=len(t)), 400, 6000) * np.sin(np.pi * t / t[-1]) ** 2
    save("front-pass", y, (1.0, 0.2))

    for k, v in made.items():
        print(f"{k:16s} {v:5.2f}s")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
