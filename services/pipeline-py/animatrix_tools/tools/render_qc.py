"""Delivered-file checks from video-studio/tools/check_final.py, including portrait and short files."""
from pathlib import Path
import json
import os
import re
import subprocess

import numpy as np

SR = 48000


def command(*args):
    return subprocess.run(args, capture_output=True, check=True).stdout


def lag(a, b):
    size = len(a) + len(b)
    cross = np.fft.irfft(np.fft.rfft(a, size) * np.conj(np.fft.rfft(b, size)), size)
    window = min(2400, len(a) // 2)
    return int(np.argmax(np.r_[cross[-window:], cross[:window + 1]])) - window


def compare_audio(master, mix, duration):
    import soundfile as sf
    offsets = []
    with sf.SoundFile(mix) as ref:
        if ref.samplerate != SR or abs(len(ref) / SR - duration) > 0.05:
            raise ValueError("Mix duration or sample rate mismatch")
        for start in np.linspace(0, max(0, duration - 1.1), 12):
            i = round(start * SR)
            ref.seek(i)
            a = ref.read(SR, dtype="float32", always_2d=True).mean(1)
            if len(a) < 1000 or np.std(a) < 0.0001:
                continue
            raw = command("ffmpeg", "-v", "error", "-ss", str(i / SR), "-i", master,
                          "-map", "0:a", "-ac", "1", "-ar", str(SR), "-t", "1", "-f", "f32le", "-")
            b = np.frombuffer(raw, dtype="<f4")[:len(a)]
            if len(b) != len(a) or np.std(b) < 0.0001 or np.corrcoef(a, b)[0, 1] < 0.9:
                return [*offsets, None]
            offsets.append(lag(a, b))
    return offsets


def join_checks(job, master):
    fps, frames = job["fps"], job["frames"]
    size = "960:540" if job["width"] > job["height"] else "540:960"

    def pixels(path, *seek):
        raw = command("ffmpeg", "-v", "error", *seek, "-i", path, "-frames:v", "1",
                      "-vf", "scale=" + size, "-pix_fmt", "rgb24", "-f", "rawvideo", "-")
        if len(raw) != 960 * 540 * 3:
            raise ValueError("Could not decode comparison frame")
        return np.frombuffer(raw, dtype=np.uint8).astype(np.float32)

    for j in job["joins"]:
        refs = {c: pixels(master.parent / "stills" / f"f{c * 60 // fps:06d}.png")
                for c in range(max(0, j - 2), min(frames, j + 2))}
        for k in (j - 1, j):
            actual = pixels(master, "-ss", str(max(0, k - .25) / fps))
            scores = {c: 10 * np.log10(255 ** 2 / max(1e-6, np.mean((actual - ref) ** 2)))
                      for c, ref in refs.items()}
            if scores[k] < 20 or max(scores.values()) - scores[k] > .5:
                return k
    return None


def transcribe(master, lines):
    os.environ["HF_HUB_OFFLINE"] = "1"
    import torch
    from .voice_qc import _transcriber
    from ..textnorm import normalise, edit_distance
    asr = _transcriber("cuda:0" if torch.cuda.is_available() else "cpu")
    raw = command("ffmpeg", "-v", "error", "-i", master, "-map", "0:a", "-ac", "1",
                  "-ar", "16000", "-f", "f32le", "-")
    audio = np.frombuffer(raw, dtype="<f4")
    errors = []
    for line in lines:
        clip = audio[round(line["start"] * 16000):round(line["end"] * 16000)].copy()
        heard = asr({"raw": clip, "sampling_rate": 16000}, return_timestamps=True,
                    generate_kwargs={"language": "english", "task": "transcribe"})["text"]
        count, _ = edit_distance(normalise(line["text"]), normalise(heard))
        if count:
            errors.append((line["start"], line["text"][:800], heard.strip()[:800]))
    return errors


def run(job, progress):
    master = Path(job["master"])
    fps, frames = job["fps"], job["frames"]
    seconds = frames / fps
    rows = []

    def add(name, ok, detail, frame=None, warning=False):
        rows.append(dict(name=name, status="pass" if ok else ("warn" if warning else "fail"),
                         detail=str(detail)[:2000], frame=frame))

    info = json.loads(command("ffprobe", "-v", "error", "-count_packets", "-show_streams",
                              "-of", "json", master))["streams"]
    v = next(s for s in info if s["codec_type"] == "video")
    a = next(s for s in info if s["codec_type"] == "audio")
    add("Picture and duration", int(v["nb_read_packets"]) == frames
        and (v["width"], v["height"], v["r_frame_rate"]) == (job["width"], job["height"], f"{fps}/1")
        and v["codec_name"] == "h264" and a["codec_name"] == "aac" and int(a["sample_rate"]) == SR
        and abs(float(v["duration"]) - seconds) < 1 / fps and abs(float(a["duration"]) - seconds) < .05,
        f'{v["width"]} × {v["height"]} · {v["nb_read_packets"]} frames · {float(v["duration"]):.3f} s picture · {float(a["duration"]):.3f} s audio')
    scan = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-xerror", "-i", master,
                           "-vf", "scale=480:-2,blackdetect=d=0.5:pix_th=0.06,freezedetect=n=0.0005:d=2",
                           "-af", "ebur128=peak=true:framelog=verbose", "-f", "null", "-"],
                          capture_output=True, text=True)
    add("Full decode", scan.returncode == 0, "Both streams decoded." if not scan.returncode else "Decoder reported an error.")
    summary = scan.stderr.split("Summary:")[-1]
    for name, pattern, unit, target in [
        ("Integrated loudness", r"I:\s+(-?[\d.]+) LUFS", "LUFS", lambda n: abs(n + 14) <= .5),
        ("True peak", r"Peak:\s+(-?[\d.]+) dBFS", "dBTP", lambda n: n <= -1),
    ]:
        m = re.search(pattern, summary)
        add(name, bool(m and target(float(m[1]))), f"{m[1]} {unit}" if m else "No finite measurement.")
    for name, pattern in [("Black frames", r"black_start:(\d+\.?\d*)"), ("Frozen frames", r"freeze_start:\s*(\d+\.?\d*)")]:
        starts = re.findall(pattern, scan.stderr)
        add(name, not starts and not scan.returncode,
            "Review at " + ", ".join(starts[:12]) + " s" if starts else ("Scan incomplete." if scan.returncode else "None detected."),
            round(float(starts[0]) * fps) if starts else None, warning=True)
    try:
        offsets = compare_audio(master, job["mix"], seconds)
        add("Approved mix sync", bool(offsets) and all(x == 0 for x in offsets),
            f"{len(offsets)} windows · offsets in samples {offsets}" if offsets else "No audible windows.")
    except (ValueError, RuntimeError, subprocess.SubprocessError):
        add("Approved mix sync", False, "Could not match the delivered audio to the approved mix.")
    bad = join_checks(job, master)
    add("Chunk joins", bad is None, f'{len(job["joins"])} joins compared with independent stills.' if bad is None else f"Picture mismatch at frame {bad}.", bad)
    labels = job["labels"]
    try:
        words = {}
        for label in labels:
            for word in re.findall(r"[A-Za-z]{2,}", label["text"]):
                words.setdefault(word, label["frame"])
        unknown = subprocess.run(["hunspell", "-d", "en_GB", "-l"], input="\n".join(words),
                                 text=True, capture_output=True, check=True).stdout.splitlines()
        add("On-screen spelling", not unknown, ", ".join(unknown[:25]) or f"{len(words)} distinct words checked.",
            words.get(unknown[0]) if unknown else None, warning=True)
    except (OSError, subprocess.SubprocessError):
        add("On-screen spelling", False, "British English dictionary unavailable.", warning=True)
    if job["lines"]:
        try:
            errors = transcribe(master, job["lines"])
            detail = "Whisper matched the script."
            if errors:
                count = "1 line differs" if len(errors) == 1 else f"{len(errors)} lines differ"
                detail = f"{count}. Script “{errors[0][1]}”. Whisper heard “{errors[0][2]}”."
            add("Narration", not errors, detail,
                round(errors[0][0] * fps) if errors else None, warning=True)
        except Exception as exc:
            add("Narration", False, f"Transcription unavailable ({type(exc).__name__}). Listen against the script.", warning=True)
    return {"checks": rows}

