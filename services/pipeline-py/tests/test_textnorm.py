"""F13-T01: the transcript normaliser (needs transformers, as voice QC does)."""
import importlib.util
import unittest


@unittest.skipUnless(importlib.util.find_spec("transformers"), "transformers isn't installed")
class Normaliser(unittest.TestCase):
    def test_spelling_variants_compare_equal(self):
        from animatrix_tools.textnorm import normalise

        self.assertEqual(normalise("space-time"), normalise("spacetime"))
        self.assertEqual(normalise("Space time bends."), normalise("Spacetime bends."))

    def test_numbers_compare_equal_however_they_are_written(self):
        from animatrix_tools.textnorm import normalise

        self.assertEqual(normalise("28.5"), normalise("twenty-eight and a half"))
        self.assertEqual(normalise("130 million"), normalise("a hundred and thirty million"))


if __name__ == "__main__":
    unittest.main()
