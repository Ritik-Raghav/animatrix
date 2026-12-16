"""Tool outputs agree with the JSON Schema the Node side generates from Zod."""
import json
import unittest
from pathlib import Path

from tests.schema import errors, load
from tests.test_contract import run

FIXTURES = Path(__file__).parent / "fixtures"


def take(id, **extra):
    return {"id": id, "wer": 0.0, "mismatch": [], "wordsPerSec": 2.6, "longestPause": 0.4, "score": 0.5, **extra}


class Schemas(unittest.TestCase):
    def test_progress_events_match(self):
        _, events, _, _ = run("selftest", {"steps": 2})
        for e in events:
            self.assertEqual(errors(e, load("progress")), [])

    def test_voice_rank_input_and_output_match(self):
        job = {
            "takes": [take("a", score=0.9), take("b", effort={"f0Hz": 100, "tailF0Hz": 90, "levelDb": -20, "tiltDb": -9, "issues": []})],
            "hardWords": [],
            "voiceRef": {"f0Hz": 139, "levelDb": -20, "tiltDb": -9.1},
        }
        self.assertEqual(errors(job, load("voice_rank.input")), [])
        code, _, result, err = run("voice_rank", job)
        self.assertEqual(code, 0, err)
        self.assertEqual(errors(result, load("voice_rank.output")), [])
        # Re-applies the current hush rules: b sits 5.7 semitones low and sinks further.
        self.assertEqual(result["ranked"], ["a"])
        self.assertEqual(
            result["takes"][1]["effortIssues"],
            ["low register -5.7 st", "sinks low at the end -7.5 st"],
        )

    def test_voice_rank_judges_each_line_again_against_the_voice(self):
        line = {
            "id": "s02",
            "drawl": {"maxStretchMid": 1.2, "maxStretchEnd": 1.1, "issues": []},
            "effort": {"f0Hz": 120, "tailF0Hz": 118, "levelDb": -20, "tiltDb": -9, "issues": ["low register -2.5 st"]},
        }
        job = {"takes": [take("a", lineIssues=["s02: low register -2.5 st"], lines=[line])], "hardWords": []}
        self.assertEqual(errors(job, load("voice_rank.input")), [])
        # Against Aiden's 139 Hz the line sits low; against this voice's own 122 Hz it doesn't.
        _, _, low, _ = run("voice_rank", job)
        self.assertEqual(low["takes"][0]["lineIssues"], ["s02: low register -2.5 st"])
        job["voiceRef"] = {"f0Hz": 122, "levelDb": -20, "tiltDb": -9}
        _, _, own, _ = run("voice_rank", job)
        self.assertEqual((own["takes"][0]["lineIssues"], own["chosen"]), ([], "a"))

    def test_recorded_voice_qc_and_align_outputs_match(self):
        for tool in ("voice_qc", "align"):
            result = json.loads((FIXTURES / f"{tool}.output.json").read_text())
            self.assertEqual(errors(result, load(f"{tool}.output")), [], tool)

    def test_the_checker_catches_a_wrong_shape(self):
        self.assertTrue(errors({"ranked": "a"}, load("voice_rank.output")))


if __name__ == "__main__":
    unittest.main()
