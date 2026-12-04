"use client";

/**
 * The reminder that comes to you: when a reminder's time arrives, a card
 * slides in wherever you are in the app, with Done, Later (in an hour) and
 * Open. Hiding it (×) only hides it for this browser session; it stays on the
 * Reminders page until it is marked done.
 *
 * Portalled to `document.body` — the shell's page transition makes every
 * un-portalled `position: fixed` element relative to the page instead.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { useIsMobile } from "@/hooks/useIsMobile";
import { dueMillis, useMyReminders } from "@/hooks/useWork";
import { setReminderDone, snoozeReminder } from "@/lib/workActions";
import { REMINDER_KIND_LABELS, karachiClock, reminderDayKey } from "@/lib/reminders";
import { Btn, W } from "./workChrome";

const HIDDEN_KEY = "fm.reminders.hidden";
const noop = () => () => {};

function readHidden(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(HIDDEN_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function ReminderPopup() {
  const { user, getIdToken } = useAuth();
  const { pending } = useMyReminders(user?.uid);
  const isMobile = useIsMobile();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const [now, setNow] = useState(() => Date.now());
  const [hidden, setHidden] = useState<string[]>(() => (typeof window === "undefined" ? [] : readHidden()));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);

  const due = useMemo(
    () => pending.filter((r) => dueMillis(r) <= now && !hidden.includes(r.id)),
    [pending, now, hidden]
  );

  if (!mounted || !user || due.length === 0) return null;
  const r = due[0];
  const dueMs = dueMillis(r);

  const hide = () => {
    const next = [...hidden, r.id];
    setHidden(next);
    try {
      sessionStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    } catch {
      /* private mode: hidden for this page only */
    }
  };
  const act = async (fn: (token: string) => Promise<{ ok: boolean }>) => {
    setBusy(true);
    const result = await fn(await getIdToken());
    setBusy(false);
    if (!result.ok) hide();
  };
  const later = () => {
    const at = Date.now() + 3_600_000;
    return act((t) => snoozeReminder(t, r.id, reminderDayKey(at), karachiClock(at)));
  };

  return createPortal(
    <div
      role="alertdialog"
      aria-label="Reminder"
      style={{
        position: "fixed",
        right: 16,
        // Above the phone's tab bar.
        bottom: isMobile ? "calc(86px + env(safe-area-inset-bottom))" : 20,
        zIndex: 90,
        width: "min(380px, calc(100vw - 32px))",
        background: W.card,
        border: `1px solid ${W.brandEdge}`,
        borderRadius: 16,
        boxShadow: "0 18px 40px rgba(15,40,38,0.22)",
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: W.brand, textTransform: "uppercase", letterSpacing: 0.5 }}>
          {REMINDER_KIND_LABELS[r.kind] ?? "Reminder"} · {reminderDayKey(dueMs)} {karachiClock(dueMs)}
          {due.length > 1 ? ` · ${due.length - 1} more` : ""}
        </span>
        <button
          onClick={hide}
          aria-label="Hide"
          style={{ background: "none", border: 0, fontSize: 18, lineHeight: 1, color: W.ink3, cursor: "pointer" }}
        >
          ×
        </button>
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, color: W.ink }}>{r.title}</div>
      {r.leadName && <div style={{ fontSize: 13, color: W.ink2 }}>Client: {r.leadName}</div>}
      {r.note && <div style={{ fontSize: 13, color: W.ink2, whiteSpace: "pre-wrap" }}>{r.note}</div>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <Btn small tone="brand" disabled={busy} onClick={() => act((t) => setReminderDone(t, r.id, true))}>
          Done
        </Btn>
        <Btn small disabled={busy} onClick={later}>
          In an hour
        </Btn>
        <Link href="/reminders" onClick={hide} style={{ fontSize: 12.5, color: W.brand, alignSelf: "center", fontWeight: 600 }}>
          All reminders
        </Link>
      </div>
    </div>,
    document.body
  );
}
