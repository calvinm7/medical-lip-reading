"""Converts a clip to y4m for Chromium's fake camera
(--use-file-for-fake-video-capture). No ffmpeg needed.

Usage: uv run --group validate python validation/to_y4m.py in.mp4 out.y4m [start_s] [dur_s]
"""

import sys

import av


def main():
    src, dst = sys.argv[1], sys.argv[2]
    start = float(sys.argv[3]) if len(sys.argv) > 3 else 0.0
    dur = float(sys.argv[4]) if len(sys.argv) > 4 else 20.0

    container = av.open(src)
    stream = container.streams.video[0]
    if start > 0:
        container.seek(int(start / stream.time_base), stream=stream)

    frames = []
    for f in container.decode(video=0):
        if f.time is not None and f.time < start:
            continue
        if f.time is not None and f.time > start + dur:
            break
        frames.append(f.reformat(format="yuv420p"))
    fps = int(round(float(stream.average_rate)))
    container.close()
    if not frames:
        raise SystemExit("no frames")

    w, h = frames[0].width, frames[0].height
    with open(dst, "wb") as out:
        out.write(f"YUV4MPEG2 W{w} H{h} F{fps}:1 Ip A1:1 C420mpeg2\n".encode())
        for f in frames:
            out.write(b"FRAME\n")
            planes = f.to_ndarray()
            out.write(planes.tobytes())
    print(f"wrote {dst}: {len(frames)} frames {w}x{h} @{fps}fps")


if __name__ == "__main__":
    main()
