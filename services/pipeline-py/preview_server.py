"""Run the existing TTS Studio HTTP app without reserving the GPU between previews.

Use the TTS Studio interpreter. The voice2 batch and previews share an exclusive local
lock, including requests made directly in TTS Studio outside Animatrix's Redis lock.
"""
import gc
import importlib.util
import os
from pathlib import Path
import threading
import sys

from animatrix_tools.voice_device import cached_qwen, exclusive_device


def main():
    import uvicorn

    root = Path(os.environ.get("TTS_STUDIO_DIR", Path.home() / "AI/tts-studio"))
    spec = importlib.util.spec_from_file_location("tts_studio", root / "server.py")
    studio = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = studio
    spec.loader.exec_module(studio)

    class PreviewEngine(studio.Engine):
        def __init__(self):
            super().__init__()
            self.session = threading.Lock()

        def load(self):
            # Startup still exposes the installed speaker list. Load weights on demand.
            self.state = "ready"

        def synth(self, *args, **kwargs):
            with self.session, exclusive_device():
                try:
                    with cached_qwen():
                        super().load()
                    if self.model is None:
                        raise RuntimeError(self.error or "Qwen did not load.")
                    return super().synth(*args, **kwargs)
                finally:
                    self.model = None
                    gc.collect()
                    studio.torch.cuda.empty_cache()

    studio.engine = PreviewEngine()
    uvicorn.run(studio.app, host=studio.HOST, port=studio.PORT, log_level="warning")


if __name__ == "__main__":
    main()
