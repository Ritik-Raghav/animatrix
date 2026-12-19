"""Animatrix's local voice server: Qwen3-TTS CustomVoice over HTTP.

A port of TTS Studio's server (the same /api routes, so the app's adapter is unchanged), made
to share the computer: the weights load for each job and are freed after it, video-studio's
voice batch and this server take turns through one lock, and the server exits by itself after
VOICE_IDLE_EXIT seconds without work. The app starts it again when it needs a voice.

Run with the voice environment's Python:  python server.py
Settings: TTS_MODEL, TTS_HOST, TTS_PORT, VOICE_OUTPUT_DIR, VOICE_IDLE_EXIT, PIPELINE_DIR.
"""

from __future__ import annotations

import gc
import logging
import os
import queue
import random
import re
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import Optional

import numpy as np
import soundfile as sf
import torch
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent
PIPELINE_DIR = Path(os.environ.get("PIPELINE_DIR") or ROOT.parent / "pipeline-py")
sys.path.insert(0, str(PIPELINE_DIR))
from animatrix_tools.voice_device import cached_qwen, exclusive_device  # noqa: E402

MODEL_ID = os.environ.get("TTS_MODEL", "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice")
DEVICE = os.environ.get("TTS_DEVICE", "cuda:0" if torch.cuda.is_available() else "cpu")
DTYPE = os.environ.get("TTS_DTYPE", "bfloat16" if torch.cuda.is_available() else "float32")
HOST = os.environ.get("TTS_HOST", "127.0.0.1")
PORT = int(os.environ.get("TTS_PORT", "8765"))
OUT_DIR = Path(os.environ.get("VOICE_OUTPUT_DIR") or ROOT / "outputs")
# Seconds without work before the server exits; 0 keeps it running (a container).
IDLE_EXIT = float(os.environ.get("VOICE_IDLE_EXIT", "900"))
MAX_CHARS = 5000
CHUNK_CHARS = 350
OUT_DIR.mkdir(parents=True, exist_ok=True)

log = logging.getLogger("voice-server")
logging.basicConfig(level=logging.INFO, format="%(asctime)s  %(levelname)s  %(message)s")

# The CustomVoice speakers, as the Qwen3-TTS model card describes them.
VOICES = {
    "aiden": ("Aiden", "Male", "English", "American", "Sunny American male voice with a clear midrange."),
    "ryan": ("Ryan", "Male", "English", "Neutral", "Dynamic male voice with strong rhythmic drive."),
    "vivian": ("Vivian", "Female", "Chinese", "Mandarin", "Bright, slightly edgy young female voice."),
    "serena": ("Serena", "Female", "Chinese", "Mandarin", "Warm, gentle young female voice."),
    "uncle_fu": ("Uncle Fu", "Male", "Chinese", "Mandarin", "Seasoned male voice with a low, mellow timbre."),
    "dylan": ("Dylan", "Male", "Chinese", "Beijing dialect", "Youthful Beijing male voice with a clear, natural timbre."),
    "eric": ("Eric", "Male", "Chinese", "Sichuan dialect", "Lively Chengdu male voice with a slightly husky brightness."),
    "ono_anna": ("Ono Anna", "Female", "Japanese", "Standard", "Playful Japanese female voice with a light, nimble timbre."),
    "sohee": ("Sohee", "Female", "Korean", "Standard", "Warm Korean female voice with rich emotion."),
}  # fmt: skip


class Engine:
    """Loads the weights for each job and frees the graphics card afterwards."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.last_used = time.time()

    def synth_many(self, chunks: list[tuple[str, float]], speaker: str, language: str, instruct: str,
                   seed: int, p: dict, cancelled) -> tuple[list[np.ndarray], int]:  # fmt: skip
        from qwen_tts import Qwen3TTSModel

        with self.lock, exclusive_device():
            model = None
            try:
                with cached_qwen():
                    model = Qwen3TTSModel.from_pretrained(
                        MODEL_ID, device_map=DEVICE, dtype=getattr(torch, DTYPE), attn_implementation="sdpa"
                    )
                pieces, sr = [], 24000
                for i, (chunk, pause) in enumerate(chunks):
                    if cancelled():
                        return [], sr
                    with torch.inference_mode():
                        random.seed(seed)
                        np.random.seed(seed % (2**32))
                        torch.manual_seed(seed)
                        wavs, sr = model.generate_custom_voice(
                            text=chunk, speaker=speaker, language=language, instruct=instruct or None,
                            do_sample=True, temperature=p["temperature"], top_p=p["top_p"], top_k=p["top_k"],
                            repetition_penalty=p["repetition_penalty"], max_new_tokens=2048,
                        )  # fmt: skip
                    pieces.append(np.asarray(wavs[0], dtype=np.float32).squeeze())
                    if i < len(chunks) - 1:
                        pieces.append(np.zeros(int(sr * pause), dtype=np.float32))
                return pieces, sr
            finally:
                del model
                gc.collect()
                if torch.cuda.is_available():
                    torch.cuda.empty_cache()
                self.last_used = time.time()


engine = Engine()

_SENT_SPLIT = re.compile(r"(?<=[.!?…])\s+|(?<=[。！？；])")


def split_text(text: str, max_chars: int = CHUNK_CHARS) -> list[tuple[str, float]]:
    """Split long text into (chunk, pause after) at sentence and paragraph boundaries."""
    chunks: list[list] = []
    for para in (p.strip() for p in re.split(r"\n\s*\n", text)):
        if not para:
            continue
        para = re.sub(r"\s+", " ", para)
        cur = ""
        for sent in _SENT_SPLIT.split(para):
            sent = sent.strip()
            if not sent:
                continue
            if len(cur) + len(sent) + 1 <= max_chars:
                cur = f"{cur} {sent}".strip()
                continue
            if cur:
                chunks.append([cur, 0.25])
            while len(sent) > max_chars:
                cut = max(sent.rfind(",", 0, max_chars), sent.rfind("，", 0, max_chars), sent.rfind(" ", 0, max_chars))
                cut = cut if cut > max_chars // 3 else max_chars
                chunks.append([sent[: cut + 1].strip(), 0.12])
                sent = sent[cut + 1 :].strip()
            cur = sent
        if cur:
            chunks.append([cur, 0.25])
        if chunks:
            chunks[-1][1] = 0.55
    return [(c, p) for c, p in chunks]


class GenerateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_CHARS)
    speaker: str = "aiden"
    language: str = "auto"
    instruct: str = Field(default="", max_length=500)
    temperature: float = Field(default=0.9, ge=0.05, le=2.0)
    top_p: float = Field(default=1.0, ge=0.05, le=1.0)
    top_k: int = Field(default=50, ge=1, le=200)
    repetition_penalty: float = Field(default=1.05, ge=1.0, le=2.0)
    seed: Optional[int] = Field(default=None, ge=0, le=2**31 - 1)


jobs: dict[str, dict] = {}
job_queue: "queue.Queue[str]" = queue.Queue()


def public_job(j: dict) -> dict:
    return {k: v for k, v in j.items() if k not in ("req", "cancel")}


def run_job(job: dict) -> None:
    req: GenerateRequest = job["req"]
    chunks = split_text(req.text)
    if not chunks:
        raise ValueError("Text is empty after cleanup.")
    job.update(status="running", total=len(chunks), progress=0, started=time.time())
    seed = req.seed if req.seed is not None else random.randint(0, 2**31 - 1)
    params = req.model_dump(include={"temperature", "top_p", "top_k", "repetition_penalty"})
    language = "auto" if req.language.lower() == "auto" else req.language.lower()
    pieces, sr = engine.synth_many(chunks, req.speaker, language, req.instruct.strip(), seed, params,
                                   job["cancel"].is_set)  # fmt: skip
    if job["cancel"].is_set():
        job["status"] = "cancelled"
        return
    audio = np.concatenate(pieces)
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    if peak > 0.99:
        audio = audio * (0.98 / peak)
    gen_id = uuid.uuid4().hex[:12]
    sf.write(OUT_DIR / f"{gen_id}.wav", audio, sr, subtype="PCM_16")
    job.update(status="done", progress=len(chunks),
               result={"id": gen_id, "duration": round(len(audio) / sr, 2), "settings": {**params, "seed": seed}})  # fmt: skip


def worker() -> None:
    while True:
        job_id = job_queue.get()
        job = jobs.get(job_id)
        if not job or job["cancel"].is_set():
            if job:
                job["status"] = "cancelled"
            continue
        try:
            run_job(job)
        except Exception as e:  # noqa: BLE001
            log.exception("Generation failed")
            job.update(status="error", error=f"{type(e).__name__}: {e}")


def idle_watch() -> None:
    """Exit after a quiet spell, so an idle server holds no memory; the app restarts it."""
    while True:
        time.sleep(15)
        busy = any(j["status"] in ("queued", "running") for j in jobs.values()) or engine.lock.locked()
        if IDLE_EXIT > 0 and not busy and time.time() - engine.last_used > IDLE_EXIT:
            log.info("Idle for %.0f s; exiting.", IDLE_EXIT)
            os._exit(0)
        # Generated files are fetched straight away: drop ones older than a day.
        for f in OUT_DIR.glob("*.wav"):
            if time.time() - f.stat().st_mtime > 86400:
                f.unlink(missing_ok=True)


def gpu_info() -> Optional[dict]:
    """The card the voice runs on, so the app can tell from a container."""
    if not torch.cuda.is_available():
        return None
    props = torch.cuda.get_device_properties(0)
    return {"name": props.name, "vram_mb": round(props.total_memory / 2**20)}


def weights_ready() -> Optional[str]:
    """None when the weights are on disk, otherwise why not."""
    if Path(MODEL_ID).is_dir():
        return None
    try:
        from huggingface_hub import snapshot_download

        snapshot_download(MODEL_ID, local_files_only=True)
        return None
    except Exception:  # noqa: BLE001
        return f"{MODEL_ID} isn't downloaded. Install the local voice in AI providers → Voice."


app = FastAPI(title="Animatrix voice server")


@app.on_event("startup")
def _startup() -> None:
    threading.Thread(target=worker, daemon=True).start()
    threading.Thread(target=idle_watch, daemon=True).start()


@app.get("/api/status")
def status():
    missing = weights_ready()
    return {
        "state": "error" if missing else "ready",
        "error": missing,
        "model": MODEL_ID.split("/")[-1],
        "device": DEVICE,
        "dtype": DTYPE,
        "queue": sum(1 for j in jobs.values() if j["status"] in ("queued", "running")),
        "max_chars": MAX_CHARS,
        "server": "animatrix",
        "gpu": gpu_info(),
    }


@app.get("/api/voices")
def voices():
    return {
        "voices": [
            {"id": sid, "name": n, "gender": g, "language": lang, "accent": a, "description": d}
            for sid, (n, g, lang, a, d) in VOICES.items()
        ],
        "languages": ["auto", "chinese", "english", "japanese", "korean", "german", "french", "russian",
                      "portuguese", "spanish", "italian"],  # fmt: skip
    }


@app.post("/api/generate")
def generate(req: GenerateRequest):
    missing = weights_ready()
    if missing:
        raise HTTPException(503, missing)
    req.speaker = req.speaker.lower()
    if req.speaker not in VOICES:
        raise HTTPException(400, f"Unknown voice '{req.speaker}'.")
    if not req.text.strip():
        raise HTTPException(400, "Text is empty.")
    engine.last_used = time.time()
    job_id = uuid.uuid4().hex[:12]
    jobs[job_id] = {"id": job_id, "status": "queued", "progress": 0, "total": len(split_text(req.text)),
                    "result": None, "error": None, "req": req, "cancel": threading.Event(), "created": time.time()}  # fmt: skip
    job_queue.put(job_id)
    for k in [k for k, j in jobs.items() if j["status"] not in ("queued", "running") and time.time() - j["created"] > 3600]:  # fmt: skip
        jobs.pop(k, None)
    return public_job(jobs[job_id])


@app.get("/api/jobs/{job_id}")
def job_status(job_id: str):
    if job_id not in jobs:
        raise HTTPException(404, "Job not found.")
    return public_job(jobs[job_id])


@app.post("/api/jobs/{job_id}/cancel")
def job_cancel(job_id: str):
    if job_id not in jobs:
        raise HTTPException(404, "Job not found.")
    jobs[job_id]["cancel"].set()
    if jobs[job_id]["status"] == "queued":
        jobs[job_id]["status"] = "cancelled"
    return public_job(jobs[job_id])


_SAFE_ID = re.compile(r"^[a-z0-9]{1,40}$")


@app.get("/api/audio/{gen_id}")
def audio(gen_id: str, format: str = "wav"):
    if not _SAFE_ID.match(gen_id) or format != "wav":
        raise HTTPException(400, "Bad request.")
    path = OUT_DIR / f"{gen_id}.wav"
    if not path.exists():
        raise HTTPException(404, "Audio not found.")
    engine.last_used = time.time()
    return FileResponse(path, media_type="audio/wav")


if __name__ == "__main__":
    import uvicorn

    log.info("Voice server → http://%s:%d (%s)", HOST, PORT, MODEL_ID)
    uvicorn.run(app, host=HOST, port=PORT, log_level="warning")
