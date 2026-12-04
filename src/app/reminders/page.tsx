"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useProtectedRoute } from "@/hooks/useProtectedRoute";
import { useMyReminders, dueMillis } from "@/hooks/useWork";
import { FullPageSpinner } from "@/components/admin/AdminShared";
import { ReminderForm } from "@/components/work/ReminderForm";
import { ReminderList } from "@/components/work/ReminderList";
import { Btn, Notice, Panel, Stat, WorkPage } from "@/components/work/workChrome";
import { reminderTiming } from "@/lib/reminders";

const ROLES = ["admin", "subadmin", "employee"] as const;

/** Every reminder of the signed-in person: their own, client arrivals and payments due. */
export default function RemindersPage() {
  const { isAuthorized, loading: authLoading } = useProtectedRoute([...ROLES]);
  const { user } = useAuth();
  const { pending, done, loading, error } = useMyReminders(user?.uid);
  const [now, setNow] = useState(() => Date.now());
  const [tab, setTab] = useState<"pending" | "done">("pending");
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const counts = useMemo(() => {
    const c = { OVERDUE: 0, NOW: 0, TODAY: 0, UPCOMING: 0 };
    for (const r of pending) c[reminderTiming(dueMillis(r), now)] += 1;
    return c;
  }, [pending, now]);

  if (authLoading || !isAuthorized) return <FullPageSpinner />;

  return (
    <WorkPage
      title="Reminders"
      subtitle="Your calls to make, clients arriving and payments falling due. They pop up when the time comes."
      actions={
        <Btn tone="brand" onClick={() => setAdding((v) => !v)}>
          {adding ? "Close" : "+ New reminder"}
        </Btn>
      }
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 12 }}>
        <Stat label="Overdue" value={counts.OVERDUE} tone={counts.OVERDUE ? "bad" : undefined} />
        <Stat label="Due now" value={counts.NOW} tone={counts.NOW ? "warn" : undefined} />
        <Stat label="Later today" value={counts.TODAY} />
        <Stat label="Upcoming" value={counts.UPCOMING} />
      </div>

      {adding && (
        <Panel>
          <ReminderForm onDone={() => setAdding(false)} />
        </Panel>
      )}

      {error && <Notice tone="error">{error}</Notice>}
      {msg && (
        <Notice tone="error" onClose={() => setMsg(null)}>
          {msg}
        </Notice>
      )}

      <Panel>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <Btn small tone={tab === "pending" ? "brand" : "plain"} onClick={() => setTab("pending")}>
            Waiting ({pending.length})
          </Btn>
          <Btn small tone={tab === "done" ? "brand" : "plain"} onClick={() => setTab("done")}>
            Done ({done.length})
          </Btn>
        </div>
        {loading ? (
          <div style={{ fontSize: 13, color: "var(--ink-3)" }}>Loading…</div>
        ) : (
          <ReminderList reminders={tab === "pending" ? pending : done} done={tab === "done"} now={now} onError={setMsg} />
        )}
      </Panel>
    </WorkPage>
  );
}
