"use client";

import { useEffect, useRef, useState } from "react";

/* Overflow menu, popover idiom from the design primitives:
   closes on outside click and Escape, surface panel with a
   hairline border and the large ambient shadow. */

export function MenuItem({
  label,
  detail,
  danger,
  onClick,
}: {
  label: string;
  detail?: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex h-[44px] w-full items-center justify-between gap-4 px-4 text-left text-[14px]"
      style={{ color: danger ? "var(--danger)" : "var(--ink)" }}
    >
      <span>{label}</span>
      {detail && (
        <span className="text-[13px]" style={{ color: "var(--muted)" }}>
          {detail}
        </span>
      )}
    </button>
  );
}

export default function Menu({
  ariaLabel,
  children,
}: {
  ariaLabel: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className="flex h-[44px] w-[44px] items-center justify-center"
        style={{ borderRadius: "var(--radius-pill)", color: "var(--ink-2)" }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[48px] z-20 min-w-[224px] py-1"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--hairline)",
            borderRadius: "var(--radius-md)",
            boxShadow: "var(--shadow-lg)",
          }}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  );
}
