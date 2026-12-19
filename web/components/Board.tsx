"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CATEGORIES,
  PAIN_LABEL,
  PAIN_PLACES,
  PAIN_PROMPT,
  PAIN_WHERE,
  QUICK,
  TYPE_LABEL,
  painFace,
  painSentence,
  type BodyPlace,
} from "@/lib/board";
import type { Lang } from "@/lib/i18n";

/* The digitized bedside board. Root fits one screen: yes/no,
   smart suggestions, six categories. Any sentence is at most two
   taps away (pain: level, then place), everything tapped is
   spoken aloud, and every control carries a pictogram because a
   sick patient scans pictures faster than words. */

type View =
  | { kind: "root" }
  | { kind: "pain-level" }
  | { kind: "pain-place"; level: number }
  | { kind: "category"; id: string }
  | { kind: "type" };

const card = {
  background: "var(--surface)",
  border: "1px solid var(--hairline)",
  borderRadius: "var(--radius-md)",
  boxShadow: "var(--shadow-sm)",
} as const;

/* A small body silhouette with the sore place highlighted, the
   way paper pain charts mark the body. */
function BodySpot({ spot }: { spot: BodyPlace["spot"] }) {
  const all = spot === "all";
  const partColor = all ? "var(--accent)" : "var(--hairline-strong)";
  return (
    <svg width="32" height="40" viewBox="0 0 32 40" aria-hidden className="shrink-0">
      <circle cx="16" cy="5" r="4" fill={partColor} />
      <rect x="10" y="10" width="12" height="14" rx="4" fill={partColor} />
      <rect x="5.5" y="11" width="3.5" height="10" rx="1.75" fill={partColor} />
      <rect x="23" y="11" width="3.5" height="10" rx="1.75" fill={partColor} />
      <rect x="10.5" y="25" width="4.5" height="13" rx="2.25" fill={partColor} />
      <rect x="17" y="25" width="4.5" height="13" rx="2.25" fill={partColor} />
      {!all && spot && (
        <circle cx={spot.x} cy={spot.y} r="4.5" fill="var(--accent)" />
      )}
    </svg>
  );
}

export default function Board({
  lang,
  recent,
  backLabel,
  suggestedLabel,
  typeHereLabel,
  sayLabel,
  onSay,
}: {
  lang: Lang;
  recent: string[];
  backLabel: string;
  suggestedLabel: string;
  typeHereLabel: string;
  sayLabel: string;
  onSay: (text: string) => void;
}) {
  const [view, setView] = useState<View>({ kind: "root" });
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [completions, setCompletions] = useState<string[]>([]);
  const [lastSaid, setLastSaid] = useState("");
  const typeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recentRef = useRef(recent);
  useEffect(() => {
    recentRef.current = recent;
  }, [recent]);

  const refreshSuggestions = useCallback(async () => {
    try {
      const res = await fetch("/api/suggest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: "next",
          lang,
          recent: [...recentRef.current].reverse(),
        }),
      });
      const data = await res.json();
      if (Array.isArray(data.suggestions)) setSuggestions(data.suggestions);
    } catch {
      /* the static board still works */
    }
  }, [lang]);

  useEffect(() => {
    void refreshSuggestions();
  }, [refreshSuggestions]);

  const say = useCallback(
    (text: string) => {
      onSay(stripLeadingEmoji(text));
      setLastSaid(text);
      setView({ kind: "root" });
      setTyped("");
      setCompletions([]);
      void refreshSuggestions();
    },
    [onSay, refreshSuggestions],
  );

  const onTyping = useCallback(
    (value: string) => {
      setTyped(value);
      if (typeTimer.current) clearTimeout(typeTimer.current);
      if (value.trim().length < 2) {
        setCompletions([]);
        return;
      }
      typeTimer.current = setTimeout(async () => {
        try {
          const res = await fetch("/api/suggest", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ mode: "complete", lang, typed: value }),
          });
          const data = await res.json();
          if (Array.isArray(data.suggestions)) setCompletions(data.suggestions);
        } catch {
          setCompletions([]);
        }
      }, 400);
    },
    [lang],
  );

  const Back = (
    <button
      onClick={() => setView({ kind: "root" })}
      className="mb-3 flex h-[44px] items-center gap-1 pr-4 text-[15px] font-medium"
      style={{ color: "var(--ink-2)" }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M15 5l-7 7 7 7"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {backLabel}
    </button>
  );

  if (view.kind === "pain-level") {
    return (
      <div className="pt-3">
        {Back}
        <p className="pb-3 text-[17px] font-semibold" style={{ color: "var(--ink)" }}>
          {PAIN_PROMPT[lang]}
        </p>
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: 11 }, (_, n) => (
            <button
              key={n}
              onClick={() => setView({ kind: "pain-place", level: n })}
              className="flex h-[68px] flex-col items-center justify-center"
              style={{ ...card, color: "var(--ink)" }}
            >
              <span className="text-[22px] leading-none" aria-hidden>
                {painFace(n)}
              </span>
              <span className="pt-1 text-[17px] font-semibold leading-none">{n}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (view.kind === "pain-place") {
    return (
      <div className="pt-3">
        {Back}
        <p className="pb-3 text-[17px] font-semibold" style={{ color: "var(--ink)" }}>
          {PAIN_WHERE[lang]}
        </p>
        <div className="grid grid-cols-2 gap-2 pb-6">
          {PAIN_PLACES.map((p) => (
            <button
              key={p.en}
              onClick={() => say(painSentence(view.level, p, lang))}
              className="flex min-h-[64px] items-center gap-3 px-3 text-left text-[16px]"
              style={{ ...card, color: "var(--ink)" }}
            >
              <BodySpot spot={p.spot} />
              {p[lang]}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (view.kind === "category") {
    const cat = CATEGORIES.find((c) => c.id === view.id)!;
    return (
      <div className="pt-3">
        {Back}
        <p className="pb-3 text-[17px] font-semibold" style={{ color: "var(--ink)" }}>
          {cat.label.icon} {cat.label[lang]}
        </p>
        <div className="flex flex-col gap-2 pb-6">
          {cat.items.map((item) => (
            <button
              key={item.en}
              onClick={() => say(item[lang])}
              className="flex min-h-[56px] items-center gap-3 px-4 text-left text-[18px]"
              style={{ ...card, color: "var(--ink)" }}
            >
              <span className="w-[34px] shrink-0 text-center text-[26px] leading-none" aria-hidden>
                {item.icon}
              </span>
              {item[lang]}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (view.kind === "type") {
    return (
      <div className="pt-3">
        {Back}
        <input
          autoFocus
          value={typed}
          onChange={(e) => onTyping(e.target.value)}
          placeholder={typeHereLabel}
          className="h-[56px] w-full px-4 text-[18px]"
          style={{ ...card, color: "var(--ink)" }}
        />
        <div className="flex flex-col gap-2 pt-3">
          {completions.map((c) => (
            <button
              key={c}
              onClick={() => say(c)}
              className="min-h-[52px] px-4 text-left text-[17px]"
              style={{ ...card, color: "var(--ink-2)" }}
            >
              {c}
            </button>
          ))}
        </div>
        <button
          onClick={() => typed.trim() && say(typed.trim())}
          disabled={!typed.trim()}
          className="mt-4 h-[56px] w-full text-[17px] font-semibold"
          style={{
            background: "var(--accent)",
            color: "var(--on-accent)",
            borderRadius: "var(--radius-pill)",
            opacity: typed.trim() ? 1 : 0.5,
          }}
        >
          {sayLabel}
        </button>
      </div>
    );
  }

  /* root */
  return (
    <div className="pt-3 pb-6">
      {lastSaid && (
        <button
          onClick={() => onSay(stripLeadingEmoji(lastSaid))}
          className="mb-3 flex min-h-[44px] w-full items-center gap-2 px-4 py-2 text-left"
          style={{
            background: "var(--accent-soft)",
            borderRadius: "var(--radius-md)",
            color: "var(--ink)",
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" fill="currentColor" />
            <path
              d="M15.5 8.5a5 5 0 0 1 0 7"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <span className="text-[16px]">{lastSaid}</span>
        </button>
      )}

      <div className="grid grid-cols-2 gap-2">
        {QUICK.map((q) => (
          <button
            key={q.en}
            onClick={() => say(q[lang])}
            className="flex h-[64px] items-center justify-center gap-2"
            style={{ ...card, color: "var(--ink)" }}
          >
            <span className="text-[26px] leading-none" aria-hidden>
              {q.icon}
            </span>
            <span className="text-[24px] font-semibold">{q[lang]}</span>
          </button>
        ))}
      </div>

      {suggestions.length > 0 && (
        <>
          <p
            className="pb-2 pt-4 text-[12px] font-medium uppercase tracking-[0.04em]"
            style={{ color: "var(--muted)" }}
          >
            {suggestedLabel}
          </p>
          <div className="flex flex-col gap-2">
            {suggestions.map((s) => (
              <button
                key={s}
                onClick={() => say(s)}
                className="min-h-[52px] px-4 text-left text-[17px]"
                style={{ ...card, color: "var(--ink)" }}
              >
                {s}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="grid grid-cols-2 gap-2 pt-4">
        {[PAIN_LABEL, ...CATEGORIES.map((c) => c.label), TYPE_LABEL].map(
          (label, i) => {
            const onClick =
              i === 0
                ? () => setView({ kind: "pain-level" })
                : i <= CATEGORIES.length
                  ? () => setView({ kind: "category", id: CATEGORIES[i - 1].id })
                  : () => setView({ kind: "type" });
            return (
              <button
                key={label.en}
                onClick={onClick}
                className="flex h-[76px] flex-col items-center justify-center gap-1 px-2"
                style={{ ...card, color: "var(--ink)" }}
              >
                <span className="text-[26px] leading-none" aria-hidden>
                  {label.icon}
                </span>
                <span className="text-[15px] font-semibold">{label[lang]}</span>
              </button>
            );
          },
        )}
      </div>
    </div>
  );
}

/* LLM suggestions arrive with a leading pictogram for the button;
   the spoken sentence and transcript must not include it. */
function stripLeadingEmoji(s: string): string {
  return s.replace(/^[^\p{L}\p{N}¿¡"']+\s*/u, "");
}
