"""The command-line contract: exit codes, progress lines and the result file."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run(tool: str, job) -> tuple[int, list[dict], dict | None, str]:
    with tempfile.TemporaryDirectory() as d:
        src, out = Path(d, "job.json"), Path(d, "result.json")
        src.write_text(json.dumps(job))
        p = subprocess.run(
            [sys.executable, "-m", "animatrix_tools", tool, "--input", str(src), "--output", str(out)],
            cwd=ROOT, capture_output=True, text=True, timeout=60,
        )
        events = [json.loads(line) for line in p.stdout.splitlines() if line.strip()]
        result = json.loads(out.read_text()) if out.exists() else None
        return p.returncode, events, result, p.stderr


class Contract(unittest.TestCase):
    def test_success_writes_the_result_and_reports_progress(self):
        code, events, result, _ = run("selftest", {"steps": 4, "echo": {"a": 1}})
        self.assertEqual(code, 0)
        self.assertEqual(result, {"echo": {"a": 1}})
        self.assertEqual([e["pct"] for e in events], [25, 50, 75, 100])
        self.assertTrue(all(e["type"] == "progress" and e["stage"] == "counting" for e in events))

    def test_invalid_input_exits_2_with_the_reason(self):
        code, _, result, err = run("selftest", {"steps": "four"})
        self.assertEqual((code, result), (2, None))
        self.assertIn("'steps' must be a int", err)
        code, _, _, err = run("selftest", {"steps": 1, "fail": "validation"})
        self.assertEqual(code, 2)
        self.assertIn("reject its input", err)

    def test_a_crash_exits_1_with_the_trace(self):
        code, _, result, err = run("selftest", {"steps": 1, "fail": "crash"})
        self.assertEqual((code, result), (1, None))
        self.assertIn("RuntimeError: The selftest was asked to crash.", err)

    def test_an_unknown_tool_exits_2(self):
        code, _, _, err = run("nope", {})
        self.assertEqual(code, 2)
        self.assertIn("Unknown tool 'nope'", err)


if __name__ == "__main__":
    unittest.main()
