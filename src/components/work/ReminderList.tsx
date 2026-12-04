"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { dueMillis, type ReminderRecord } from "@/hooks/useWork";
import { deleteReminder, setReminderDone, snoozeReminder } from "@/lib/workActions";
import { REMINDER_KIND_LABELS, karachiClock, reminderDayKey, reminderTiming } from "@/lib/reminders";
import { Btn, Empty, Pill, W, inputStyle } from "./workChrome";

const TIMING_LABEL = { OVERDUE: "Overdue", NOW: "Due now", TODAY: "Later today", UPCOMING: "Upcoming" } as const;
const TIMING_TONE = { OVERDUE: "bad", NOW: "warn", TODAY: "brand", UPCOMING: "plain" } as const;

function leadHref(role: string | null) {
  if (role === "admin") return "/admin/leads";
  if (role === "subadmin") return "/subadmin/leads";
  return "/employee/leads";
}

/** A list of reminders with Done / Move / Delete. `now` comes from the caller so render stays pure. */
export function ReminderList({
  reminders,
  now,
  done,
  onError,
}: {
  reminders: ReminderRecord[];
  now: number;
  done?: boolean;
  onError?: (text: string) => void;
}) {
  const { role, getIdToken } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [moving, setMoving] = useState<{ id: string; day: string; time: string } | null>(null);

  const run = async (id: string, fn: (token: string) => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(id);
    const result = await fn(await getIdToken());
    setBusy(null);
    if (!result.ok) onError?.(result.error ?? "That did not work.");
  };

  if (reminders.length === 0) return <Empty>{done ? "Nothing finished yet." : "No reminders waiting."}</Empty>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {reminders.map((r) => {
        const due = dueMillis(r);
        const timing = reminderTiming(due, now);
        return (
          <div
            key={r.id}
            style={{
              border: `1px solid ${W.rule}`,
              borderRadius: 12,
              padding: "11px 13px",
              background: done ? W.paper : W.card,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                <Pill tone={r.kind === "INSTALLMENT" ? "warn" : r.kind === "ARRIVAL" ? "brand" : "plain"}>{REMINDER_KIND_LABELS[r.kind] ?? "Reminder"}</Pill>
                {!done && <Pill tone={TIMING_TONE[timing]}>{TIMING_LABEL[timing]}</Pill>}
                <span style={{ fontSize: 12.5, color: W.ink3 }}>
                  {reminderDayKey(due)} · {karachiClock(due)}
                </span>
              </div>
              {r.createdByUid && r.createdByUid !== r.ownerUid && r.createdByName && (
                <span style={{ fontSize: 11.5, color: W.ink3 }}>Set by {r.createdByName}</span>
              )}
            </div>
            <div style={{ fontSize: 14, color: W.ink, fontWeight: 600, textDecoration: done ? "line-through" : "none" }}>{r.title}</div>
            {r.note && <div style={{ fontSize: 13, color: W.ink2, whiteSpace: "pre-wrap" }}>{r.note}</div>}
            {r.leadName && (
              <div style={{ fontSize: 12.5, color: W.ink2 }}>
                Client:{" "}
                {r.leadId ? (
                  <Link href={`${leadHref(role)}?lead=${r.leadId}`} style={{ color: W.brand, fontWeight: 600 }}>
                    {r.leadName}
                  </Link>
                ) : (
                  r.leadName
                )}
              </div>
            )}
            {moving?.id === r.id ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <input type="date" style={{ ...inputStyle, width: 170 }} value={moving.day} onChange={(e) => setMoving({ ...moving, day: e.target.value })} />
                <input type="time" style={{ ...inputStyle, width: 120 }} value={moving.time} onChange={(e) => setMoving({ ...moving, time: e.target.value })} />
                <Btn
                  small
                  tone="brand"
                  disabled={busy === r.id}
                  onClick={async () => {
                    const m = moving;
                    await run(r.id, (t) => snoozeReminder(t, r.id, m.day, m.time));
                    setMoving(null);
                  }}
                >
                  Save
                </Btn>
                <Btn small tone="ghost" onClick={() => setMoving(null)}>
                  Cancel
                </Btn>
              </div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {done ? (
                  <Btn small disabled={busy === r.id} onClick={() => run(r.id, (t) => setReminderDone(t, r.id, false))}>
                    Not done
                  </Btn>
                ) : (
                  <>
                    <Btn small tone="brand" disabled={busy === r.id} onClick={() => run(r.id, (t) => setReminderDone(t, r.id, true))}>
                      Done
                    </Btn>
                    <Btn small disabled={busy === r.id} onClick={() => setMoving({ id: r.id, day: reminderDayKey(due), time: karachiClock(due) })}>
                      Move
                    </Btn>
                  </>
                )}
                {(r.kind !== "INSTALLMENT" || role === "admin") && (
                  <Btn small tone="danger" disabled={busy === r.id} onClick={() => run(r.id, (t) => deleteReminder(t, r.id))}>
                    Delete
                  </Btn>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
