"""The narration build's cuts and gaps, as voice2.py build made them."""
import unittest

from animatrix_tools.tools.voice_build import GAP_PARAGRAPH, GAP_SECTION, cuts, gap_before


class Build(unittest.TestCase):
    """F13-T06"""

    def test_cuts_midway_between_lines(self):
        self.assertEqual(cuts([(0.1, 2.0), (2.4, 4.0), (4.6, 6.0)], 6.2), [0.0, 2.2, 4.3, 6.2])

    def test_a_single_line_keeps_the_whole_take(self):
        self.assertEqual(cuts([(0.1, 2.0)], 2.3), [0.0, 2.3])

    def test_gaps_between_paragraphs_and_sections(self):
        self.assertEqual(gap_before(None, "Cold open"), 0.0)
        self.assertEqual(gap_before("Cold open", "Cold open"), GAP_PARAGRAPH)
        self.assertEqual(gap_before("Cold open", "The fast part"), GAP_SECTION)
        self.assertEqual((GAP_PARAGRAPH, GAP_SECTION), (0.35, 0.9))


if __name__ == "__main__":
    unittest.main()
