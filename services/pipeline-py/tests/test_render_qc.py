"""F19-T01: exercise real encoded streams without downloading a speech model."""
import importlib.util
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

@unittest.skipUnless(importlib.util.find_spec("numpy"), "Requires pipeline NumPy")
class RenderChecks(unittest.TestCase):
    def test_audio_lag(self):
        import numpy as np
        from animatrix_tools.tools.render_qc import lag

        audio = np.random.default_rng(8).normal(size=48000)
        self.assertEqual(lag(audio, audio), 0)
        self.assertEqual(abs(lag(audio, np.roll(audio, 300))), 300)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe")
                         and importlib.util.find_spec("soundfile"), "Requires FFmpeg and soundfile")
    def test_bad_black_file(self):
        from animatrix_tools.tools.render_qc import run

        with tempfile.TemporaryDirectory() as d:
            master = Path(d) / "master.mp4"
            mix = Path(d) / "mix.wav"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                            "sine=frequency=350:duration=3:sample_rate=48000", mix], check=True)
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                            "color=black:s=320x180:r=30:d=3", "-i", mix,
                            "-c:v", "libx264", "-c:a", "aac", master], check=True)
            result = run(dict(master=str(master), mix=str(mix), width=320, height=180, frames=90,
                              fps=30, joins=[], labels=[], lines=[]), None)
            by_name = {c["name"]: c for c in result["checks"]}
            self.assertEqual(by_name["Picture and duration"]["status"], "pass")
            self.assertEqual(by_name["Black frames"]["status"], "warn")
            self.assertEqual(by_name["Frozen frames"]["status"], "warn")
            self.assertEqual(by_name["Integrated loudness"]["status"], "fail")
            self.assertEqual(by_name["Full decode"]["status"], "pass")

