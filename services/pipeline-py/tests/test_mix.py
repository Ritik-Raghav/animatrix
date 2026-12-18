"""The mix, as video-studio's mix.py made it (F17)."""
import importlib.util
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from animatrix_tools.contract import ToolInputError
from animatrix_tools.tools.mix import Clock, parse_ebur128

HAS_AUDIO = importlib.util.find_spec("numpy") and importlib.util.find_spec("scipy") and shutil.which("ffmpeg")

CLOCK = {
    "fps": 60,
    "lines": [
        {"id": "s01", "start": 0.8, "duration": 2.0, "sourceStart": 0.0, "words": [{"w": "Light", "s": 0.1, "e": 0.5}, {"w": "doubles", "s": 0.6, "e": 1.2}]},  # fmt: skip
        {"id": "s02", "start": 4.15, "duration": 2.0, "sourceStart": 2.35, "words": [{"w": "doubles", "s": 0.3, "e": 0.9}]},  # fmt: skip
    ],
    "title": {"startF": 168, "endF": 240},
    "cues": [{"name": "Fold", "frame": 300}],
    "totalFrames": 1560,
}


class Cues(unittest.TestCase):
    def test_cues_land_on_whole_frames_like_remotion(self):
        c = Clock(CLOCK)
        self.assertAlmostEqual(c.t("s01"), 48 / 60)
        self.assertAlmostEqual(c.t("s01:end"), 168 / 60)
        # a word leads by 0.05 s, as the animation's W() does
        self.assertAlmostEqual(c.t("s01:doubles"), round((0.8 + 0.6 - 0.05) * 60) / 60)
        self.assertAlmostEqual(c.t("s02:doubles"), round((4.15 + 0.3 - 0.05) * 60) / 60)
        self.assertAlmostEqual(c.t("sting"), 168 / 60)
        self.assertAlmostEqual(c.t("cue:Fold"), 297 / 60)
        self.assertAlmostEqual(c.t("t:12.5"), 12.5)
        self.assertAlmostEqual(c.t("end"), 26.0)
        with self.assertRaises(ToolInputError):
            c.t("s01:missing")
        with self.assertRaises(ToolInputError):
            Clock({**CLOCK, "title": None}).t("sting")

    def test_f17_t04_nan_and_inf_blocks_are_silence(self):
        out = "M: -inf S: -inf\nM: -23.1 S: -22.0\n  I:         nan LUFS\n  Peak:      -inf dBFS"
        self.assertEqual(parse_ebur128(out), (-200.0, -200.0, -23.1))


@unittest.skipUnless(HAS_AUDIO, "needs numpy, scipy and ffmpeg")
class Mix(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def tone(self, name, seconds, freq=220, volume=0.3):
        path = self.dir / name
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"sine=frequency={freq}:duration={seconds}", "-af", f"volume={volume}", "-ar", "48000", "-ac", "2", str(path)], check=True)  # fmt: skip
        return str(path)

    def test_f17_t05_short_clicks_are_padded_and_absurd_gain_aborts(self):
        from animatrix_tools.tools.mix import decode, gain_for, measure

        meta = measure(decode(self.tone("click.wav", 0.06, 3000, 0.5)), {})
        self.assertGreater(meta["m_max"], -60)
        with self.assertRaises(ToolInputError):
            gain_for("click", -10, -200.0)

    def test_f17_t03_t07_masters_to_target_and_never_loops_music(self):
        from animatrix_tools.tools.mix import run

        narration = self.tone("voice.wav", 6.4, 180, 0.4)
        music = self.tone("short-track.wav", 3.0, 440, 0.2)
        hit = self.tone("tick.wav", 0.3, 2500, 0.5)
        out = run(
            {
                "clock": CLOCK,
                "narration": narration,
                "sfxCues": {"hits": [{"sfx": "tick", "at": "s01:doubles", "lvl": -24}]},
                "musicCues": {"regions": [{"file": "short-track", "from": "s01", "to": "end", "lvl": -18, "fade_in": 0.2, "fade_out": 0.2}]},  # fmt: skip
                "sounds": {"tick": {"path": hit}},
                "music": {"short-track": music},
                "outDir": str(self.dir / "out"),
            },
            lambda *a: None,
        )
        self.assertLessEqual(abs(out["lufs"] + 14), 0.5)
        self.assertLessEqual(out["tp"], -1.0)
        region = next(e for e in out["report"] if e["kind"] == "music")
        # 3 s of track for a 25 s region: it ends with the track instead of looping
        self.assertIn("(3.0s)", region["cue"])
        self.assertIn("tick", out["meta"])
        self.assertTrue(Path(out["wav"]).is_file())
        self.assertIn("sfxClosePct", out["masking"])


if __name__ == "__main__":
    unittest.main()
