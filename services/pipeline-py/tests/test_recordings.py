"""F13-T05: importing full readings and isolated microphone takes."""
import importlib.util
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import Mock, patch
import wave

from animatrix_tools.contract import ToolInputError
from animatrix_tools.recordings import boundaries, prepare


class Recordings(unittest.TestCase):
    def test_repeated_lines_use_different_spans(self):
        aligner = Mock()
        aligner.reading_spans.return_value = [(0, 1), (1, 2), (3, 4), (4, 5)]
        self.assertEqual(boundaries(["The Sun.", "The Sun."], range(50), 10, aligner), [0, 25, 50])
        self.assertEqual(aligner.reading_spans.call_args.args[2], ["the", "sun", "the", "sun"])

    def test_missing_spoken_words(self):
        with self.assertRaises(ToolInputError):
            boundaries(["The Sun.", "..."], [], 10, Mock())

    @unittest.skipUnless(shutil.which("ffmpeg") and all(
        importlib.util.find_spec(p) for p in ("soundfile", "librosa")
    ), "needs the speech environment")
    def test_twelve_minute_wave_keeps_each_line_and_all_samples(self):
        # Simulate forced alignment, keeping real file decoding, cleaning and splitting.
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "source.wav"
            with wave.open(str(path), "wb") as f:
                f.setparams((1, 2, 16000, 0, "NONE", ""))
                for _ in range(720):
                    f.writeframes(bytes(32000))
            takes = [{"text": f"Line {i}.", "path": str(Path(tmp) / f"{i}.wav"), "id": str(i)}
                     for i in range(120)]
            with patch("animatrix_tools.audio.Aligner") as aligner:
                aligner.return_value.reading_spans.return_value = [(6*i, 6*i+6) for i in range(120)]
                prepare([str(path)], takes, "cpu", lambda *a: None)
            for take in takes:
                with wave.open(take["path"]) as f:
                    self.assertEqual(f.getnframes(), 6 * 48000)
