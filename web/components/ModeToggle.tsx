"use client";

/* Camera on the left, board on the right: the fallback is always
   one tap away, prominent enough for a tired patient to find. */
export type Mode = "camera" | "board";

export default function ModeToggle({
  value,
  onChange,
  labels,
}: {
  value: Mode;
  onChange: (m: Mode) => void;
  labels: Record<Mode, string>;
}) {
  return (
    <div
      role="tablist"
      className="flex w-full p-[2px]"
      style={{
        background: "var(--surface-2)",
        border: "1px solid var(--hairline)",
        borderRadius: "var(--radius-pill)",
      }}
    >
      {(["camera", "board"] as const).map((m) => {
        const active = value === m;
        return (
          <button
            key={m}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(m)}
            className="h-[44px] flex-1 text-[14px] font-semibold transition-colors"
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
            {labels[m]}
          </button>
        );
      })}
    </div>
  );
}
