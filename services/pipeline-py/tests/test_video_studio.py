"""F13-T04: translation of locked scripts into native voice2 inputs."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from animatrix_tools.tools.video_studio import prepare


class VoicePlan(unittest.TestCase):
    def plan(self, fmt, style=""):
        job = {"format": fmt, "speaker": "aiden", "style": style, "hardWords": ["kola"],
               "respell": {"Kola": "Ko-la"}, "groups": [{"number": 7, "lines": [
                   {"id": "first", "section": "Opening", "text": "Where is Kola?"},
                   {"id": "second", "section": "Opening", "text": "Look\nunder the ice."},
               ]}]}
        with TemporaryDirectory() as tmp:
            ids, plan = prepare(job, Path(tmp))
            self.assertEqual(plan, json.loads((Path(tmp) / "voice_plan.json").read_text()))
            self.assertIn("**s02** Look under the ice.", (Path(tmp) / "script.md").read_text())
            self.assertEqual(ids, {"s01": "first", "s02": "second"})
            self.assertEqual(plan["paragraphs"][0]["id"], "p07")
            self.assertEqual(plan["paragraphs"][0]["lines"], list(ids))
            self.assertEqual(plan["respell"], job["respell"])
            return plan

    def test_shorts_match_the_short_voice_plans(self):
        plan = self.plan("short")
        self.assertEqual(plan["target_wps"], 3.0)
        self.assertIn("crisp delivery", plan["base_style"])

    def test_explainer_and_creator_style(self):
        self.assertEqual(self.plan("explainer")["target_wps"], 2.6)
        self.assertEqual(self.plan("short", "Steady")["base_style"], "Steady")

