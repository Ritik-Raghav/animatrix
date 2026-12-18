"""Entry point: `python -m animatrix_tools <tool> --input job.json --output result.json`."""
from __future__ import annotations

import argparse
import importlib
import json
import os
import sys
import traceback
from pathlib import Path

from .contract import ToolInputError, progress

TOOLS = {
    "video_studio": "animatrix_tools.tools.video_studio",
    "voice_qc": "animatrix_tools.tools.voice_qc",
    "voice_rank": "animatrix_tools.tools.voice_rank",
    "voice_build": "animatrix_tools.tools.voice_build",
    "align": "animatrix_tools.tools.align",
    "selftest": "animatrix_tools.tools.selftest",
    "render_qc": "animatrix_tools.tools.render_qc",
    "mix": "animatrix_tools.tools.mix",
    "sound_analyse": "animatrix_tools.tools.sound_analyse",
}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="animatrix_tools")
    parser.add_argument("tool")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    try:
        args = parser.parse_args(argv)
    except SystemExit:
        return 2
    if args.tool not in TOOLS:
        print(f"Unknown tool '{args.tool}'. Known: {', '.join(sorted(TOOLS))}.", file=sys.stderr)
        return 2
    try:
        job = json.loads(Path(args.input).read_text(encoding="utf-8"))
        if not isinstance(job, dict):
            raise ValueError("the job must be a JSON object")
    except (OSError, ValueError) as err:
        print(f"Can't read the job: {err}", file=sys.stderr)
        return 2
    try:
        result = importlib.import_module(TOOLS[args.tool]).run(job, progress)
    except ToolInputError as err:
        print(str(err), file=sys.stderr)
        return 2
    except Exception:  # noqa: BLE001 - every failure becomes exit 1 with its trace on stderr
        traceback.print_exc()
        return 1
    out = Path(args.output)
    tmp = out.with_suffix(out.suffix + ".tmp")
    tmp.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
