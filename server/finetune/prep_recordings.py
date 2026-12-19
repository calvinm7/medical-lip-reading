"""Turns recording-booth sessions into training-ready tensors.

Input: pairs of session-<lang>-<stamp>.(mp4|webm) + .json from the
/record page, dropped into one directory. Output: one .npz per
phrase take (frames uint8 (T,96,96) + text + lang), produced with
the exact production crop pipeline, plus a manifest.csv.

Usage:
  uv run --group validate python finetune/prep_recordings.py --sessions <dir> --out finetune/data
"""

import argparse
import csv
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from validation.validate import (  # noqa: E402
    client_sim_crops,
    detect_keypoints,
)

# Margins absorb reaction time at the segment edges.
START_MARGIN_S = 0.25
END_MARGIN_S = 0.15
MIN_FRAMES = 20
MAX_FRAMES = 220


def read_segment_25fps(path, start_s, end_s):
    import av

    container = av.open(path)
    stream = container.streams.video[0]
    src_fps = float(stream.average_rate or 30)
    if start_s > 0:
        container.seek(
            max(0, int((start_s - 0.5) / stream.time_base)), stream=stream
        )
    frames = []
    for f in container.decode(video=0):
        if f.time is None:
            continue
        if f.time < start_s:
            continue
        if f.time > end_s:
            break
        frames.append(f.to_ndarray(format="rgb24"))
    container.close()
    if not frames:
        return []
    n_out = max(1, int(len(frames) * 25.0 / src_fps))
    idx = np.linspace(0, len(frames) - 1, n_out).astype(int)
    return [frames[i] for i in idx]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--sessions", required=True)
    p.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "data"))
    args = p.parse_args()
    os.makedirs(args.out, exist_ok=True)

    manifests = [
        f for f in sorted(os.listdir(args.sessions)) if f.endswith(".json")
    ]
    if not manifests:
        raise SystemExit(f"no session json files in {args.sessions}")

    rows = []
    for mf in manifests:
        with open(os.path.join(args.sessions, mf)) as fh:
            meta = json.load(fh)
        base = mf[: -len(".json")]
        video_path = None
        for ext in (".mp4", ".webm"):
            cand = os.path.join(args.sessions, base + ext)
            if os.path.isfile(cand):
                video_path = cand
        if not video_path:
            print(f"skip {mf}: no matching video")
            continue

        for seg in meta["segments"]:
            start = seg["startMs"] / 1000 + START_MARGIN_S
            end = seg["endMs"] / 1000 - END_MARGIN_S
            if end - start < 0.6:
                continue
            frames = read_segment_25fps(video_path, start, end)[:MAX_FRAMES]
            if len(frames) < MIN_FRAMES:
                continue
            landmarks = detect_keypoints(frames)
            if sum(1 for l in landmarks if l is not None) < len(frames) * 0.7:
                print(f"  {base} seg{seg['index']}: face lost, skipped")
                continue
            lm = [
                np.array(l, dtype=np.float64) if l is not None else None
                for l in landmarks
            ]
            crops = [c for c in client_sim_crops(frames, lm) if c is not None]
            if len(crops) < MIN_FRAMES:
                continue
            text = seg[meta["lang"]]
            name = f"{base}-seg{seg['index']:03d}.npz"
            np.savez_compressed(
                os.path.join(args.out, name),
                frames=np.stack(crops),
                text=text,
                lang=meta["lang"],
            )
            rows.append([name, meta["lang"], len(crops), text])
            print(f"  {name}: {len(crops)} frames, {text!r}")

    with open(os.path.join(args.out, "manifest.csv"), "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["file", "lang", "frames", "text"])
        w.writerows(rows)
    print(f"{len(rows)} takes ready in {args.out}")


if __name__ == "__main__":
    main()
