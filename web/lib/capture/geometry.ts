/* Geometry that must stay bit-compatible with the reference
   pipeline (mpc001 Visual_Speech_Recognition_for_Multiple_Languages,
   pipelines/detectors/mediapipe/video_process.py), because the
   model was trained on crops produced by exactly this math. */

export interface Pt {
  x: number;
  y: number;
}

/* Order matters: right eye, left eye, nose tip, mouth center,
   matching MediaPipe FaceDetection keypoints 0..3. */
export type Keypoints4 = [Pt, Pt, Pt, Pt];

/* The 4 stable reference points in 256x256 aligned space,
   precomputed from 20words_mean_face.npy exactly as
   get_stable_reference does: means of 68-point groups 36:42,
   42:48, 31:36, 48:68. */
export const STABLE_REFERENCE: Keypoints4 = [
  { x: 102.07394306, y: 94.27230352 },
  { x: 156.36130542, y: 93.57815605 },
  { x: 129.00373787, y: 135.90343029 },
  { x: 129.31337323, y: 157.82299635 },
];

export const ALIGNED_SIZE = 256;
export const CROP_SIZE = 96;

/* Similarity transform p -> (a*x - b*y + tx, b*x + a*y + ty):
   rotation + uniform scale + translation, no reflection. */
export interface Similarity {
  a: number;
  b: number;
  tx: number;
  ty: number;
}

/* Least-squares similarity fit (Umeyama via complex regression),
   the equivalent of cv2.estimateAffinePartial2D for clean inlier
   points: minimizes sum |s*R*p + t - q|^2. */
export function estimateSimilarity(src: Pt[], dst: Pt[]): Similarity {
  const n = src.length;
  let msx = 0,
    msy = 0,
    mdx = 0,
    mdy = 0;
  for (let i = 0; i < n; i++) {
    msx += src[i].x;
    msy += src[i].y;
    mdx += dst[i].x;
    mdy += dst[i].y;
  }
  msx /= n;
  msy /= n;
  mdx /= n;
  mdy /= n;

  /* alpha = sum(d_i * conj(s_i)) / sum(|s_i|^2) over centered points */
  let num_re = 0,
    num_im = 0,
    den = 0;
  for (let i = 0; i < n; i++) {
    const sx = src[i].x - msx;
    const sy = src[i].y - msy;
    const dx = dst[i].x - mdx;
    const dy = dst[i].y - mdy;
    num_re += dx * sx + dy * sy;
    num_im += dy * sx - dx * sy;
    den += sx * sx + sy * sy;
  }
  const a = den > 0 ? num_re / den : 1;
  const b = den > 0 ? num_im / den : 0;
  return {
    a,
    b,
    tx: mdx - (a * msx - b * msy),
    ty: mdy - (b * msx + a * msy),
  };
}

export function applySimilarity(t: Similarity, p: Pt): Pt {
  return {
    x: t.a * p.x - t.b * p.y + t.tx,
    y: t.b * p.x + t.a * p.y + t.ty,
  };
}

/* Crop origin in aligned 256-space for a 96x96 patch centered on
   the transformed mouth point, matching cut_patch's rounding and
   clamped so the patch never leaves the frame. */
export function cropOrigin(mouth: Pt): Pt {
  const half = CROP_SIZE / 2;
  const cx = Math.min(Math.max(mouth.x, half), ALIGNED_SIZE - half);
  const cy = Math.min(Math.max(mouth.y, half), ALIGNED_SIZE - half);
  return { x: Math.round(cx - half), y: Math.round(cy - half) };
}

/* Sets a 2D canvas transform equal to (translate(-origin) o sim),
   so drawing the source frame renders the aligned mouth crop
   directly into a 96x96 canvas. Canvas matrix order:
   setTransform(m11, m12, m21, m22, dx, dy). */
export function setCropTransform(
  ctx: CanvasRenderingContext2D,
  t: Similarity,
  origin: Pt,
): void {
  ctx.setTransform(t.a, t.b, -t.b, t.a, t.tx - origin.x, t.ty - origin.y);
}

/* Centered-window landmark smoothing, verbatim from crop_patch:
   mean of the surrounding window, then re-anchored so the
   centroid matches the current frame's centroid. */
export function smoothKeypoints(
  window: Keypoints4[],
  current: Keypoints4,
): Keypoints4 {
  const n = window.length;
  const sm: Pt[] = [0, 1, 2, 3].map((i) => {
    let x = 0,
      y = 0;
    for (const kp of window) {
      x += kp[i].x;
      y += kp[i].y;
    }
    return { x: x / n, y: y / n };
  });
  let smCx = 0,
    smCy = 0,
    curCx = 0,
    curCy = 0;
  for (let i = 0; i < 4; i++) {
    smCx += sm[i].x;
    smCy += sm[i].y;
    curCx += current[i].x;
    curCy += current[i].y;
  }
  const dx = (curCx - smCx) / 4;
  const dy = (curCy - smCy) / 4;
  return sm.map((p) => ({ x: p.x + dx, y: p.y + dy })) as Keypoints4;
}

/* Rec.601 luma, matching cv2 RGB2GRAY (0.299 R + 0.587 G +
   0.114 B, rounded). */
export function rgbaToGray(rgba: Uint8ClampedArray, out: Uint8Array): void {
  const n = out.length;
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    out[i] = Math.round(
      0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2],
    );
  }
}
