"""The final audio mix (F17), ported from video-studio's `tools/mix.py` and `tools/mask_scan.py`: narration +
sound effects + music on the animation's clock, mastered to -14 LUFS with true peaks at or under -1 dBTP, 48 kHz
stereo, 24-bit, then the masking scan of the stems (PLAYBOOK section 11, lessons 3, 22 and 23).

Levels are relative to the narration (mastered at -19 LUFS), so a cue sheet keeps working when a file is swapped:
  hit  lvl = loudness of the sound's loudest 400 ms, in LU relative to the narration
  bed  lvl / music lvl = integrated loudness relative to the narration (music: when the voice is silent)

Cues ("at", "from", "to", "cue"): 'sNN' (line start), 'sNN:end', 'sNN:word[:nth]' (word start, leading it by
0.05 s like the visuals), 'sting' (the title card), 'end', 'cue:NAME' (a named cue from Timing) or 't:SECONDS'.

Input:  {clock: {fps, lines: [{id, start, duration, sourceStart, words}], title, cues, totalFrames},
         narration: master.wav, sfxCues: {...}, musicCues: {...} | null, sounds: {name: {path, meta?}},
         music: {file: path}, outDir, mux?: video}
Output: {wav, stems, lufs, tp, duration, report, meta, masking, mux?}
"""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

from ..contract import ToolInputError, need

SR = 48000
VOICE_LUFS = -19.0
TARGET_LUFS = -14.0
TP_MAX = -1.0


# ---------- io ----------
def decode(path, start: float | None = None, duration: float | None = None):
    """Any audio file -> float32 (n, 2) at 48 kHz."""
    import numpy as np

    cut = (["-ss", f"{start:.6f}"] if start else []) + (["-t", f"{duration:.6f}"] if duration else [])
    raw = subprocess.run(["ffmpeg", "-v", "error", *cut, "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
                         capture_output=True, check=True).stdout  # fmt: skip
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def write(path: Path, x, warnings: list[str]):
    """.wav -> 24-bit PCM, .flac -> 24-bit FLAC (stems: small, lossless)."""
    import numpy as np

    path.parent.mkdir(parents=True, exist_ok=True)
    peak = np.abs(x).max() if len(x) else 0
    if peak >= 1.0:
        warnings.append(f"{path.name} peaks at {20 * np.log10(peak):+.1f} dBFS (would clip)")
    codec = ["-c:a", "pcm_s24le"] if path.suffix == ".wav" else ["-c:a", "flac", "-sample_fmt", "s32", "-bits_per_raw_sample", "24"]  # fmt: skip
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", *codec, str(path)],
                   input=np.ascontiguousarray(x, np.float32).tobytes(), check=True)  # fmt: skip


def parse_ebur128(o: str):
    """(integrated LUFS, true peak dBTP, max momentary LUFS). nan/-inf blocks are silence (lesson 4)."""
    i = float(re.findall(r"I:\s+(-?[\d.]+|-inf|nan) LUFS", o)[-1].replace("-inf", "-200").replace("nan", "-200"))
    tp = float(re.findall(r"Peak:\s+(-?[\d.]+|-inf|nan) dBFS", o)[-1].replace("-inf", "-200").replace("nan", "-200"))
    m = [float(v) for v in re.findall(r"M:\s*(-?[\d.]+)", o)]
    return i, tp, max(m) if m else -200.0


def ebur128(x):
    """Via ffmpeg's BS.1770 meter."""
    import numpy as np

    o = subprocess.run(["ffmpeg", "-nostats", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                        "-af", "ebur128=peak=true", "-f", "null", "-"],
                       input=np.ascontiguousarray(x, np.float32).tobytes(), capture_output=True).stderr.decode()  # fmt: skip
    return parse_ebur128(o)


def db(g):
    return 10 ** (g / 20)


def fade(x, fin, fout):
    import numpy as np

    n = len(x)
    a, b = min(n, int(fin * SR)), min(n, int(fout * SR))
    if a:
        x[:a] *= np.sin(np.linspace(0, np.pi / 2, a))[:, None] ** 2
    if b:
        x[n - b:] *= np.cos(np.linspace(0, np.pi / 2, b))[:, None] ** 2
    return x


def add(bus, x, start):
    """Mix x into bus at sample `start` (clips at both ends)."""
    s = int(round(start))
    a, b = max(0, -s), min(len(x), len(bus) - s)
    if b > a:
        bus[s + a:s + b] += x[a:b]


def loop_to(x, n, xfade=0.5):
    """Loop x to n samples with equal-power crossfades."""
    import numpy as np

    if len(x) >= n:
        return x[:n].copy()
    c = int(xfade * SR)
    out = x.copy()
    while len(out) < n:
        k = min(c, len(out), len(x))
        t = np.linspace(0, np.pi / 2, k)[:, None]
        out[-k:] = out[-k:] * np.cos(t) + x[:k] * np.sin(t)
        out = np.concatenate([out, x[k:]])
    return out[:n]


# ---------- timing ----------
def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9'-]", "", s.lower().replace("’", "'"))


class Clock:
    """Cue times on the animation's clock, rounded to whole frames as Remotion plays them."""

    def __init__(self, clock: dict):
        self.fps = clock["fps"]
        self.lines = {l["id"]: l for l in clock["lines"]}
        self.title = clock.get("title")
        self.cues = {c["name"]: c["frame"] for c in clock.get("cues", [])}
        self.total = clock["totalFrames"] / self.fps

    def t(self, spec: str) -> float:
        f = self.fps
        if spec == "sting":
            if not self.title:
                raise ToolInputError("This video has no title card, so 'sting' isn't a cue.")
            return self.title["startF"] / f
        if spec == "end":
            return self.total
        if spec.startswith("t:"):
            return float(spec[2:])
        if spec.startswith("cue:"):
            if spec[4:] not in self.cues:
                raise ToolInputError(f"Unknown cue '{spec[4:]}'.")
            return max(0, self.cues[spec[4:]] - round(0.05 * f)) / f
        parts = spec.split(":")
        line = self.lines.get(parts[0])
        if not line:
            raise ToolInputError(f"Unknown line in cue '{spec}'.")
        start = line["start"]
        if len(parts) == 1:
            return round(start * f) / f
        if parts[1] == "end":
            return round((start + line["duration"]) * f) / f
        nth = int(parts[2]) if len(parts) > 2 else 1
        hits = [w for w in line["words"] if norm(w["w"]) == norm(parts[1])]
        if len(hits) < nth:
            raise ToolInputError(f"No '{parts[1]}' #{nth} in {parts[0]}.")
        return round((start + hits[nth - 1]["s"] - 0.05) * f) / f


# ---------- build ----------
def voice_stem(narration: str, clock: Clock, n: int):
    """Each line's slice of the master, starting on its whole frame; speech marked from the word timings."""
    import numpy as np

    bus = np.zeros((n, 2), np.float32)
    speech = np.zeros(n, bool)
    master = decode(narration)
    for line in clock.lines.values():
        a = int(round(line["sourceStart"] * SR))
        x = master[a:a + int(round(line["duration"] * SR))]
        s = round(line["start"] * clock.fps) / clock.fps * SR
        add(bus, x, s)
        for w in line["words"]:
            p, q = int(s + w["s"] * SR), int(s + w["e"] * SR)
            speech[max(p, 0):min(q, n)] = True
    return bus, speech


def analyse(x) -> dict:
    """Onset (first moment within 30 dB of the loudest 10 ms), peak (the loudest 10 ms) and length."""
    import numpy as np

    mono = np.abs(x).max(1)
    w = int(0.01 * SR)
    n = len(mono) // w
    rms = np.sqrt((mono[: n * w].reshape(n, w) ** 2).mean(1)) + 1e-9
    db_ = 20 * np.log10(rms)
    pk = int(np.argmax(db_))
    on = int(np.argmax(db_ > db_[pk] - 30))
    return {"duration": round(len(x) / SR, 2), "peak": round(pk * w / SR, 3), "onset": round(on * w / SR, 3), "peak_db": round(float(20 * np.log10(mono.max() + 1e-9)), 1)}  # fmt: skip


def measure(x, m: dict) -> dict:
    """Timing and loudness of a sound effect, filled in where missing. Sounds shorter than the 400 ms loudness window
    are padded with silence for the measurement only (lesson 22: 0.06 s clicks measured -200 and got +170 dB)."""
    import numpy as np

    if "onset" not in m:
        m.update(analyse(x))
    if "m_max" not in m or m["m_max"] <= -150:
        meas = x if len(x) >= int(0.6 * SR) else np.concatenate([x, np.zeros((int(0.6 * SR) - len(x), 2), np.float32)])
        m["lufs_i"], m["tp"], m["m_max"] = ebur128(meas)
    return m


class Sfx:
    def __init__(self, sounds: dict):
        self.sounds = sounds
        self.meta = {k: dict(v.get("meta") or {}) for k, v in sounds.items()}
        self.cache = {}

    def get(self, name):
        if name not in self.cache:
            if name not in self.sounds:
                raise ToolInputError(f"Missing sound effect: {name}.")
            x = decode(self.sounds[name]["path"])
            measure(x, self.meta.setdefault(name, {}))
            self.cache[name] = x
        return self.cache[name]


def duck_from(x, s0, k, duck, ramp=0.15):
    """Apply the duck curve to x (placed at bus sample s0) from local sample k on, with a short blend-in."""
    import numpy as np

    k = max(0, min(len(x), k))
    m = min(len(x), len(duck) - s0) - k
    if m <= 0:
        return x
    d = duck[s0 + k:s0 + k + m]
    w = np.minimum(1.0, np.arange(m) / max(1, int(ramp * SR)))[:, None]
    x[k:k + m] *= 1 - w * (1 - d)
    return x


def gain_for(name: str, lvl: float, m_max: float) -> float:
    g = VOICE_LUFS + lvl - m_max
    if g > 40:
        raise ToolInputError(f"Sound effect {name} would need {g:.0f} dB of gain: its loudness measurement is broken.")
    return g


def sfx_stem(cue: dict, lib: Sfx, clock: Clock, n, speech, report):
    """Hits land at full level on their cue; after `hold` s their tails dip under the voice (dialogue priority).
    Beds sit a little lower while the voice speaks."""
    import numpy as np

    bus = np.zeros((n, 2), np.float32)
    duck_hit = duck_gain(speech, cue.get("duck_db", 5), pre=0.15, post=0.25, ramp=0.25)
    duck_bed = duck_gain(speech, cue.get("bed_duck_db", 3), pre=0.3, post=0.4, ramp=0.5)
    for h in cue.get("hits", []):
        x = lib.get(h["sfx"]).copy()
        m = lib.meta[h["sfx"]]
        if h.get("len"):
            x = fade(x[: int(h["len"] * SR)], 0, min(0.6, h["len"] / 3))
        x *= db(gain_for(h["sfx"], h["lvl"], m["m_max"]))
        anchor = {"onset": m["onset"], "peak": m["peak"], "start": 0}[h.get("align", "onset")]
        t = clock.t(h["at"]) + h.get("offset", 0)
        start = (t - anchor) * SR
        if start < 0:
            x, start = x[int(-start):], 0
        s0 = int(round(start))
        if not h.get("noduck"):
            x = duck_from(x, s0, int((t + h.get("hold", 0.35)) * SR) - s0, duck_hit)
        add(bus, x, s0)
        report.append((t, "hit", h["sfx"], h["at"], h["lvl"], 20 * np.log10(np.abs(x).max() + 1e-9)))
    for b in cue.get("beds", []):
        x = lib.get(b["sfx"])
        m = lib.meta[b["sfx"]]
        t0, t1 = clock.t(b["from"]), clock.t(b["to"])
        seg = loop_to(x[int(b.get("in", 0) * SR):], int((t1 - t0) * SR))
        seg = fade(seg * db(VOICE_LUFS + b["lvl"] - m["lufs_i"]), b.get("fade_in", 0.5), b.get("fade_out", 0.5))
        s0 = int(round(t0 * SR))
        seg = duck_from(seg, s0, 0, duck_bed, ramp=0)
        add(bus, seg, s0)
        report.append((t0, "bed", b["sfx"], f'{b["from"]}..{b["to"]} ({t1 - t0:.1f}s)', b["lvl"], 20 * np.log10(np.abs(seg).max() + 1e-9)))  # fmt: skip
    return bus


def duck_gain(speech, depth_db, pre=0.3, post=0.35, ramp=0.4):
    """Gain curve that dips by depth_db while the voice speaks. Built from the word timings, not a level
    detector, so it never pumps: pauses shorter than pre+post stay ducked; longer ones let the music breathe."""
    import numpy as np
    from scipy.ndimage import uniform_filter1d

    n = len(speech)
    cs = np.concatenate([[0], np.cumsum(speech, dtype=np.int64)])
    idx = np.arange(n)
    act = cs[np.minimum(idx + int(pre * SR) + 1, n)] - cs[np.maximum(idx - int(post * SR), 0)] > 0
    g = np.where(act, db(-depth_db), 1.0).astype(np.float32)
    k = max(1, int(ramp * SR / 2))
    g = uniform_filter1d(uniform_filter1d(g, k), k)  # S-shaped ramps
    return g[:, None]


def music_stem(cfg: dict, files: dict, clock: Clock, n, speech, report, voice=None):
    """Music regions, each a slice of a track, levelled on the slice actually used (not the whole track).
      sync {track: s, cue, offset}: that moment of the track lands on the cue. The in-point is derived; if it would
          fall before the track's start, the region starts later instead.
      Regions never loop unless "loop": true; a track that runs out simply ends there (its own ending).
      dropouts [{from, to, fade_out, fade_in}]: the music stops for a beat the script wants in silence.
      ceiling_db (optional): while the voice speaks, the music is held at least this many dB under it."""
    import numpy as np

    bus = np.zeros((n, 2), np.float32)
    tracks = {}
    for r in cfg["regions"]:
        if r["file"] not in files:
            raise ToolInputError(f"Missing music track: {r['file']}.")
        if r["file"] not in tracks:
            tracks[r["file"]] = decode(files[r["file"]])
        x = tracks[r["file"]]
        t0, t1 = clock.t(r["from"]) + r.get("offset", 0), clock.t(r["to"]) + r.get("end_offset", 0)
        tin = r.get("in", 0.0)
        if "sync" in r:
            sy = r["sync"]
            tin = sy["track"] - (clock.t(sy["cue"]) + sy.get("offset", 0) - t0)
        if tin < 0:
            t0, tin = t0 - tin, 0.0
        avail = len(x) / SR - tin
        a = int(tin * SR)
        if t1 - t0 > avail and not r.get("loop"):
            t1 = t0 + avail
        seg = loop_to(x[a:], int((t1 - t0) * SR), xfade=r.get("xfade", 2.0))
        i, _, _ = ebur128(seg)
        seg = fade(seg * db(VOICE_LUFS + r["lvl"] - i), r.get("fade_in", 2.0), r.get("fade_out", 3.0))
        add(bus, seg, t0 * SR)
        report.append((t0, "music", r["file"], f"track {tin:.1f}-{tin + t1 - t0:.1f}s ({t1 - t0:.1f}s)", r["lvl"],
                       20 * np.log10(np.abs(seg).max() + 1e-9)))  # fmt: skip
    env = np.ones(n, np.float32)
    for d in cfg.get("dropouts", []):
        a = int((clock.t(d["from"]) + d.get("offset", 0)) * SR)
        b = int((clock.t(d["to"]) + d.get("end_offset", 0)) * SR)
        fo, fi = int(d.get("fade_out", 0.25) * SR), int(d.get("fade_in", 1.0) * SR)
        env[a - fo:a] = np.minimum(env[a - fo:a], np.cos(np.linspace(0, np.pi / 2, fo)) ** 2)
        env[a:b] = 0
        env[b:b + fi] = np.minimum(env[b:b + fi], np.sin(np.linspace(0, np.pi / 2, fi)) ** 2)
        report.append((a / SR, "drop", "music", f'{d["from"]}..{d["to"]}', 0, 0))
    out = bus * duck_gain(speech, cfg.get("duck_db", 7)) * env[:, None]
    if voice is not None and "ceiling_db" in cfg:
        out *= ceiling_gain(out, voice, speech, cfg["ceiling_db"])[:, None]
    return out


def ceiling_gain(music, voice, speech, under_db, win=0.4, hop=0.05, attack=0.25, release=0.9):
    """While the voice speaks, hold the music at least `under_db` below it: a smooth gain from the measured loudness
    of both stems (400 ms windows), with slow attack/release so it never pumps. Only ever turns the music down."""
    import numpy as np

    def loud(x):
        p = (x.astype(np.float64) ** 2).sum(1)
        cs = np.concatenate([[0], np.cumsum(p)])
        w, h = int(win * SR), int(hop * SR)
        starts = np.arange(0, len(p) - w, h)
        return starts + w // 2, 10 * np.log10((cs[starts + w] - cs[starts]) / w + 1e-12)

    c, lm = loud(music)
    _, lv = loud(voice)
    sp = speech[np.minimum(c, len(speech) - 1)]
    over = np.where(sp & (lm > -60), np.maximum(0.0, lm - (lv - under_db)), 0.0)  # dB of reduction needed
    g = np.zeros_like(over)
    a_k, r_k = hop / attack, hop / release
    for i in range(len(over)):
        prev = g[i - 1] if i else 0.0
        g[i] = prev + (over[i] - prev) * (a_k if over[i] > prev else r_k)
    gain = np.interp(np.arange(len(music)), c, -g)
    return (10 ** (gain / 20)).astype(np.float32)


# ---------- master ----------
def limiter(x, ceiling_db, block=0.001, look=0.003, attack_db_ms=3.0, release_db_ms=0.05):
    """Look-ahead brickwall limiter. Gain is computed per 1 ms block in dB with slope limits (fast attack that
    starts before the peak, slow ~60 ms/3 dB release so bass isn't modulated), then interpolated to samples."""
    import numpy as np
    from scipy.ndimage import minimum_filter1d

    B = int(block * SR)
    nb = -(-len(x) // B)
    pk = np.zeros(nb * B, np.float32)
    pk[:len(x)] = np.abs(x).max(1)
    need_ = np.minimum(0.0, ceiling_db - 20 * np.log10(np.maximum(pk.reshape(nb, B).max(1), 1e-9)))
    need_ = minimum_filter1d(need_, 2 * int(look / block) + 1, origin=-int(look / block))  # look ahead
    g = need_.tolist()
    for i in range(1, nb):  # release: rise at most release_db_ms per block
        if g[i] > g[i - 1] + release_db_ms:
            g[i] = g[i - 1] + release_db_ms
    for i in range(nb - 2, -1, -1):  # attack: fall towards a peak at most attack_db_ms per block, ahead of it
        if g[i] > g[i + 1] + attack_db_ms:
            g[i] = g[i + 1] + attack_db_ms
    g = minimum_filter1d(np.array(g), 3)  # so interpolation between block centres never overshoots
    t = (np.arange(nb) + 0.5) * B
    gs = np.interp(np.arange(len(x)), t, g).astype(np.float32)
    return x * (10 ** (gs / 20))[:, None]


def master(mix):
    i, tp, _ = ebur128(mix)
    gain, ceil = TARGET_LUFS - i, TP_MAX - 0.6
    for _ in range(4):
        y = limiter(mix * db(gain), ceil)
        i2, tp2, _ = ebur128(y)
        if abs(i2 - TARGET_LUFS) <= 0.1 and tp2 <= TP_MAX:
            break
        gain += TARGET_LUFS - i2
        if tp2 > TP_MAX:
            ceil -= tp2 - TP_MAX + 0.1
    return y, i2, tp2


# ---------- masking (mask_scan.py) ----------
def kweight(x):
    """ITU-R BS.1770 K-weighting (48 kHz coefficients)."""
    from scipy.signal import lfilter

    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585]
    b2, a2 = [1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621]
    return lfilter(b2, a2, lfilter(b1, a1, x, axis=0), axis=0)


def momentary(x, win=0.4, hop=0.1):
    import numpy as np

    y = kweight(x)
    p = (y**2).sum(1)
    cs = np.concatenate([[0], np.cumsum(p)])
    w, h = int(win * SR), int(hop * SR)
    starts = np.arange(0, len(p) - w, h)
    ms = (cs[starts + w] - cs[starts]) / w
    return starts / SR, -0.691 + 10 * np.log10(ms + 1e-12)


def masking(voice, sfx, music) -> dict:
    """Effects within 6 LU of the voice in under 1 % of speech; music judged against the body of speech (lesson 23)."""
    import numpy as np

    t, lv = momentary(voice)
    speech = lv >= -30
    out: dict = {"speechWindows": int(speech.sum())}
    _, lx = momentary(sfx[: len(voice)])
    n = min(len(lx), len(lv))
    d = lv[:n] - lx[:n]
    sp = speech[:n]
    close = sp & (d < 6.0)
    out["sfxClosePct"] = round(100 * close.sum() / max(1, sp.sum()), 2)
    idx = np.where(close)[0]
    out["sfxWorst"] = [{"t": round(float(t[i]), 2), "gap": round(float(d[i]), 1)} for i in sorted(idx[np.argsort(d[idx])][:12])]
    if music is not None:
        _, lm = momentary(music[: len(voice)])
        n = min(len(lm), len(lv))
        d = lv[:n] - lm[:n]
        sp = speech[:n]
        body = sp & (lv[:n] >= np.median(lv[speech]) - 5) if speech.any() else sp
        act = body & (lm[:n] > -70)
        out["musicUnder"] = [round(float(q), 1) for q in np.percentile(d[act], [5, 25, 50, 75, 95])] if act.any() else []
    return out


def run(job: dict, progress) -> dict:
    clock = Clock(need(job, "clock", dict))
    narration = need(job, "narration", str)
    if not Path(narration).is_file():
        raise ToolInputError(f"The narration isn't there: {narration}.")
    sfx_cues = job.get("sfxCues") or {"hits": []}
    music_cues = job.get("musicCues")
    out_dir = Path(need(job, "outDir", str))
    lib = Sfx(job.get("sounds") or {})
    n = int(round(clock.total * SR))
    report, warnings = [], []

    progress(5, "voice")
    voice, speech = voice_stem(narration, clock, n)
    progress(25, "effects")
    sfx = sfx_stem(sfx_cues, lib, clock, n, speech, report)
    progress(45, "music")
    music = music_stem(music_cues, job.get("music") or {}, clock, n, speech, report, voice) if music_cues else None
    stems = {"voice": out_dir / "stems/voice.flac", "sfx": out_dir / "stems/sfx.flac"}
    write(stems["voice"], voice, warnings)
    write(stems["sfx"], sfx, warnings)
    if music is not None:
        stems["music"] = out_dir / "stems/music.flac"
        write(stems["music"], music, warnings)

    progress(60, "master")
    out, lufs, tp = master(voice + sfx + (music if music is not None else 0))
    final = out_dir / "final_mix.wav"
    write(final, out, warnings)
    progress(85, "masking")
    scan = masking(voice, sfx, music)
    events = [
        {"t": round(float(t), 3), "kind": kind, "sound": name, "cue": at, "lvl": lvl, "peak": round(float(pk), 1)}
        for t, kind, name, at, lvl, pk in sorted(report, key=lambda r: r[0])
    ]
    result = {
        "wav": str(final),
        "stems": {k: str(v) for k, v in stems.items()},
        "lufs": round(lufs, 2),
        "tp": round(tp, 2),
        "duration": round(clock.total, 3),
        "report": events,
        "meta": lib.meta,
        "masking": scan,
        "warnings": warnings,
    }
    if job.get("mux"):
        src = Path(job["mux"])
        dst = out_dir / (src.stem + "-mix.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-i", str(final), "-map", "0:v", "-map", "1:a",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", str(dst)], check=True)  # fmt: skip
        result["mux"] = str(dst)
    progress(100, "mixed")
    return result
