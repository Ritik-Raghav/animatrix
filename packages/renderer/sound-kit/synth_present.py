"""Synthesise the custom sound effects for "You've Never Seen the Present" (our own sounds: no licence needed).

  ~/AI/tts-studio/.venv/bin/python tools/synth_present.py videos/never-seen-the-present

Writes 48 kHz 24-bit stereo WAVs into <video>/sound/sfx/ (helpers shared with tools/synth_sfx.py and synth_light.py):
  jump-tick-0..2   a tiny dry tick for each eye jump (saccade)
  lid-click        a soft, wet blink click with a little body
  gauge-dip        a tone that sinks and comes back (vision turned down around a blink)
  blip-0..3        soft nerve-signal blips, four pitches
  light-zap        a fast glassy zap (one bead of light from screen to eye)
  ray-shimmer      a soft glassy shimmer (rays bending through the lens)
  sensor-pad       a glittering high bed, loopable 8 s (the field of light sensors)
  merge-rush       a rush that narrows into one tone (a hundred lanes into one cable)
  moon-0..9        ten soft chimes rising on a pentatonic scale (the moons sliding into the blind spot)
  hole-note        a deep, clean note that swells and fades (a hole opens)
  crackle          a fine electrical crackle, loopable 4 s (signals on the retina's wires)
  bar-slide        a gliding tone (the bar sliding between the squares)
  glitch-0..6      seven distinct digital glitches (the reveal's stacking flaws, the swapped frame)
  lamp-buzz        an electrical buzz that cuts out and back (the lamp flickering)
  pluck-0..3       soft plucked notes (the tickling finger)
  chest-thump      a padded low thump (the gorilla's chest)
  tape-stop        everything slowing to a stop (the freeze); tape-start the reverse (unfreezing)
  tap-0..2         soft taps on skin (the taps on the arm)
  sync-chime       a warm two-note chime (sight and sound arriving together)
  wave-pulse       a soft low whoomp (waves at the back of the head)
  card-flip        a quick card flick (the red card turning over)
  blur-swell       an airy swell (vision blurring past the thumb)
  ghost-land       a soft airy landing (the late ghost reaching the hand)
  snip             a metallic shear snip (the brain's scissors)
"""
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parent))
from synth_light import reverb, tick  # noqa: E402
from synth_sfx import SR, bell, bp, env_ad, fade, hp, lp, norm, rng, stereo, t_  # noqa: E402


def pluck(freq, dur=0.9, damp=0.996):
    """Karplus–Strong plucked string."""
    n = int(SR * dur)
    p = int(SR / freq)
    buf = np.random.default_rng(int(freq)).uniform(-1, 1, p)
    y = np.zeros(n)
    for i in range(n):
        y[i] = buf[i % p]
        buf[i % p] = damp * 0.5 * (buf[i % p] + buf[(i + 1) % p])
    return lp(y, 4000)


def glide(f0, f1, dur, shape=1.0):
    t = t_(dur)
    f = f0 * (f1 / f0) ** ((t / t[-1]) ** shape)
    return np.sin(2 * np.pi * np.cumsum(f) / SR), t


def main(vdir: Path):
    out = vdir / "sound/sfx"
    out.mkdir(parents=True, exist_ok=True)
    made = {}

    def save(name, x, rev=None, peak=0.89):
        if x.ndim == 1:
            x = fade(x, 0.002, min(0.06, len(x) / SR / 4))  # never end the dry sound abruptly (a click before the tail)
        x = stereo(x)
        if rev:
            x = reverb(x[:, 0], *rev)
        x = norm(np.stack([fade(x[:, 0]), fade(x[:, 1])], 1), peak)
        sf.write(out / f"{name}.wav", x, SR, subtype="PCM_24")
        made[name] = len(x) / SR

    # eye jumps: tiny dry ticks
    for k in range(3):
        save(f"jump-tick-{k}", tick(4200 + 500 * k, 0.07, body=0.15), (0.3, 0.08))

    # blink: a soft, wet click with body
    t = t_(0.16)
    y = bp(rng.normal(size=len(t)), 600, 3200) * env_ad(len(t), 0.001, 0.012) + np.sin(2 * np.pi * 180 * t) * env_ad(len(t), 0.002, 0.04) * 0.8
    save("lid-click", y, (0.4, 0.12))

    # the vision gauge: a tone sinking and coming back
    t = t_(0.9)
    f = 520 * (1 - 0.45 * np.sin(np.pi * np.clip(t / 0.75, 0, 1)))
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(len(t), 0.02, 0.9, 2.0)
    save("gauge-dip", lp(y, 2500), (0.8, 0.2))

    # nerve-signal blips
    for k, fr in enumerate([880, 1047, 1175, 1319]):
        t = t_(0.14)
        y = (np.sin(2 * np.pi * fr * t) + 0.3 * np.sin(4 * np.pi * fr * t)) * env_ad(len(t), 0.002, 0.05)
        save(f"blip-{k}", y, (0.6, 0.2), peak=0.7)

    # one bead of light: a fast rising glassy zap with a shimmering tail
    s, t = glide(900, 5200, 0.22, 0.6)
    y = fade(s * env_ad(len(t), 0.004, 0.2, 2.5), 0.001, 0.05)
    tail = sum(np.sin(2 * np.pi * fr * t_(0.9)) / (1 + i) for i, fr in enumerate([3951, 5274, 6272])) * env_ad(int(SR * 0.9), 0.01, 0.6)
    save("light-zap", np.concatenate([y, np.zeros(int(SR * 0.9) - len(y))]) * 0.8 + tail * 0.5, (1.2, 0.3))

    # rays bending: a soft glassy shimmer
    t = t_(1.8)
    y = sum(np.sin(2 * np.pi * fr * t + i) * (0.5 + 0.5 * np.sin(2 * np.pi * (3 + i) * t)) / (1 + i * 0.5) for i, fr in enumerate([1568, 2093, 2637, 3136]))
    save("ray-shimmer", y * env_ad(len(t), 0.25, 1.4, 2.0), (1.6, 0.35))

    # the sensor field: a glittering high bed (loopable)
    t = t_(8.5)
    y = np.zeros_like(t)
    for k in range(70):
        st = rng.uniform(0, 8.3)
        fr = rng.choice([2093, 2349, 2637, 3136, 3520, 4186])
        i = int(st * SR)
        g = bell(fr, 0.6, bright=0.4) * 0.25
        y[i:i + len(g)] += g[: len(y) - i]
    y += lp(rng.normal(size=len(t)), 9000) * 0.01
    n = int(SR * 0.5)
    y[:n] = y[:n] * np.linspace(0, 1, n) + y[-n:] * np.linspace(1, 0, n)
    save("sensor-pad", y[:-n], (1.8, 0.4), peak=0.6)

    # a hundred lanes into one: a broad rush narrowing into a tone
    t = t_(2.6)
    u = t / t[-1]
    # a bank of fixed bands; the high and low ones fade out over time so the rush narrows smoothly (no seams)
    bands = [(200, 500), (500, 1000), (1000, 2000), (2000, 4000), (4000, 8000)]
    y = np.zeros_like(t)
    for k, (lo, hi) in enumerate(bands):
        centre = abs(k - 1.6) / 2.4  # band 1–2 (500–2000 Hz) survive longest
        w = np.clip(1 - u * (0.4 + 1.4 * centre), 0, 1) ** 1.5
        y += bp(rng.normal(size=len(t)), lo, hi) * w
    y *= np.clip(t / 0.4, 0, 1) * np.clip((t[-1] - t) / 0.3, 0, 1)
    y += np.sin(2 * np.pi * 440 * t) * np.clip((t - 1.4) / 1.0, 0, 1) * 0.5 * np.clip((t[-1] - t) / 0.3, 0, 1)
    save("merge-rush", y, (1.0, 0.2))

    # ten moons: soft chimes on a pentatonic scale, rising
    scale = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760]
    for k, fr in enumerate(scale):
        save(f"moon-{k}", bell(fr, 1.2, bright=0.5), (1.4, 0.3), peak=0.6)

    # a hole opens: a deep clean note that swells and fades
    t = t_(2.8)
    y = (np.sin(2 * np.pi * 55 * t) + 0.4 * np.sin(2 * np.pi * 110 * t) + 0.1 * np.sin(2 * np.pi * 165 * t)) * np.sin(np.pi * np.clip(t / 2.8, 0, 1)) ** 1.5
    save("hole-note", y, (1.6, 0.25))

    # signals on the wires: a fine crackle (loopable)
    t = t_(4.5)
    y = np.zeros_like(t)
    for k in range(260):
        i = int(rng.uniform(0, 4.4) * SR)
        g = hp(rng.normal(size=300), 2500) * np.exp(-np.arange(300) / 40) * rng.uniform(0.2, 1)
        y[i:i + 300] += g[: len(y) - i]
    n = int(SR * 0.5)
    y[:n] = y[:n] * np.linspace(0, 1, n) + y[-n:] * np.linspace(1, 0, n)
    save("crackle", y[:-n], (0.5, 0.15), peak=0.6)

    # the bar sliding between the squares: a gliding tone
    s, t = glide(330, 660, 1.0, 0.8)
    save("bar-slide", (s + 0.3 * np.sin(2 * np.pi * np.cumsum(330 * 2 ** (t / t[-1])) / SR * 2)) * env_ad(len(t), 0.05, 1.0, 1.5), (1.0, 0.25))

    # digital glitches: seven distinct ones
    for k in range(7):
        r = np.random.default_rng(700 + k)
        dur = 0.25 + 0.1 * (k % 3)
        t = t_(dur)
        base = np.sign(np.sin(2 * np.pi * (80 + 60 * k) * t)) * 0.4 + r.normal(size=len(t)) * 0.3
        hold = max(1, int(SR / (800 + 900 * k)))
        crushed = np.repeat(base[::hold], hold)[: len(t)]  # sample-and-hold "bit crush"
        gate = (np.floor(t * (18 + 7 * k)) % 2 == 0).astype(float) if k % 2 else np.ones_like(t)
        y = bp(crushed, 150 + 40 * k, 6000) * gate * env_ad(len(t), 0.003, dur * 0.8, 2.0)
        save(f"glitch-{k}", y, (0.4, 0.12), peak=0.75)

    # the lamp flickering: a mains buzz that cuts out and back
    t = t_(0.55)
    buzz = sum(np.sin(2 * np.pi * 50 * h * t) / h for h in (1, 2, 3, 5, 7)) + hp(rng.normal(size=len(t)), 3000) * 0.15
    cut = np.ones_like(t)
    for a, b in [(0.08, 0.14), (0.2, 0.24), (0.3, 0.37)]:
        cut[int(a * SR):int(b * SR)] = 0.05
    save("lamp-buzz", lp(buzz * cut, 4000) * env_ad(len(t), 0.005, 0.55, 1.5), None, peak=0.7)

    # tickling: soft plucks
    for k, fr in enumerate([392, 494, 587, 659]):
        save(f"pluck-{k}", pluck(fr, 0.8), (0.9, 0.2), peak=0.7)

    # the gorilla's chest: a padded low thump
    t = t_(0.35)
    y = np.sin(2 * np.pi * (70 + 40 * np.exp(-t * 30)) * t) * env_ad(len(t), 0.002, 0.18) + lp(rng.normal(size=len(t)), 600) * env_ad(len(t), 0.001, 0.04) * 0.6
    save("chest-thump", y, (0.5, 0.12))

    # the freeze: a chord slowing to a stop; the reverse unfreezes
    t = t_(0.7)
    rate = np.clip(1 - t / 0.65, 0, 1) ** 1.5
    ph = np.cumsum(rate) / SR
    y = sum(np.sin(2 * np.pi * fr * ph) for fr in (220, 277, 330, 440)) * np.clip(rate * 3, 0, 1)
    save("tape-stop", lp(y, 3000), (0.6, 0.15))
    save("tape-start", lp(y[::-1], 3000), (0.6, 0.15))

    # taps on skin: soft, muted thuds
    for k in range(3):
        t = t_(0.12)
        y = lp(np.random.default_rng(900 + k).normal(size=len(t)), 900 + 200 * k) * env_ad(len(t), 0.001, 0.02) + np.sin(2 * np.pi * (160 + 30 * k) * t) * env_ad(len(t), 0.001, 0.03) * 0.6
        save(f"tap-{k}", y, (0.3, 0.1))

    # sight and sound together: a warm two-note chime
    t = t_(1.6)
    y = bell(659, 1.6, 0.5) + bell(988, 1.6, 0.5) * 0.7
    save("sync-chime", y, (1.6, 0.3), peak=0.7)

    # waves at the back of the head: a soft low whoomp
    s, t = glide(60, 120, 0.7, 0.5)
    save("wave-pulse", s * np.sin(np.pi * t / t[-1]) ** 2, (1.2, 0.3), peak=0.7)

    # the red card flicking over: a quick swish with a paper tick
    t = t_(0.3)
    u = t / t[-1]
    y = (bp(rng.normal(size=len(t)), 1200, 3000) * (1 - u) + bp(rng.normal(size=len(t)), 3000, 9000) * u) * env_ad(len(t), 0.06, 0.2)
    save("card-flip", y, (0.4, 0.12))

    # vision blurring: an airy swell
    t = t_(1.4)
    y = lp(rng.normal(size=len(t)), 1800) * np.sin(np.pi * np.clip(t / 1.4, 0, 1)) ** 2
    save("blur-swell", y, (1.0, 0.3), peak=0.6)

    # the late ghost landing: a low whoomp and a faint shimmer
    s, t = glide(140, 70, 0.5, 0.7)
    y = s * env_ad(len(t), 0.01, 0.4) + sum(np.sin(2 * np.pi * fr * t) for fr in (2637, 3520)) * env_ad(len(t), 0.02, 0.35) * 0.15
    save("ghost-land", y, (1.2, 0.3), peak=0.7)

    # the brain's scissors: a metallic shear snip
    t = t_(0.18)
    y = bp(rng.normal(size=len(t)), 3500, 11000) * env_ad(len(t), 0.002, 0.03) + bell(4100, 0.18, 0.6) * env_ad(len(t), 0.001, 0.05) * 0.5
    save("snip", y, (0.3, 0.1))

    for k, v in made.items():
        print(f"{k:14s} {v:5.2f} s")
    print(f"{len(made)} files → {out}")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
