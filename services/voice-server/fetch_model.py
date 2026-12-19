"""Download one Hugging Face model into the shared cache, printing progress as JSON lines.

    python fetch_model.py Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice

Each line is {"done": bytes, "total": bytes}; the last is {"path": folder}. A rerun resumes
an interrupted download, and files already in the cache aren't fetched again.
"""
import json
import os
import sys
import threading

os.environ["HF_HUB_OFFLINE"] = "0"
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

from huggingface_hub import HfApi, snapshot_download  # noqa: E402
from tqdm.auto import tqdm  # noqa: E402

repo = sys.argv[1]
total = sum(f.size or 0 for f in HfApi().model_info(repo, files_metadata=True).siblings or [])
lock = threading.Lock()
state = {"done": 0}


class Bytes(tqdm):
    """snapshot_download's per-file bars, summed into one byte count for the app."""

    def __init__(self, *args, **kwargs):
        kwargs["disable"] = True
        super().__init__(*args, **kwargs)

    def update(self, n=1):
        if self.unit == "B" and n:
            with lock:
                state["done"] += n
                print(json.dumps({"done": state["done"], "total": total}), flush=True)
        return super().update(n)


path = snapshot_download(repo, tqdm_class=Bytes)
print(json.dumps({"done": total, "total": total, "path": path}), flush=True)
