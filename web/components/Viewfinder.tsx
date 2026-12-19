"use client";

import type { RefObject } from "react";
import type { CaptureState } from "@/lib/capture/types";

/* The camera surface: the one full-bleed dark element in the app.
   The capture state appears exactly once, as a small dot plus one
   word on a scrim chip. Nothing else is drawn over the video
   except the mouth framing guide. */
export default function Viewfinder({
  videoRef,
  started,
  starting,
  state,
  statusLabel,
  error,
  mirrored,
  flipLabel,
  onFlip,
  onStart,
  startLabel,
  hint,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  started: boolean;
  starting: boolean;
  state: CaptureState;
  statusLabel: string;
  error: string | null;
  mirrored: boolean;
  flipLabel: string;
  onFlip: () => void;
  onStart: () => void;
  startLabel: string;
  hint: string;
}) {
  const live = state !== "searching";
  return (
    <div
      className="relative w-full overflow-hidden"
      style={{
        background: "var(--video-bg)",
        /* Imperceptible in light mode; in the dark theme this is
           what keeps the video surface readable against the
           near-black canvas. */
        border: "1px solid var(--hairline)",
        borderRadius: "var(--radius-lg)",
        boxShadow: "var(--shadow-md)",
        height: "min(42vh, 380px)",
        minHeight: 240,
      }}
    >
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="h-full w-full object-cover"
        style={{
          display: started ? undefined : "none",
          /* The front camera previews mirrored, like every selfie
             view; the model still sees the unmirrored frames. */
          transform: mirrored ? "scaleX(-1)" : undefined,
        }}
      />

      {started && !error && (
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-[56%] aspect-[2/1] w-[46%] -translate-x-1/2 -translate-y-1/2"
          style={{
            border: "1.5px solid var(--roi-guide)",
            borderRadius: "var(--radius-lg)",
          }}
        />
      )}

      {started && !error && (
        <button
          onClick={onFlip}
          aria-label={flipLabel}
          className="absolute right-3 top-3 flex h-[44px] w-[44px] items-center justify-center"
          style={{
            background: "var(--video-scrim)",
            borderRadius: "var(--radius-pill)",
            color: "var(--on-video)",
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M4 9a8 8 0 0 1 14-3.5M20 15a8 8 0 0 1-14 3.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path d="M18 2v4h-4M6 22v-4h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}

      {started && !error && (
        <div
          className="absolute bottom-3 left-3 flex items-center gap-2 pl-3 pr-3.5"
          style={{
            background: "var(--video-scrim)",
            borderRadius: "var(--radius-pill)",
            height: 28,
          }}
        >
          <span
            className="h-[7px] w-[7px] shrink-0"
            style={{
              borderRadius: "var(--radius-pill)",
              background: live ? "var(--state-live)" : "var(--on-video-muted)",
              animation:
                state === "reading"
                  ? "dotPulse 1.6s ease-in-out infinite"
                  : undefined,
            }}
          />
          <span
            className="text-[12px] font-medium"
            style={{ color: "var(--on-video)", fontFamily: "var(--font-meta)" }}
            aria-live="polite"
          >
            {statusLabel}
          </span>
        </div>
      )}

      {(!started || error) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-8">
          {error && (
            <p
              className="text-center text-[14px] leading-snug"
              style={{ color: "var(--on-video)" }}
            >
              {error}
            </p>
          )}
          <button
            onClick={onStart}
            disabled={starting}
            className="h-[44px] px-6 text-[15px] font-semibold"
            style={{
              background: "var(--accent)",
              borderRadius: "var(--radius-pill)",
              color: "var(--on-accent)",
              boxShadow: "var(--shadow-md)",
              opacity: starting ? 0.6 : 1,
            }}
          >
            {startLabel}
          </button>
          {!error && (
            <p
              className="text-center text-[13px]"
              style={{ color: "var(--on-video-muted)" }}
            >
              {hint}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
