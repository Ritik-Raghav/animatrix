"""Run the creator's installed voice2.py auto on a private copy of the locked script.

The original tool owns generation, scoring, retries, selection and mastering. Adapt
its files to Animatrix's stable IDs, reusing the alignments it already computes.
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
from uuid import uuid4

from ..voice_device import cached_qwen, exclusive_device

SHORT = ("Energetic, punchy American male narrator of a viral science short. Fast, confident pace "
         "with excitement and wonder, crisp delivery, very short pauses. Full voice, never whispered.")
LONG = ("Natural, warm American male science documentary narrator. Understated and conversational, "
        "like talking to a friend: emotion is a light touch, never theatrical. A steady, full speaking "
        "voice from the first word to the last of every sentence; never hushed, whispered, or dropping "
        "into a low, confiding voice. Unhurried, relaxed pace with natural breathing pauses between "
        "sentences; no drawn-out words and no dramatic pauses in the middle of a sentence.")


def prepare(job, root):
    short = job["format"] == "short"
    plan = {"voice": job["speaker"], "target_wps": 3.0 if short else 2.6,
            "base_style": job["style"] or (SHORT if short else LONG),
            "hard_words": job["hardWords"], "respell": job["respell"], "paragraphs": []}
    ids, script = {}, []
    for group in job["groups"]:
        labels, texts = [], []
        for line in group["lines"]:
            tag = f"s{len(ids)+1:02d}"
            ids[tag] = line["id"]
            text = " ".join(line["text"].split())
            script.extend(["## " + " ".join(line["section"].split()), f"**{tag}** {text}"])
            labels.append(tag)
            texts.append(text)
        direction = "Clear and conversational, with a light touch of curiosity."
        if group["number"] == 1:
            direction = "Open with a confident, full speaking voice and a light touch of curiosity."
        elif short:
            direction = "Keep the energy up, with crisp, natural emphasis."
        plan["paragraphs"].append({"id": f"p{group['number']:02d}", "lines": labels,
                                   "text": " ".join(texts), "direction": direction})
    (root / "voice_plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=2))
    (root / "script.md").write_text("\n".join(script))
    return ids, plan


def fingerprint(w):
    return hashlib.sha256(w.tobytes()).digest()


def observe(module, progress, total, previous):
    # Attach to the existing MMS call. Re-running alignment on every take roughly
    # doubles that part of QC. No tensors or model instances are retained.
    timings, issues = {}, {}
    checked = 0

    class Review(module.DrawlCheck):
        def __init__(self):
            super().__init__()
            align = self.aligner

            def record(emission, tokens):
                found = align(emission, tokens)
                self.bounds = [(s[0].start, s[-1].end) for s in found]
                self.frames = len(emission)
                return found

            self.aligner = record

        def __call__(self, w, sr, text, *args, **kwargs):
            result = super().__call__(w, sr, text, *args, **kwargs)
            words = [p for token in text.split() for p in module.word_parts(token)]
            scale = len(w) / sr / self.frames
            key = fingerprint(w)
            timings[key] = [{"w": word, "s": a * scale, "e": b * scale}
                            for word, (a, b) in zip(words, self.bounds)]
            issues[key] = result["issues"]
            return result

    class Studio(module.St):
        generating = False

        def files(self, pid):
            files = super().files(pid)
            # cmd_gen only asks for the count. Continue the same seed sequence
            # without rescoring or changing takes belonging to an older version.
            return [None] * previous + files if self.generating else files

        def save(self):
            nonlocal checked
            super().save()
            count = sum(len(p["takes"]) for p in self.qc.values())
            if count > checked:
                checked = count
                progress(min(80, 55 + 24 * checked / total), "transcribing", str(checked))
            else:
                measured = sum("effort" in t for p in self.qc.values() for t in p["takes"].values())
                progress(min(89, 80 + 9 * measured / total), "checking", str(measured))

    module.DrawlCheck, module.St = Review, Studio
    original = module.cmd_gen

    def generate(st, plan, only=None, takes=5):
        # voice2 has no per-take callback. Count completed files as they are saved.
        write = module.sf.write
        done = 0

        def saved(*args, **kwargs):
            nonlocal done
            write(*args, **kwargs)
            done += 1
            progress(90 if checked else 55 * done / total, "retrying" if checked else "generating", str(done))

        st.generating = True
        module.sf.write = saved
        try:
            with cached_qwen():
                original(st, plan, only, takes)
        finally:
            module.sf.write = write
            st.generating = False
        if plan["voice"].lower() != "aiden" and not plan.get("voice_ref"):
            # voice2's built-in register is Aiden's. Estimate other voices once.
            from statistics import median
            measures = [module.effort(*module.sf.read(f, dtype="float32"))
                        for p in plan["paragraphs"] for f in st.files(p["id"])]
            plan["voice_ref"] = {k: median(m[k] for m in measures) for k in module.VOICE_REF}
            module.VOICE_REF.update(plan["voice_ref"])
            (st.vdir / "voice_plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=2))

    module.cmd_gen = generate
    return timings, issues


def run(job, progress):
    import torch
    from ..audio import health, peaks

    path = Path(os.environ["ANIMATRIX_VOICE2"])
    spec = importlib.util.spec_from_file_location("video_studio_voice", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    out = Path(job["outDir"])
    root = out / "studio"
    root.mkdir(parents=True)
    ids, plan = prepare(job, root)
    if ref := job.get("ref"):
        module.VOICE_REF.update(f0_hz=ref["f0Hz"], level_db=ref["levelDb"], tilt_db=ref["tiltDb"])
        plan["voice_ref"] = module.VOICE_REF
        (root / "voice_plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=2))
    timings, issues = observe(module, progress, len(plan["paragraphs"]) * job["takeCount"], job.get("previousTakes", 0))
    with exclusive_device():
        if not torch.cuda.is_available() or torch.cuda.mem_get_info()[0] < 3600 * 1024**2:
            raise RuntimeError("GPU busy. Free the GPU or use the on-demand preview server.")
        args = sys.argv
        try:
            sys.argv = [str(path), "auto", str(root), "--takes", str(job["takeCount"])]
            if job["redo"]:
                sys.argv.extend(["--only", plan["paragraphs"][0]["id"]])
            module.main()
        finally:
            sys.argv = args

    progress(98, "indexing")
    st = module.St(root)
    takes = out.parent / "takes"
    takes.mkdir(exist_ok=True)
    tracks = []
    for p in plan["paragraphs"]:
        pid = p["id"]
        chosen = st.chosen(pid)
        track = {"lineIds": [ids[label] for label in p["lines"]], "takes": []}
        for file in st.files(pid):
            q = st.qc[pid]["takes"][file.name]
            uid = str(uuid4())
            os.link(file, takes / (uid + ".wav"))
            if file.name == chosen:
                track["selected"] = uid
            w, sr = module.sf.read(file, dtype="float32")
            drawl, effort = q["drawl"], q["effort"]
            track["takes"].append({
                "id": uid, "seed": 7000 + int(pid[1:]) * 101 + int(file.stem.split("_t")[1]) * 7919,
                "words": timings[fingerprint(w)], "peaks": peaks(w), "health": health(w, sr),
                **{k: q[k] for k in ("pass", "wer", "transcript", "mismatch", "duration", "score")},
                "wordsPerSec": q["words_per_sec"], "pitchSemitonesSd": q["pitch_semitones_sd"],
                "longestPause": q["longest_pause"],
                "lineIssues": [re.sub(r"^s[0-9]+: ", "", msg) for msg in q.get("line_issues", [])],
                "drawl": {"maxStretchMid": drawl["max_stretch_mid"], "maxStretchEnd": drawl["max_stretch_end"],
                          "issues": drawl["issues"]},
                "effort": {"f0Hz": effort["f0_hz"], "tailF0Hz": effort["tail_f0_hz"],
                           "levelDb": effort["level_db"], "tiltDb": effort["tilt_db"], "issues": effort["issues"]},
            })
        tracks.append(track)
    ref = module.VOICE_REF
    result = {"tracks": tracks, "ref": {"f0Hz": ref["f0_hz"], "levelDb": ref["level_db"], "tiltDb": ref["tilt_db"]}}
    if not job["redo"]:
        lines = []
        (out / "lines").mkdir()
        for line in json.loads((st.adir / "lines.json").read_text()):
            file = st.adir / line["file"]
            uid = ids[line["id"]]
            os.link(file, out / "lines" / (uid + ".wav"))
            w, sr = module.sf.read(file, dtype="float32")
            key = fingerprint(w)
            lines.append({"id": uid, "start": line["start"], "duration": line["duration"],
                          "words": timings[key], "warnings": issues[key] + module.effort(w, sr, ref)["issues"]})
        for suffix in ("mp3", "wav"):
            os.link(st.adir / ("narration_review." + suffix), out / ("narration." + suffix))
        master, sr = module.sf.read(out / "narration.wav", dtype="float32")
        result["master"] = {"lines": lines, "peaks": peaks(master), "duration": len(master) / sr}
    progress(100, "ready")
    return result
