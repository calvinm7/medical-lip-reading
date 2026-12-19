"use client";

import type { Lang } from "@/lib/i18n";

/* Patient language. Two options, always visible, one tap. */
export default function LangToggle({
  value,
  onChange,
  label,
  optionLabels,
}: {
  value: Lang;
  onChange: (l: Lang) => void;
  label: string;
  optionLabels: Record<Lang, string>;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex items-center p-[2px]"
      style={{
        background: "var(--surface-2)",
        borderRadius: "var(--radius-pill)",
        border: "1px solid var(--hairline)",
      }}
    >
      {(["en", "es"] as const).map((l) => {
        const active = value === l;
        return (
          <button
            key={l}
            role="radio"
            aria-checked={active}
            aria-label={optionLabels[l]}
            onClick={() => onChange(l)}
            className="h-[44px] min-w-[52px] px-3 text-[13px] font-semibold transition-colors"
            style={
              active
                ? {
                    background: "var(--surface)",
                    borderRadius: "var(--radius-pill)",
                    color: "var(--ink)",
                    boxShadow: "var(--shadow-sm)",
                  }
                : { borderRadius: "var(--radius-pill)", color: "var(--muted)" }
            }
          >
            {l.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
