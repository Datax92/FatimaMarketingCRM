"use client";

/**
 * Shared look for the Work screens — invoices, reminders, payment plans and
 * the day sheet (2026-12-04). Inline-styled on the shell's own variables
 * (`fm-shell.css`), so it follows the theme and never depends on a Tailwind
 * arbitrary value the scanner might not have seen.
 */

import type { CSSProperties, ReactNode } from "react";

export const W = {
  ink: "var(--ink)",
  ink2: "var(--ink-2)",
  ink3: "var(--ink-3)",
  brand: "var(--brand)",
  brand2: "var(--brand-2)",
  brandWash: "var(--brand-wash)",
  brandEdge: "var(--brand-edge)",
  rule: "var(--rule)",
  rule2: "var(--rule-2)",
  card: "var(--card)",
  paper: "var(--paper)",
  paper2: "var(--paper-2)",
  bad: "var(--bad)",
  badWash: "var(--bad-wash)",
  badEdge: "var(--bad-edge)",
  warn: "var(--warn)",
  warnWash: "var(--warn-wash)",
  good: "var(--good)",
} as const;

export const rupees = (n: number | null | undefined) => `Rs ${Math.round(Number(n) || 0).toLocaleString("en-PK")}`;

export function WorkPage({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 1280, margin: "0 auto", width: "100%" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: W.ink, letterSpacing: -0.4 }}>{title}</h1>
          {subtitle && <p style={{ margin: "4px 0 0", fontSize: 13, color: W.ink3 }}>{subtitle}</p>}
        </div>
        {actions && <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ children, style, pad = 18 }: { children: ReactNode; style?: CSSProperties; pad?: number }) {
  return (
    <div
      style={{
        background: W.card,
        border: `1px solid ${W.rule}`,
        borderRadius: 16,
        padding: pad,
        boxShadow: "0 1px 2px rgba(15,40,38,0.04)",
        minWidth: 0,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

type Tone = "brand" | "plain" | "danger" | "ghost";

export function Btn({
  children,
  onClick,
  tone = "plain",
  disabled,
  type = "button",
  small,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: Tone;
  disabled?: boolean;
  type?: "button" | "submit";
  small?: boolean;
  title?: string;
}) {
  const tones: Record<Tone, CSSProperties> = {
    brand: { background: W.brand, color: "#fff", border: `1px solid ${W.brand}` },
    plain: { background: W.card, color: W.ink, border: `1px solid ${W.rule2}` },
    danger: { background: W.badWash, color: W.bad, border: `1px solid ${W.badEdge}` },
    ghost: { background: "transparent", color: W.brand, border: "1px solid transparent" },
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      style={{
        ...tones[tone],
        borderRadius: 10,
        padding: small ? "5px 10px" : "8px 14px",
        fontSize: small ? 12.5 : 13.5,
        fontWeight: 600,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.55 : 1,
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

/** 16px so iOS Safari never zooms on focus. */
export const inputStyle: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  border: `1px solid ${W.rule2}`,
  borderRadius: 10,
  padding: "9px 11px",
  fontSize: 16,
  color: W.ink,
  background: W.card,
  outline: "none",
  minWidth: 0,
};

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: W.ink2 }}>{label}</span>
      {children}
      {hint && <span style={{ fontSize: 11.5, color: W.ink3 }}>{hint}</span>}
    </label>
  );
}

export function Notice({ tone = "info", children, onClose }: { tone?: "info" | "error"; children: ReactNode; onClose?: () => void }) {
  const error = tone === "error";
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 10,
        alignItems: "flex-start",
        borderRadius: 12,
        padding: "10px 13px",
        fontSize: 13,
        background: error ? W.badWash : W.brandWash,
        color: error ? W.bad : W.brand,
        border: `1px solid ${error ? W.badEdge : W.brandEdge}`,
      }}
    >
      <span>{children}</span>
      {onClose && (
        <button onClick={onClose} style={{ background: "none", border: 0, color: "inherit", textDecoration: "underline", cursor: "pointer", fontSize: 12 }}>
          Dismiss
        </button>
      )}
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "good" | "bad" | "warn" }) {
  const color = tone === "good" ? W.good : tone === "bad" ? W.bad : tone === "warn" ? W.warn : W.ink;
  return (
    <Panel pad={14}>
      <div style={{ fontSize: 11.5, fontWeight: 600, color: W.ink3, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color, marginTop: 4 }}>{value}</div>
    </Panel>
  );
}

export function Pill({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "good" | "bad" | "warn" | "brand" }) {
  const map = {
    plain: { bg: W.paper2, fg: W.ink2 },
    good: { bg: W.brandWash, fg: W.good },
    bad: { bg: W.badWash, fg: W.bad },
    warn: { bg: W.warnWash, fg: W.warn },
    brand: { bg: W.brandWash, fg: W.brand },
  }[tone];
  return (
    <span style={{ background: map.bg, color: map.fg, borderRadius: 999, padding: "2px 9px", fontSize: 11.5, fontWeight: 600, whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div style={{ border: `1px dashed ${W.rule2}`, borderRadius: 14, padding: "28px 16px", textAlign: "center", fontSize: 13, color: W.ink3 }}>
      {children}
    </div>
  );
}

/** Today in Karachi, `YYYY-MM-DD`. Called from event handlers or state initialisers, never in render. */
export const todayKarachi = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
