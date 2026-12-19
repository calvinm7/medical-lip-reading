import { describe, expect, it } from "vitest";
import {
  ALIGNED_SIZE,
  CROP_SIZE,
  STABLE_REFERENCE,
  applySimilarity,
  cropOrigin,
  estimateSimilarity,
  rgbaToGray,
  smoothKeypoints,
  type Keypoints4,
  type Pt,
} from "./geometry";
import { interpolateWindow } from "./cropper";

const kp = (pts: [number, number][]): Keypoints4 =>
  pts.map(([x, y]) => ({ x, y })) as Keypoints4;

describe("estimateSimilarity", () => {
  it("recovers an exact rotation, scale, and translation", () => {
    const theta = 0.3;
    const s = 1.7;
    const tx = 40;
    const ty = -12;
    const src = kp([
      [100, 90],
      [160, 92],
      [130, 140],
      [131, 160],
    ]);
    const dst = src.map((p) => ({
      x: s * (Math.cos(theta) * p.x - Math.sin(theta) * p.y) + tx,
      y: s * (Math.sin(theta) * p.x + Math.cos(theta) * p.y) + ty,
    }));
    const t = estimateSimilarity(src, dst);
    for (let i = 0; i < 4; i++) {
      const mapped = applySimilarity(t, src[i]);
      expect(mapped.x).toBeCloseTo(dst[i].x, 8);
      expect(mapped.y).toBeCloseTo(dst[i].y, 8);
    }
    /* a = s cos(theta), b = s sin(theta) */
    expect(t.a).toBeCloseTo(s * Math.cos(theta), 8);
    expect(t.b).toBeCloseTo(s * Math.sin(theta), 8);
  });

  it("is the identity for identical point sets", () => {
    const t = estimateSimilarity(STABLE_REFERENCE, STABLE_REFERENCE);
    expect(t.a).toBeCloseTo(1, 10);
    expect(t.b).toBeCloseTo(0, 10);
    expect(t.tx).toBeCloseTo(0, 8);
    expect(t.ty).toBeCloseTo(0, 8);
  });

  it("maps a realistic face onto the reference mouth region", () => {
    /* Keypoints roughly like a face filling a 720p frame. */
    const src = kp([
      [500, 300],
      [700, 305],
      [600, 430],
      [602, 500],
    ]);
    const t = estimateSimilarity(src, STABLE_REFERENCE);
    const mouth = applySimilarity(t, src[3]);
    /* The aligned mouth must land near the reference mouth. */
    expect(Math.abs(mouth.x - STABLE_REFERENCE[3].x)).toBeLessThan(15);
    expect(Math.abs(mouth.y - STABLE_REFERENCE[3].y)).toBeLessThan(15);
  });
});

describe("smoothKeypoints", () => {
  it("averages shape but re-anchors to the current centroid", () => {
    const a = kp([
      [0, 0],
      [10, 0],
      [5, 5],
      [5, 8],
    ]);
    /* Same shape, translated far away: translation must follow
       the current frame, not the window mean. */
    const b = kp(
      a.map(({ x, y }) => [x + 100, y + 40]) as [number, number][],
    );
    const sm = smoothKeypoints([a, b], b);
    const centroid = (pts: Pt[]) => ({
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    });
    expect(centroid(sm).x).toBeCloseTo(centroid(b).x, 8);
    expect(centroid(sm).y).toBeCloseTo(centroid(b).y, 8);
  });
});

describe("cropOrigin", () => {
  it("centers a 96 box on the mouth and rounds like the reference", () => {
    expect(cropOrigin({ x: 129.3, y: 157.8 })).toEqual({ x: 81, y: 110 });
  });

  it("clamps so the box never leaves the aligned frame", () => {
    expect(cropOrigin({ x: 3, y: 3 })).toEqual({ x: 0, y: 0 });
    expect(cropOrigin({ x: 255, y: 255 })).toEqual({
      x: ALIGNED_SIZE - CROP_SIZE,
      y: ALIGNED_SIZE - CROP_SIZE,
    });
  });
});

describe("rgbaToGray", () => {
  it("uses Rec.601 weights with rounding", () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]);
    const out = new Uint8Array(2);
    rgbaToGray(rgba, out);
    expect(out[0]).toBe(Math.round(0.299 * 255));
    expect(out[1]).toBe(Math.round(0.587 * 255));
  });
});

describe("interpolateWindow", () => {
  const at = (x: number): Keypoints4 =>
    kp([
      [x, 0],
      [x + 10, 0],
      [x + 5, 5],
      [x + 5, 8],
    ]);

  it("fills gaps linearly between detections", () => {
    const out = interpolateWindow([at(0), null, null, at(30)]);
    expect(out).not.toBeNull();
    expect(out![1][0].x).toBeCloseTo(10, 8);
    expect(out![2][0].x).toBeCloseTo(20, 8);
  });

  it("pads the edges with the nearest detection", () => {
    const out = interpolateWindow([null, at(10), null]);
    expect(out![0][0].x).toBe(10);
    expect(out![2][0].x).toBe(10);
  });

  it("returns null when nothing was detected", () => {
    expect(interpolateWindow([null, null])).toBeNull();
  });
});
