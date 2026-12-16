"""Voice QC rules on measurements, with cases from the video-studio lessons."""
import unittest

from animatrix_tools.rules import MS_PER_LETTER, drawl_issues, hush_issues, passes, rank
from animatrix_tools.textnorm import edit_distance, word_parts, words_with_punctuation


def spans_for(words, stretch_at=None, factor=1.0, gaps=None, per_letter=MS_PER_LETTER):
    """Word spans at a natural 1.2x the voice's time per letter, with one word stretched."""
    t, out = 0.0, []
    for i, w in enumerate(words):
        length = max(2, len(w)) * per_letter * (factor if i == stretch_at else 1.2)
        out.append((t, t + length))
        t += length + (gaps or {}).get(i, 0.05)
    return out


class Drawl(unittest.TestCase):
    """F13-T02"""

    text = "But if you're always behind, you never see the present."

    def test_fails_a_word_dragged_to_2_2x(self):
        words, punct = words_with_punctuation(self.text)
        behind = words.index("always")
        result = drawl_issues(words, punct, spans_for(words, behind, 2.2))
        self.assertEqual(result["issues"], ["'always' x2.2"])
        self.assertEqual(result["maxStretchMid"], 2.2)

    def test_passes_a_natural_take(self):
        words, punct = words_with_punctuation(self.text)
        self.assertEqual(drawl_issues(words, punct, spans_for(words))["issues"], [])

    def test_allows_phrase_final_lengthening_before_a_comma(self):
        words, punct = words_with_punctuation(self.text)
        result = drawl_issues(words, punct, spans_for(words, words.index("behind"), 2.1))
        self.assertEqual(result["issues"], [])

    def test_fails_a_long_pause_at_a_comma_and_a_hesitation(self):
        words, punct = words_with_punctuation(self.text)
        gaps = {words.index("behind"): 0.66, words.index("but"): 0.4}
        issues = drawl_issues(words, punct, spans_for(words, gaps=gaps))["issues"]
        self.assertEqual(issues, ["0.40s pause after 'but'", "0.66s pause after 'behind,'"])


REF = {"f0_hz": 139.0, "level_db": -20.0, "tilt_db": -9.1}


def hz(st):
    return round(139.0 * 2 ** (st / 12), 1)


class Hush(unittest.TestCase):
    """F13-T03"""

    def test_fails_a_line_that_sinks_into_a_low_voice(self):
        m = {"f0Hz": hz(-1.5), "tailF0Hz": hz(-4.0), "levelDb": -21.0, "tiltDb": -9.5}
        self.assertEqual(hush_issues(m, REF), ["sinks low at the end -4.0 st"])

    def test_passes_a_normal_why_question(self):
        # From a normal register, a "why...?" question falls about 4 semitones at the end.
        m = {"f0Hz": hz(0.0), "tailF0Hz": hz(-4.0), "levelDb": -20.0, "tiltDb": -9.0}
        self.assertEqual(hush_issues(m, REF), [])

    def test_fails_a_low_register_and_a_quiet_dull_take(self):
        self.assertEqual(
            hush_issues({"f0Hz": hz(-3.0), "tailF0Hz": hz(-3.0), "levelDb": -20, "tiltDb": -9}, REF),
            ["low register -3.0 st"],
        )
        quiet = hush_issues({"f0Hz": 139.0, "tailF0Hz": 139.0, "levelDb": -24.0, "tiltDb": -12.5}, REF)
        self.assertEqual(quiet, ["quiet and dull (-4.0 dB, tilt -3.4 dB)"])


def take(id, wer=0.0, mismatch=(), score=0.5, wps=2.6, **extra):
    return {"id": id, "wer": wer, "mismatch": list(mismatch), "score": score, "wordsPerSec": wps,
            "longestPause": 0.5, **extra}


class Rank(unittest.TestCase):
    """F13-T04 at unit level: accuracy first, then pace, then the score."""

    def test_a_word_perfect_take_beats_a_higher_score_with_a_misread(self):
        takes = [take("misread", wer=0.03, mismatch=["turned", "turn"], score=0.9), take("perfect", score=0.6)]
        self.assertEqual(rank(takes, []), ["perfect", "misread"])

    def test_hard_words_dont_count_as_misreads(self):
        takes = [take("name", wer=0.03, mismatch=["mponeng", "mpo"], score=0.9), take("plain", score=0.6)]
        # Hard words are a dictionary word and the parts of how it's said: Mponeng, "Mpo-neng".
        self.assertEqual(rank(takes, ["mponeng", "mpo", "neng"]), ["name", "plain"])

    def test_prefers_a_calm_pace_then_the_score(self):
        takes = [take("rushed", wps=3.3, score=0.9), take("calm", wps=2.7, score=0.7)]
        self.assertEqual(rank(takes, []), ["calm", "rushed"])

    def test_never_ranks_a_drawl_or_hush_failure(self):
        bad = take("drawl", drawl={"issues": ["'behind' x2.2"]}, score=0.95)
        hushed = take("hush", effort={"issues": ["low register -3.0 st"]})
        ok = take("ok", score=0.4)
        self.assertEqual(rank([bad, hushed, ok], []), ["ok"])
        self.assertFalse(passes(bad, []))


class Text(unittest.TestCase):
    def test_splits_words_the_way_alignment_spells_them(self):
        self.assertEqual(word_parts("twenty-eight,"), ["twenty", "eight"])
        self.assertEqual(word_parts("Earth’s"), ["earth's"])
        self.assertEqual(words_with_punctuation("Wait, what?"), (["wait", "what"], [",", "?"]))

    def test_edit_distance_lists_both_sides_of_a_misread(self):
        self.assertEqual(edit_distance("it turned to glass".split(), "it turn to glass".split()), (1, ["turned", "turn"]))


if __name__ == "__main__":
    unittest.main()
