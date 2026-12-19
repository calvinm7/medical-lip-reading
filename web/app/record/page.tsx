"use client";

/* Recording booth for fine-tuning data. Walks through the phrase
   bank while recording one continuous front-camera video; each
   phrase's on-screen window is logged, so the session comes out
   perfectly labeled with zero transcription work. Produces one
   video file plus a segments JSON per pass. Not linked from the
   app; used deliberately by the project owner. */

import { useEffect, useRef, useState } from "react";
import { PHRASES } from "@/lib/phrases";
import type { Lang } from "@/lib/i18n";

interface Segment {
  index: number;
  en: string;
  es: string;
  lang: Lang;
  startMs: number;
  endMs: number;
}

export default function RecordBooth() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const t0Ref = useRef(0);
  const shownAtRef = useRef(0);
  const segmentsRef = useRef<Segment[]>([]);

  const [lang, setLang] = useState<Lang>("es");
  const [phase, setPhase] = useState<"setup" | "running" | "done">("setup");
  const [idx, setIdx] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const v = videoRef.current;
    return () => {
      recorderRef.current?.stop();
      (v?.srcObject as MediaStream | null)
        ?.getTracks()
        .forEach((t) => t.stop());
    };
  }, []);

  async function begin() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
      });
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();

      const mime = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find(
        (m) => MediaRecorder.isTypeSupported(m),
      );
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      segmentsRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstart = () => {
        t0Ref.current = performance.now();
        shownAtRef.current = performance.now();
        setIdx(0);
        setPhase("running");
      };
      recorder.onstop = () => finish();
      recorderRef.current = recorder;
      recorder.start(1000);
    } catch {
      setError("Camera failed. Allow access and reload.");
    }
  }

  function logSegment(i: number) {
    const now = performance.now();
    segmentsRef.current.push({
      index: i,
      en: PHRASES[i].en,
      es: PHRASES[i].es,
      lang,
      startMs: Math.round(shownAtRef.current - t0Ref.current),
      endMs: Math.round(now - t0Ref.current),
    });
    shownAtRef.current = now;
  }

  function next(redo = false) {
    if (!redo) logSegment(idx);
    else shownAtRef.current = performance.now();
    if (!redo) {
      if (idx + 1 >= PHRASES.length) {
        recorderRef.current?.stop();
        return;
      }
      setIdx(idx + 1);
    }
  }

  function stopEarly() {
    logSegment(idx);
    recorderRef.current?.stop();
  }

  function finish() {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const mime = recorderRef.current?.mimeType ?? "video/webm";
    const ext = mime.includes("mp4") ? "mp4" : "webm";
    const videoBlob = new Blob(chunksRef.current, { type: mime });
    download(videoBlob, `session-${lang}-${stamp}.${ext}`);
    download(
      new Blob(
        [JSON.stringify({ lang, mime, segments: segmentsRef.current }, null, 2)],
        { type: "application/json" },
      ),
      `session-${lang}-${stamp}.json`,
    );
    (videoRef.current?.srcObject as MediaStream | null)
      ?.getTracks()
      .forEach((t) => t.stop());
    setPhase("done");
  }

  function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  const phrase = PHRASES[Math.min(idx, PHRASES.length - 1)];

  return (
    <div
      className="mx-auto flex h-dvh max-w-[520px] flex-col px-4"
      style={{ background: "var(--canvas)", color: "var(--ink)" }}
    >
      <header className="flex items-center justify-between py-3">
        <p className="text-[15px] font-semibold">Recording booth</p>
        {phase === "running" && (
          <p className="text-[13px]" style={{ color: "var(--muted)" }}>
            {idx + 1} / {PHRASES.length}
          </p>
        )}
      </header>

      <video
        ref={videoRef}
        muted
        playsInline
        className="w-full"
        style={{
          background: "var(--video-bg)",
          borderRadius: "var(--radius-lg)",
          height: 200,
          objectFit: "cover",
          transform: "scaleX(-1)",
        }}
      />

      {phase === "setup" && (
        <div className="flex flex-col gap-4 pt-6">
          <p className="text-[14px] leading-snug" style={{ color: "var(--ink-2)" }}>
            Sit facing a window or lamp, phone at arm&apos;s length. Each
            phrase appears on screen: mouth it slowly and silently, like
            the patient would, then tap Next. One pass takes about ten
            minutes. Repeat the whole pass 3 to 5 times across days for
            best results.
          </p>
          <div className="flex items-center gap-3">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as Lang)}
              className="h-[44px] rounded px-3"
              style={{ border: "1px solid var(--hairline-strong)", background: "var(--surface)" }}
            >
              <option value="es">Spanish phrases</option>
              <option value="en">English phrases</option>
            </select>
            <button
              onClick={begin}
              className="h-[44px] flex-1 text-[15px] font-semibold"
              style={{
                background: "var(--accent)",
                color: "var(--on-accent)",
                borderRadius: "var(--radius-pill)",
              }}
            >
              Start recording
            </button>
          </div>
          {error && (
            <p className="text-[13px]" style={{ color: "var(--danger)" }}>
              {error}
            </p>
          )}
        </div>
      )}

      {phase === "running" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-1 items-center justify-center px-2">
            <p className="text-center text-[34px] font-semibold leading-[1.2] tracking-[-0.015em]">
              {phrase[lang]}
            </p>
          </div>
          <div
            className="flex gap-2 pb-4"
            style={{ paddingBottom: "calc(var(--safe-bottom) + 16px)" }}
          >
            <button
              onClick={() => next(true)}
              className="h-[52px] px-5 text-[14px] font-medium"
              style={{
                border: "1px solid var(--hairline-strong)",
                borderRadius: "var(--radius-pill)",
                background: "var(--surface)",
              }}
            >
              Redo
            </button>
            <button
              onClick={() => next()}
              className="h-[52px] flex-1 text-[15px] font-semibold"
              style={{
                background: "var(--accent)",
                color: "var(--on-accent)",
                borderRadius: "var(--radius-pill)",
              }}
            >
              Next
            </button>
            <button
              onClick={stopEarly}
              className="h-[52px] px-5 text-[14px] font-medium"
              style={{
                border: "1px solid var(--hairline-strong)",
                borderRadius: "var(--radius-pill)",
                background: "var(--surface)",
                color: "var(--danger)",
              }}
            >
              Stop
            </button>
          </div>
        </div>
      )}

      {phase === "done" && (
        <div className="pt-6">
          <p className="text-[15px] font-semibold">Session saved.</p>
          <p className="mt-2 text-[14px] leading-snug" style={{ color: "var(--ink-2)" }}>
            Two files downloaded: the video and its segments JSON. Keep
            them together and reload this page for another pass.
          </p>
        </div>
      )}
    </div>
  );
}
