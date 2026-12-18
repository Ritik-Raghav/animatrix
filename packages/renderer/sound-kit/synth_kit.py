"""The synthesis kit for Animatrix's Sound step: video-studio's helpers (synth_sfx.py, synth_light.py and
synth_present.py, unchanged beside this file) plus `save`. A synthesis script runs in a sandbox with no network:
it can only write WAVs into the output folder it's given.

    from synth_kit import *          # SR, t_, env_ad, fade, lp, hp, bp, reverb, stereo, norm, bell, shepard,
                                     # tick, geiger, chirp, pluck, glide, rng, np
    save("glass-ping", bell(880, dur=1.2), rev=(1.2, 0.2))   # mono in, stereo WAV out
"""
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

from synth_light import chirp, geiger, reverb, tick  # noqa: F401
from synth_present import glide, pluck  # noqa: F401
from synth_sfx import SR, bell, bp, env_ad, fade, hp, lp, norm, rng, shepard, stereo, t_  # noqa: F401

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("out")


def save(name: str, x, rev: tuple[float, float] | None = None, peak: float = 0.89):
    """Write `name`.wav (48 kHz, 24-bit, stereo) from a mono sound, exactly as video 4's synth_present.save:
    a short fade so the dry sound never ends on a click, `rev` = (seconds, wet) of reverb, normalised to `peak`."""
    if not name.replace("-", "").isalnum():
        raise ValueError(f"Name sounds with letters, digits and dashes: {name!r}")
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = fade(x, 0.002, min(0.06, len(x) / SR / 4))
    x = stereo(x)
    if rev:
        x = reverb(x[:, 0], *rev)
    x = norm(np.stack([fade(x[:, 0]), fade(x[:, 1])], 1), peak)
    OUT.mkdir(parents=True, exist_ok=True)
    sf.write(OUT / f"{name}.wav", x, SR, subtype="PCM_24")
