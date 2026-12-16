"""Comparing what a take says with what the script says (F13-T01).

Whisper's English normaliser turns spelled-out numbers into digits and standardises spelling;
`canon` evens out the spellings it still leaves different although the words spoken are the
same (video 3): "space time" and "spacetime", "28 and a half" and "28.5", "a 130000000" and
"130000000".
"""
from __future__ import annotations

import re
from functools import lru_cache


@lru_cache(maxsize=1)
def _whisper_normaliser():
    from transformers.models.whisper.english_normalizer import EnglishTextNormalizer

    # The spelling map is the one Whisper's tokenizer ships with (British to American).
    try:
        from transformers import WhisperTokenizer

        mapping = WhisperTokenizer.from_pretrained("openai/whisper-large-v3-turbo").english_spelling_normalizer
    except Exception:  # noqa: BLE001 - offline without the tokenizer: numbers and punctuation still normalise
        mapping = {}
    return EnglishTextNormalizer(mapping)


def canon(s: str) -> str:
    s = re.sub(r"\bspace[ -]?time\b", "spacetime", s)
    s = re.sub(r"\b(\d+) and a half\b", r"\1.5", s)
    return re.sub(r"\ba (?=\d)", "", s)


def normalise(text: str) -> list[str]:
    """Words of `text` as Whisper would compare them."""
    return canon(_whisper_normaliser()(text)).split()


def edit_distance(ref: list[str], hyp: list[str]) -> tuple[int, list[str]]:
    """Word edit distance, and the words that differ (both sides of each substitution)."""
    rows, cols = len(ref) + 1, len(hyp) + 1
    d = [[0] * cols for _ in range(rows)]
    for i in range(rows):
        d[i][0] = i
    for j in range(cols):
        d[0][j] = j
    for i in range(1, rows):
        for j in range(1, cols):
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (ref[i - 1] != hyp[j - 1]))
    bad: list[str] = []
    i, j = len(ref), len(hyp)
    while i > 0 or j > 0:
        if i and j and d[i][j] == d[i - 1][j - 1] + (ref[i - 1] != hyp[j - 1]):
            if ref[i - 1] != hyp[j - 1]:
                bad += [ref[i - 1], hyp[j - 1]]
            i, j = i - 1, j - 1
        elif i and d[i][j] == d[i - 1][j] + 1:
            bad.append(ref[i - 1])
            i -= 1
        else:
            bad.append(hyp[j - 1])
            j -= 1
    return d[-1][-1], bad


def word_parts(token: str) -> list[str]:
    """'twenty-eight,' → ['twenty', 'eight']: the letters forced alignment can spell."""
    t = token.lower().replace("’", "'")
    return [p for p in (re.sub(r"[^a-z']", "", x).strip("'") for x in re.split(r"[-–—/]", t)) if p]


def words_with_punctuation(text: str) -> tuple[list[str], list[str]]:
    """Alignable words and the punctuation that follows each (only on the last part of a token)."""
    words: list[str] = []
    punct: list[str] = []
    for token in text.split():
        parts = word_parts(token)
        tail = token.rstrip("\"'”’)")[-1:]
        for k, p in enumerate(parts):
            words.append(p)
            punct.append(tail if k == len(parts) - 1 and tail in ",.?!:;" else "")
    return words, punct
