import { FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision";
import type { Keypoints4 } from "./geometry";

/* BlazeFace short-range via MediaPipe Tasks, the same detector
   family and keypoint semantics as the reference pipeline. All
   assets are served from this app's own origin: no CDN. The GPU
   delegate has a history of iOS Safari failures, so creation
   falls back to CPU, where BlazeFace is still real-time. */
export async function createFaceDetector(): Promise<FaceDetector> {
  const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  const options = (delegate: "GPU" | "CPU") => ({
    baseOptions: {
      modelAssetPath: "/models/blaze_face_short_range.tflite",
      delegate,
    },
    runningMode: "VIDEO" as const,
    minDetectionConfidence: 0.5,
  });
  try {
    return await FaceDetector.createFromOptions(fileset, options("GPU"));
  } catch {
    return await FaceDetector.createFromOptions(fileset, options("CPU"));
  }
}

/* Keypoints 0..3 (right eye, left eye, nose tip, mouth center) of
   the largest detected face, in truncated pixel coordinates,
   matching the reference detector's int() cast. */
export function detectKeypoints(
  detector: FaceDetector,
  video: HTMLVideoElement,
  timestampMs: number,
): Keypoints4 | null {
  const result = detector.detectForVideo(video, timestampMs);
  if (result.detections.length === 0) return null;

  let best = result.detections[0];
  let bestSize = -1;
  for (const d of result.detections) {
    const bb = d.boundingBox;
    const size = (bb?.width ?? 0) + (bb?.height ?? 0);
    if (size > bestSize) {
      bestSize = size;
      best = d;
    }
  }
  const kps = best.keypoints;
  if (!kps || kps.length < 4) return null;
  const w = video.videoWidth;
  const h = video.videoHeight;
  return [0, 1, 2, 3].map((i) => ({
    x: Math.trunc(kps[i].x * w),
    y: Math.trunc(kps[i].y * h),
  })) as Keypoints4;
}
