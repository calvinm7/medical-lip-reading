"use client";

/* The one control that matters: reading happens only while this
   is held, walkie-talkie style. Sized for a gloved thumb, and
   pointer capture keeps the hold alive through small slips. */
export default function HoldButton({
  label,
  held,
  disabled,
  onHoldStart,
  onHoldEnd,
}: {
  label: string;
  held: boolean;
  disabled: boolean;
  onHoldStart: () => void;
  onHoldEnd: () => void;
}) {
  return (
    <button
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        onHoldStart();
      }}
      onPointerUp={onHoldEnd}
      onPointerCancel={onHoldEnd}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) onHoldStart();
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") onHoldEnd();
      }}
      onContextMenu={(e) => e.preventDefault()}
      className="flex h-[60px] w-full items-center justify-center gap-2 text-[16px] font-semibold transition-colors select-none"
      style={{
        background: held ? "var(--accent)" : "var(--surface)",
        color: held ? "var(--on-accent)" : "var(--ink)",
        border: held
          ? "1px solid transparent"
          : "1px solid var(--hairline-strong)",
        borderRadius: "var(--radius-pill)",
        boxShadow: held ? "var(--shadow-md)" : "var(--shadow-sm)",
        touchAction: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {label}
    </button>
  );
}
