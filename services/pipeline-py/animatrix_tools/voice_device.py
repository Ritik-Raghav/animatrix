"""Mutual exclusion for the native video-studio batch and preview server on this host."""
from contextlib import contextmanager
from pathlib import Path


@contextmanager
def exclusive_device():
    import fcntl

    folder = Path.home() / ".cache" / "animatrix"
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "voice.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


@contextmanager
def cached_qwen():
    """Resolve the same weights by path so the tokenizer never probes the Hub."""
    import os
    if os.environ.get("HF_HUB_OFFLINE") != "1":
        yield
        return
    from huggingface_hub import snapshot_download
    from qwen_tts import Qwen3TTSModel

    load = Qwen3TTSModel.from_pretrained
    descriptor = vars(Qwen3TTSModel)["from_pretrained"]

    def local(name, **kwargs):
        folder = name if Path(name).is_dir() else snapshot_download(name, local_files_only=True)
        return load(folder, **kwargs)

    Qwen3TTSModel.from_pretrained = staticmethod(local)
    try:
        yield
    finally:
        Qwen3TTSModel.from_pretrained = descriptor
