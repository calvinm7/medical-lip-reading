import {
  ALIGNED_SIZE,
  CROP_SIZE,
  STABLE_REFERENCE,
  applySimilarity,
  cropOrigin,
  estimateSimilarity,
  rgbaToGray,
  setCropTransform,
  smoothKeypoints,
  type Keypoints4,
} from "./geometry";

/* Reference smoothing uses a centered 13-frame window
   (window_margin=12). Cropping runs 6 frames behind capture so
   the full window is real, matching the offline pipeline at a
   240ms delay. */
export const HALF_WINDOW = 6;
const RING = HALF_WINDOW * 2 + 1;

export interface CropResult {
  /* Grayscale 96x96 mouth crop of frame (index - HALF_WINDOW). */
  gray: Uint8Array | null;
  /* Frames now pending inside the delay window. */
  pending: number;
}

/* Turns a stream of (frame, keypoints) pairs into the aligned
   96x96 grayscale mouth crops the model expects, with the exact
   windowed smoothing of the reference VideoProcess. Push one
   frame, get back the crop that is HALF_WINDOW frames old. */
export class MouthCropper {
  private ringFrames: (HTMLCanvasElement | null)[] = new Array(RING).fill(null);
  private ringKp: (Keypoints4 | null)[] = new Array(RING).fill(null);
  private frameIndex = -1;
  private cropCanvas: HTMLCanvasElement;
  private cropCtx: CanvasRenderingContext2D;
  private gray = new Uint8Array(CROP_SIZE * CROP_SIZE);

  constructor() {
    this.cropCanvas = document.createElement("canvas");
    this.cropCanvas.width = CROP_SIZE;
    this.cropCanvas.height = CROP_SIZE;
    this.cropCtx = this.cropCanvas.getContext("2d", {
      willReadFrequently: true,
    })!;
    this.cropCtx.imageSmoothingEnabled = true;
    this.cropCtx.imageSmoothingQuality = "high";
  }

  reset(): void {
    this.frameIndex = -1;
    this.ringFrames.fill(null);
    this.ringKp.fill(null);
  }

  /* Safari hoards canvas backing stores until GC; zeroing the
     sizes releases them deterministically when capture stops. */
  dispose(): void {
    for (const c of this.ringFrames) {
      if (c) {
        c.width = 0;
        c.height = 0;
      }
    }
    this.reset();
    this.cropCanvas.width = 0;
    this.cropCanvas.height = 0;
  }

  push(
    source: CanvasImageSource,
    width: number,
    height: number,
    kp: Keypoints4 | null,
  ): CropResult {
    this.frameIndex += 1;
    const slot = this.frameIndex % RING;

    let canvas = this.ringFrames[slot];
    if (!canvas || canvas.width !== width || canvas.height !== height) {
      canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      this.ringFrames[slot] = canvas;
    }
    canvas.getContext("2d")!.drawImage(source, 0, 0, width, height);
    this.ringKp[slot] = kp;

    if (this.frameIndex < HALF_WINDOW) {
      return { gray: null, pending: this.frameIndex + 1 };
    }
    return {
      gray: this.cropDelayedFrame(this.frameIndex - HALF_WINDOW),
      pending: HALF_WINDOW,
    };
  }

  private cropDelayedFrame(c: number): Uint8Array | null {
    const margin = Math.min(HALF_WINDOW, c);
    const window: (Keypoints4 | null)[] = [];
    for (let i = c - margin; i <= c + margin; i++) {
      window.push(this.ringKp[i % RING]);
    }
    const filled = interpolateWindow(window);
    const centerKp = filled?.[margin] ?? null;
    const frameCanvas = this.ringFrames[c % RING];
    if (!filled || !centerKp || !frameCanvas) return null;

    const smoothed = smoothKeypoints(filled, centerKp);
    const sim = estimateSimilarity(smoothed, STABLE_REFERENCE);
    const mouth = applySimilarity(sim, smoothed[3]);
    /* The reference pipeline rejects frames whose aligned mouth
       lands far off center (cut_patch's bias check); a frame
       that misaligned would decode to confident gibberish. */
    const center = ALIGNED_SIZE / 2;
    const bias = CROP_SIZE / 2 + 5;
    if (Math.abs(mouth.x - center) > bias || Math.abs(mouth.y - center) > bias) {
      return null;
    }
    const origin = cropOrigin(mouth);

    const ctx = this.cropCtx;
    setCropTransform(ctx, sim, origin);
    ctx.drawImage(frameCanvas, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const rgba = ctx.getImageData(0, 0, CROP_SIZE, CROP_SIZE).data;
    rgbaToGray(rgba, this.gray);
    return this.gray.slice();
  }
}

/* Fill missing keypoints inside the window by linear
   interpolation between the nearest detected neighbors, padding
   the edges, like interpolate_landmarks does across a clip.
   Returns null if the window has no detections at all. */
export function interpolateWindow(
  window: (Keypoints4 | null)[],
): Keypoints4[] | null {
  const n = window.length;
  const validIdx = [];
  for (let i = 0; i < n; i++) if (window[i]) validIdx.push(i);
  if (validIdx.length === 0) return null;

  const out: Keypoints4[] = new Array(n);
  for (const i of validIdx) out[i] = window[i]!;

  for (let v = 1; v < validIdx.length; v++) {
    const a = validIdx[v - 1];
    const b = validIdx[v];
    for (let i = a + 1; i < b; i++) {
      const t = (i - a) / (b - a);
      out[i] = out[a].map((p, k) => ({
        x: p.x + t * (out[b][k].x - p.x),
        y: p.y + t * (out[b][k].y - p.y),
      })) as Keypoints4;
    }
  }
  for (let i = 0; i < validIdx[0]; i++) out[i] = out[validIdx[0]];
  for (let i = validIdx[validIdx.length - 1] + 1; i < n; i++) {
    out[i] = out[validIdx[validIdx.length - 1]];
  }
  return out;
}
