"use client";

/* Says out loud that the readings are scripted, for as long as
   they are. Shown only when the server reports demo mode, and
   built from the same pill as the language toggle beside it, so
   it reads as part of the header rather than an overlay. Tapping
   it opens About, which explains what is real and what is not. */
export default function DemoBadge({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="h-[44px] px-3 text-[13px] font-semibold"
      style={{
        background: "var(--surface-2)",
        border: "1px solid var(--hairline)",
        borderRadius: "var(--radius-pill)",
        color: "var(--ink-2)",
      }}
    >
      {label}
    </button>
  );
}
