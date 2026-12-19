"use client";

import { PHRASES, type PhraseCategory } from "@/lib/phrases";
import type { Lang } from "@/lib/i18n";

/* The phrase bank as a bedside board: these are the phrases the
   recognizer is strongest at, and tapping one speaks it so the
   clinician can confirm with the patient. Primary text is the
   patient's language; the clinician's language rides below when
   they differ. */
export default function PhrasesSheet({
  open,
  title,
  hint,
  closeLabel,
  patientLang,
  uiLang,
  categoryLabels,
  onSpeak,
  onClose,
}: {
  open: boolean;
  title: string;
  hint: string;
  closeLabel: string;
  patientLang: Lang;
  uiLang: Lang;
  categoryLabels: Record<PhraseCategory, string>;
  onSpeak: (text: string) => void;
  onClose: () => void;
}) {
  if (!open) return null;

  const order: PhraseCategory[] = [
    "pain",
    "breathing",
    "suction",
    "needs",
    "comfort",
    "people",
    "feelings",
    "questions",
    "yes-no",
    "other",
  ];

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col"
      style={{ background: "var(--canvas)" }}
    >
      <header
        className="flex items-center justify-between pl-4 pr-2"
        style={{
          paddingTop: "calc(var(--safe-top) + 6px)",
          paddingBottom: 6,
          borderBottom: "1px solid var(--hairline)",
        }}
      >
        <div className="min-w-0">
          <p
            className="text-[15px] font-semibold tracking-[-0.01em]"
            style={{ color: "var(--ink)" }}
          >
            {title}
          </p>
          <p className="text-[12px]" style={{ color: "var(--muted)" }}>
            {hint}
          </p>
        </div>
        <button
          onClick={onClose}
          className="h-[44px] shrink-0 px-4 text-[14px] font-medium"
          style={{
            color: "var(--ink-2)",
            borderRadius: "var(--radius-pill)",
          }}
        >
          {closeLabel}
        </button>
      </header>

      <div
        className="min-h-0 flex-1 overflow-y-auto px-4"
        style={{ paddingBottom: "calc(var(--safe-bottom) + 16px)" }}
      >
        {order.map((cat) => {
          const items = PHRASES.filter((p) => p.category === cat);
          if (items.length === 0) return null;
          return (
            <section key={cat} className="pt-4">
              <p
                className="pb-2 text-[12px] font-medium uppercase tracking-[0.04em]"
                style={{ color: "var(--muted)" }}
              >
                {categoryLabels[cat]}
              </p>
              <div className="flex flex-col gap-1.5">
                {items.map((p) => (
                  <button
                    key={p.en}
                    onClick={() => onSpeak(p[patientLang])}
                    className="min-h-[44px] px-4 py-2.5 text-left"
                    style={{
                      background: "var(--surface)",
                      border: "1px solid var(--hairline)",
                      borderRadius: "var(--radius-md)",
                      boxShadow: "var(--shadow-sm)",
                    }}
                  >
                    <span
                      className="block text-[15px]"
                      style={{ color: "var(--ink)" }}
                    >
                      {p[patientLang]}
                    </span>
                    {uiLang !== patientLang && (
                      <span
                        className="block text-[12px]"
                        style={{ color: "var(--muted)" }}
                      >
                        {p[uiLang]}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
