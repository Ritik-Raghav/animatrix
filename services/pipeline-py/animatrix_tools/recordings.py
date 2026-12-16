"""Prepare recorded speech for the same per-line checks and mastering as synthetic takes."""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from .contract import ToolInputError
from .textnorm import words_with_punctuation


def boundaries(texts, audio, rate, aligner):
    """Align to the entire script so repeated sentences keep their place."""
    groups = [words_with_punctuation(text)[0] for text in texts]
    if not all(groups):
        raise ToolInputError("Every line needs spoken words.")
    spans = aligner.reading_spans(audio, rate, [w for group in groups for w in group])
    points, k = [0], 0
    for group in groups[:-1]:
        k += len(group)
        points.append(round((spans[k - 1][1] + spans[k][0]) * rate / 2))
    return points + [len(audio)]


def clean(source, dest):
    Path(dest).parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([
        "ffmpeg", "-nostdin", "-y", "-v", "error", "-protocol_whitelist", "file",
        "-format_whitelist", "wav,mp3,flac", "-i", source, "-vn", "-ac", "1",
        "-af", "afftdn=nr=10:nf=-50:tn=1,equalizer=f=250:t=q:w=1:g=-2",
        "-ar", "48000", "-c:a", "pcm_s16le", str(dest),
    ], check=True)


def prepare(sources, takes, device, progress):
    from .audio import Aligner
    import soundfile as sf

    if len(sources) == len(takes):
        for source, take in zip(sources, takes):
            clean(source, take["path"])
        return
    if len(sources) != 1:
        raise ToolInputError("Expected one recording or one per line.")
    with TemporaryDirectory() as folder:
        path = Path(folder) / "clean.wav"
        clean(sources[0], path)
        audio, rate = sf.read(path, dtype="float32")
    points = boundaries([t["text"] for t in takes], audio, rate, Aligner(device))
    for i, take in enumerate(takes):
        if points[i + 1] - points[i] < rate * 0.1:
            raise ToolInputError("Recording does not match the locked script.")
        Path(take["path"]).parent.mkdir(parents=True, exist_ok=True)
        sf.write(take["path"], audio[points[i]:points[i + 1]], rate)
    progress(10, "split recording", takes[-1]["id"])
