"use client";

import type { Utterance } from "@/lib/capture/types";

function SpeakerIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" fill="currentColor" />
      <path
        d="M15.5 8.5a5 5 0 0 1 0 7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M18.5 6a9 9 0 0 1 0 12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* The reading surface. The newest utterance is the largest thing
   on screen; history shrinks into cards below it. An uncertain
   decode gets one line in the uncertain color and tappable
   alternates, never a banner. */
export default function Transcript({
  utterances,
  uncertainLabel,
  emptyLabel,
  speakLabel,
  timeLabel,
  onSpeak,
  onPickAlternate,
}: {
  utterances: Utterance[];
  uncertainLabel: string;
  emptyLabel: string;
  speakLabel: string;
  timeLabel: (at: number) => string;
  onSpeak: (u: Utterance) => void;
  onPickAlternate: (id: string, alt: string) => void;
}) {
  if (utterances.length === 0) {
    return (
      <p
        className="px-1 pt-10 text-center text-[14px]"
        style={{ color: "var(--muted)" }}
      >
        {emptyLabel}
      </p>
    );
  }

  const [hero, ...rest] = utterances;

  return (
    <div className="flex flex-col">
      <div key={hero.id} className="px-1 pb-4 pt-5" style={{ animation: "fadeUp 0.3s ease" }}>
        {hero.uncertain && (
          <p
            className="mb-1.5 text-[13px] font-medium"
            style={{ color: "var(--state-uncertain)" }}
          >
            {uncertainLabel}
          </p>
        )}
        <p
          className="text-[32px] font-semibold leading-[1.22] tracking-[-0.015em]"
          style={{ color: "var(--ink)", fontFamily: "var(--font-reading)" }}
        >
          {hero.text}
        </p>
        {hero.uncertain && (hero.alternates?.length ?? 0) > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {hero.alternates!.map((alt) => (
              <button
                key={alt}
                onClick={() => onPickAlternate(hero.id, alt)}
                className="min-h-[44px] px-4 py-2.5 text-left text-[14px] font-medium"
                style={{
                  background: "var(--surface-2)",
                  border: "1px solid var(--hairline-strong)",
                  borderRadius: "var(--radius-md)",
                  color: "var(--ink-2)",
                }}
              >
                {alt}
              </button>
            ))}
          </div>
        )}
        <div className="mt-2 flex items-center justify-between">
          <span
            className="text-[12px]"
            style={{ color: "var(--muted)", fontFamily: "var(--font-meta)" }}
          >
            {timeLabel(hero.at)}
          </span>
          <button
            onClick={() => onSpeak(hero)}
            className="flex h-[44px] items-center gap-1.5 px-4 text-[13px] font-medium"
            style={{
              background: "var(--surface)",
              borderRadius: "var(--radius-pill)",
              border: "1px solid var(--hairline)",
              color: "var(--ink-2)",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <SpeakerIcon size={16} />
            {speakLabel}
          </button>
        </div>
      </div>

      {rest.length > 0 && (
        <div className="flex flex-col gap-2 pb-8">
          {rest.map((u) => (
            <div
              key={u.id}
              className="flex items-center gap-2 py-2 pl-4 pr-2"
              style={{
                background: "var(--surface)",
                border: "1px solid var(--hairline)",
                borderRadius: "var(--radius-md)",
                boxShadow: "var(--shadow-sm)",
              }}
            >
              <div className="min-w-0 flex-1 py-1">
                <p
                  className="text-[16px] leading-snug"
                  style={{ color: "var(--ink)", fontFamily: "var(--font-reading)" }}
                >
                  {u.text}
                </p>
                <span
                  className="text-[12px]"
                  style={{ color: "var(--muted)", fontFamily: "var(--font-meta)" }}
                >
                  {timeLabel(u.at)}
                </span>
              </div>
              <button
                onClick={() => onSpeak(u)}
                aria-label={speakLabel}
                className="flex h-[44px] w-[44px] shrink-0 items-center justify-center"
                style={{ borderRadius: "var(--radius-pill)", color: "var(--muted)" }}
              >
                <SpeakerIcon />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
