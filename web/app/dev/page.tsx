"use client";

/* Developer harness: runs the exact production capture pipeline
   (BlazeFace + MouthCropper) over a video file instead of the
   camera, so the browser pipeline can be validated and diffed
   against the Python reference without pointing a phone at
   anyone. Not linked from the app. */

import { useEffect, useRef, useState } from "react";
import { decodeUtterance } from "@/lib/capture/client";
import { MouthCropper } from "@/lib/capture/cropper";
import { createFaceDetector, detectKeypoints } from "@/lib/capture/detector";
import type { FaceDetector } from "@mediapipe/tasks-vision";
import { CROP_SIZE } from "@/lib/capture/geometry";
import type { Lang } from "@/lib/i18n";

const FPS = 25;

export default function DevHarness() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const detectorRef = useRef<FaceDetector | null>(null);
  const cropsRef = useRef<Uint8Array[]>([]);
  const [status, setStatus] = useState("pick a clip");
  const [crops, setCrops] = useState(0);
  const [faces, setFaces] = useState(0);
  const [lang, setLang] = useState<Lang>("en");
  const [result, setResult] = useState<string>("");
  const [running, setRunning] = useState(false);

  useEffect(() => {
    return () => detectorRef.current?.close();
  }, []);

  async function onFile(file: File) {
    setStatus("loading detector");
    detectorRef.current ??= await createFaceDetector();
    const video = videoRef.current!;
    video.src = URL.createObjectURL(file);
    await video.play().catch(() => {});
    video.pause();
    video.currentTime = 0;
    setStatus("ready, press run");
  }

  async function run() {
    const video = videoRef.current!;
    const detector = detectorRef.current!;
    if (!video.src || !detector) return;
    const cropper = new MouthCropper();
    cropsRef.current = [];
    setCrops(0);
    setFaces(0);
    setResult("");
    setRunning(true);
    setStatus("processing");

    let nextSample = 0;
    let lastTs = 0;
    let faceCount = 0;
    const preview = previewRef.current?.getContext("2d");

    await new Promise<void>((resolve) => {
      const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
        if (video.ended) return resolve();
        if (meta.mediaTime >= nextSample) {
          nextSample =
            meta.mediaTime > nextSample + 1 / FPS
              ? meta.mediaTime + 1 / FPS
              : nextSample + 1 / FPS;
          const ts = Math.max(Math.round(performance.now()), lastTs + 1);
          lastTs = ts;
          let kp = null;
          try {
            kp = detectKeypoints(detector, video, ts);
          } catch {
            kp = null;
          }
          if (kp) faceCount += 1;
          const { gray } = cropper.push(
            video,
            video.videoWidth,
            video.videoHeight,
            kp,
          );
          if (gray) {
            cropsRef.current.push(gray);
            if (preview) {
              const img = preview.createImageData(CROP_SIZE, CROP_SIZE);
              for (let i = 0; i < gray.length; i++) {
                img.data[i * 4] = gray[i];
                img.data[i * 4 + 1] = gray[i];
                img.data[i * 4 + 2] = gray[i];
                img.data[i * 4 + 3] = 255;
              }
              preview.putImageData(img, 0, 0);
            }
          }
          setCrops(cropsRef.current.length);
          setFaces(faceCount);
        }
        video.requestVideoFrameCallback(onFrame);
      };
      video.requestVideoFrameCallback(onFrame);
      video.onended = () => resolve();
      void video.play();
    });

    setRunning(false);
    setStatus(`done: ${cropsRef.current.length} crops`);
  }

  async function decode() {
    setStatus("decoding");
    try {
      const res = await decodeUtterance(cropsRef.current, lang, FPS);
      setResult(JSON.stringify(res, null, 2));
      setStatus("decoded");
    } catch (e) {
      setResult(String(e));
      setStatus("decode failed");
    }
  }

  function download() {
    const total = new Uint8Array(cropsRef.current.length * CROP_SIZE * CROP_SIZE);
    cropsRef.current.forEach((f, i) => total.set(f, i * CROP_SIZE * CROP_SIZE));
    const url = URL.createObjectURL(new Blob([total]));
    const a = document.createElement("a");
    a.href = url;
    a.download = `browser-crops-${cropsRef.current.length}x96x96.bin`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-[720px] p-6" style={{ color: "var(--ink)" }}>
      <h1 className="text-[18px] font-semibold">Pipeline harness</h1>
      <p className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>
        Runs the production capture pipeline over a file. {status}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input
          type="file"
          accept="video/*"
          onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
        />
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value as Lang)}
          className="h-[36px] rounded px-2"
          style={{ border: "1px solid var(--hairline-strong)" }}
        >
          <option value="en">en</option>
          <option value="es">es</option>
        </select>
        <button
          onClick={run}
          disabled={running}
          className="h-[36px] rounded px-4 text-[14px] font-medium"
          style={{ background: "var(--accent)", color: "var(--on-accent)" }}
        >
          Run
        </button>
        <button
          onClick={decode}
          disabled={running || crops === 0}
          className="h-[36px] rounded px-4 text-[14px]"
          style={{ border: "1px solid var(--hairline-strong)" }}
        >
          Decode
        </button>
        <button
          onClick={download}
          disabled={crops === 0}
          className="h-[36px] rounded px-4 text-[14px]"
          style={{ border: "1px solid var(--hairline-strong)" }}
        >
          Download crops
        </button>
      </div>
      <p className="mt-3 text-[13px]" style={{ color: "var(--ink-2)" }}>
        crops: {crops}, frames with a face: {faces}
      </p>
      <div className="mt-4 flex items-start gap-4">
        <video
          ref={videoRef}
          muted
          playsInline
          className="w-[360px] rounded"
          style={{ background: "var(--video-bg)" }}
        />
        <canvas
          ref={previewRef}
          width={CROP_SIZE}
          height={CROP_SIZE}
          className="rounded"
          style={{
            width: 192,
            height: 192,
            imageRendering: "pixelated",
            border: "1px solid var(--hairline-strong)",
          }}
        />
      </div>
      {result && (
        <pre
          className="mt-4 overflow-x-auto rounded p-3 text-[12px]"
          style={{ background: "var(--surface-2)" }}
        >
          {result}
        </pre>
      )}
    </div>
  );
}
