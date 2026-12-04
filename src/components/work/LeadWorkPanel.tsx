"use client";

/**
 * A lead's reminders and payment plan, in one tab of the lead pane (desktop and
 * phone alike, one component).
 */

import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import type { Lead } from "@/hooks/useLeads";
import { useLeadPlan, useLeadReminders } from "@/hooks/useWork";
import { timestampMillis } from "@/lib/dates";
import { karachiClock, reminderDayKey } from "@/lib/reminders";
import { ReminderForm } from "./ReminderForm";
import { ReminderList } from "./ReminderList";
import { PlanEditor, PlanView } from "./PaymentPlanPanel";
import { Btn, Notice, W } from "./workChrome";

export function LeadWorkPanel({ lead, readOnly }: { lead: Lead; readOnly?: boolean }) {
  const { user } = useAuth();
  const { reminders } = useLeadReminders(lead.id, user?.uid);
  const { plan, loading: planLoading } = useLeadPlan(lead.paymentPlanId);
  const [now] = useState(() => Date.now());
  const [addingReminder, setAddingReminder] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const arrival = timestampMillis(lead.arrivalAt);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      {msg && (
        <Notice tone={msg.tone} onClose={() => setMsg(null)}>
          {msg.text}
        </Notice>
      )}

      {arrival && (
        <div style={{ border: `1px solid ${W.brandEdge}`, background: W.brandWash, borderRadius: 12, padding: "10px 13px", fontSize: 13, color: W.brand }}>
          Client arriving <strong>{reminderDayKey(arrival)}</strong> at <strong>{karachiClock(arrival)}</strong>
        </div>
      )}

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: W.ink }}>Payment plan</h3>
          {!plan && !planning && !readOnly && !planLoading && (
            <Btn small tone="brand" onClick={() => setPlanning(true)}>
              + Make a plan
            </Btn>
          )}
        </div>
        {plan ? (
          <PlanView plan={plan} onMessage={(tone, text) => setMsg({ tone, text })} />
        ) : planning ? (
          <PlanEditor
            leadId={lead.id}
            onSaved={(text) => {
              setPlanning(false);
              setMsg({ tone: "info", text });
            }}
            onCancel={() => setPlanning(false)}
          />
        ) : (
          <p style={{ margin: 0, fontSize: 13, color: W.ink3 }}>
            {planLoading ? "Loading…" : "No payment plan. Make one for a down payment and monthly instalments — you will be reminded before each one is due."}
          </p>
        )}
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: W.ink }}>Your reminders on this lead</h3>
          <Btn small tone={addingReminder ? "plain" : "brand"} onClick={() => setAddingReminder((v) => !v)}>
            {addingReminder ? "Close" : "+ Reminder"}
          </Btn>
        </div>
        {addingReminder && <ReminderForm leadId={lead.id} compact onDone={() => setAddingReminder(false)} />}
        <ReminderList reminders={reminders.filter((r) => r.status === "PENDING")} now={now} onError={(text) => setMsg({ tone: "error", text })} />
      </section>
    </div>
  );
}
