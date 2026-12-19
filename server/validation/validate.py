"""End-to-end plumbing validation.

Takes a real talking-head video and produces mouth crops two
ways:

1. reference: the exact mpc001 mediapipe pipeline
   (reference/detector.py + reference/video_process.py)
2. client-sim: a line-by-line Python port of the browser client
   (web/lib/capture/geometry.ts + engine.ts logic)

It reports pixel parity between the two crop streams, then sends
both through the local inference server and prints the decodes.
If parity is tight and decodes match, the browser pipeline is
trustworthy.

Usage:
  uv run --group validate python validation/validate.py --video clip.mp4 --lang en
  uv run --group validate python validation/validate.py --url <youtube url> --lang en
  uv run python validation/validate.py --synthetic          # server smoke test only

The server must be running: PRELOAD=en uv run uvicorn app:app --port 8000
"""

import argparse
import gzip
import json
import os
import sys
import urllib.request

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

CROP = 96
ALIGNED = 256
STABLE_REFERENCE = np.array(
    [
        [102.07394306, 94.27230352],
        [156.36130542, 93.57815605],
        [129.00373787, 135.90343029],
        [129.31337323, 157.82299635],
    ]
)


# ---- client-sim: port of web/lib/capture/geometry.ts ----------


def estimate_similarity(src, dst):
    """Complex least-squares similarity fit, identical to
    estimateSimilarity in geometry.ts. Returns (a, b, tx, ty)."""
    ms = src.mean(axis=0)
    md = dst.mean(axis=0)
    s = src - ms
    d = dst - md
    den = (s**2).sum()
    num_re = (d[:, 0] * s[:, 0] + d[:, 1] * s[:, 1]).sum()
    num_im = (d[:, 1] * s[:, 0] - d[:, 0] * s[:, 1]).sum()
    a = num_re / den if den > 0 else 1.0
    b = num_im / den if den > 0 else 0.0
    tx = md[0] - (a * ms[0] - b * ms[1])
    ty = md[1] - (b * ms[0] + a * ms[1])
    return a, b, tx, ty


def smooth_window(window, current):
    sm = np.mean(window, axis=0)
    sm += current.mean(axis=0) - sm.mean(axis=0)
    return sm


def interpolate_window(window):
    n = len(window)
    valid = [i for i, w in enumerate(window) if w is not None]
    if not valid:
        return None
    out = list(window)
    for v in range(1, len(valid)):
        a_idx, b_idx = valid[v - 1], valid[v]
        for i in range(a_idx + 1, b_idx):
            t = (i - a_idx) / (b_idx - a_idx)
            out[i] = out[a_idx] + t * (out[b_idx] - out[a_idx])
    for i in range(valid[0]):
        out[i] = out[valid[0]]
    for i in range(valid[-1] + 1, n):
        out[i] = out[valid[-1]]
    return out


def client_sim_crops(frames_rgb, landmarks):
    """Port of engine.ts processDelayedFrame over a whole clip.
    The end-of-clip margin shrink matches the reference exactly;
    in the live app frames keep flowing so the end case never
    occurs mid-session."""
    import cv2

    T = len(frames_rgb)
    crops = []
    for c in range(T):
        m = min(6, c, T - 1 - c)
        window = interpolate_window(landmarks[c - m : c + m + 1])
        if window is None or window[m] is None:
            crops.append(None)
            continue
        sm = smooth_window(window, window[m])
        a, b, tx, ty = estimate_similarity(sm.astype(np.float64), STABLE_REFERENCE)
        mouth = sm[3]
        mx = a * mouth[0] - b * mouth[1] + tx
        my = b * mouth[0] + a * mouth[1] + ty
        half = CROP / 2
        cx = min(max(mx, half), ALIGNED - half)
        cy = min(max(my, half), ALIGNED - half)
        ox = round(cx - half)
        oy = round(cy - half)
        M = np.array([[a, -b, tx - ox], [b, a, ty - oy]])
        warped = cv2.warpAffine(
            frames_rgb[c], M, (CROP, CROP), flags=cv2.INTER_LINEAR
        )
        gray = np.round(
            0.299 * warped[:, :, 0] + 0.587 * warped[:, :, 1] + 0.114 * warped[:, :, 2]
        ).astype(np.uint8)
        crops.append(gray)
    return crops


# ---- detection ------------------------------------------------

BLAZEFACE_PATH = os.path.join(
    os.path.dirname(__file__),
    "..",
    "..",
    "web",
    "public",
    "models",
    "blaze_face_short_range.tflite",
)


def detect_keypoints(frames):
    """BlazeFace keypoints 0..3 of the largest face per frame,
    int-truncated pixels: the same detector model file and
    keypoint handling as the browser (lib/capture/detector.ts).
    mediapipe 1.0 removed the legacy solutions API the reference
    detector.py used, so this runs the Tasks API instead."""
    import mediapipe as mp
    from mediapipe.tasks import python as mp_python
    from mediapipe.tasks.python import vision

    options = vision.FaceDetectorOptions(
        base_options=mp_python.BaseOptions(model_asset_path=BLAZEFACE_PATH),
        running_mode=vision.RunningMode.VIDEO,
        min_detection_confidence=0.5,
    )
    detector = vision.FaceDetector.create_from_options(options)
    out = []
    for i, frame in enumerate(frames):
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=frame)
        res = detector.detect_for_video(image, i * 40)
        if not res.detections:
            out.append(None)
            continue
        h, w = frame.shape[:2]
        best = max(
            res.detections,
            key=lambda d: (d.bounding_box.width + d.bounding_box.height),
        )
        kps = best.keypoints[:4]
        out.append(
            np.array([[int(k.x * w), int(k.y * h)] for k in kps], dtype=np.int64)
        )
    detector.close()
    return out


# ---- video IO -------------------------------------------------


def read_video_25fps(path, start_s=0.0, max_out=125):
    import av

    container = av.open(path)
    stream = container.streams.video[0]
    src_fps = float(stream.average_rate)
    if start_s > 0:
        container.seek(int(start_s / stream.time_base), stream=stream)
    need_src = int(max_out * src_fps / 25.0) + 2
    frames = []
    for f in container.decode(video=0):
        if start_s > 0 and f.time is not None and f.time < start_s:
            continue
        frames.append(f.to_ndarray(format="rgb24"))
        if len(frames) >= need_src:
            break
    container.close()
    if not frames:
        raise SystemExit("no frames decoded")
    n_out = min(max_out, max(1, int(len(frames) * 25.0 / src_fps)))
    idx = np.linspace(0, len(frames) - 1, n_out).astype(int)
    print(
        f"video: {len(frames)} frames @ {src_fps:.2f}fps from {start_s}s -> {n_out} @ 25fps"
    )
    return [frames[i] for i in idx]


def fetch_url(url):
    import subprocess

    out = os.path.join(os.path.dirname(__file__), "data", "clip.mp4")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if not os.path.isfile(out):
        subprocess.run(
            [
                "yt-dlp",
                "-f",
                "mp4[height<=480]/best[height<=480]",
                "-o",
                out,
                url,
            ],
            check=True,
        )
    return out


# ---- server ---------------------------------------------------


def post_decode(server, crops, lang, fps=25):
    frames = [c for c in crops if c is not None]
    payload = gzip.compress(np.stack(frames).tobytes())
    headers = {
        "content-type": "application/octet-stream",
        "x-encoding": "gzip",
    }
    token = os.environ.get("INFERENCE_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(
        f"{server}/decode?lang={lang}&fps={fps}&frames={len(frames)}",
        data=payload,
        headers=headers,
    )
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.loads(r.read())


# ---- main -----------------------------------------------------


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--video")
    p.add_argument("--url")
    p.add_argument("--lang", default="en", choices=["en", "es"])
    p.add_argument("--server", default="http://127.0.0.1:8000")
    p.add_argument("--synthetic", action="store_true")
    p.add_argument("--no-decode", action="store_true", help="parity check only")
    p.add_argument("--save-crops", help="directory for side-by-side pngs")
    p.add_argument("--max-frames", type=int, default=125, help="cap clip length (25fps)")
    p.add_argument("--start", type=float, default=0.0, help="seconds into the clip")
    args = p.parse_args()

    if args.synthetic:
        rng = np.random.default_rng(0)
        crops = list(rng.integers(0, 255, size=(75, CROP, CROP), dtype=np.uint8))
        res = post_decode(args.server, crops, args.lang)
        print("synthetic decode response:", res)
        print("PASS: server accepted payload and returned a response")
        return

    path = fetch_url(args.url) if args.url else args.video
    if not path or not os.path.isfile(path):
        raise SystemExit("need --video, --url, or --synthetic")

    frames = read_video_25fps(path, start_s=args.start, max_out=args.max_frames)

    from validation.reference.video_process import VideoProcess

    print("detecting landmarks (BlazeFace short range, Tasks API)...")
    landmarks = detect_keypoints(frames)
    detected = sum(1 for l in landmarks if l is not None)
    print(f"landmarks: {detected}/{len(frames)} frames with a face")
    if detected == 0:
        raise SystemExit("no face found in the clip")

    print("reference pipeline crops...")
    vp = VideoProcess(convert_gray=True)
    ref_crops = vp(np.stack(frames), [np.array(l) if l is not None else None for l in landmarks])

    print("client-sim crops...")
    lm_f64 = [np.array(l, dtype=np.float64) if l is not None else None for l in landmarks]
    sim_crops = client_sim_crops(frames, lm_f64)
    sim_valid = [c for c in sim_crops if c is not None]

    n = min(len(ref_crops), len(sim_valid))
    diffs = np.stack(
        [
            np.abs(ref_crops[i].astype(int) - sim_valid[i].astype(int))
            for i in range(n)
        ]
    )
    print(
        f"crop parity over {n} frames: mean abs diff {diffs.mean():.2f}, "
        f"max {diffs.max()}, pixels>5: {(diffs > 5).mean() * 100:.2f}%"
    )

    if args.save_crops:
        import cv2

        os.makedirs(args.save_crops, exist_ok=True)
        for i in range(0, n, max(1, n // 12)):
            side = np.concatenate([ref_crops[i], sim_valid[i]], axis=1)
            cv2.imwrite(os.path.join(args.save_crops, f"frame{i:04d}.png"), side)
        print(f"saved side-by-side crops to {args.save_crops}")

    if args.no_decode:
        return

    print("decoding reference crops...")
    ref_res = post_decode(args.server, list(ref_crops), args.lang)
    print(f"  reference: {ref_res['raw']!r} ({ref_res['ms']}ms)")
    print("decoding client-sim crops...")
    sim_res = post_decode(args.server, sim_valid, args.lang)
    print(f"  client-sim: {sim_res['raw']!r} ({sim_res['ms']}ms)")
    print("MATCH" if ref_res["raw"] == sim_res["raw"] else "DIFFER (inspect above)")


if __name__ == "__main__":
    main()
