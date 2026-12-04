"use client";

import { useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import type { PaymentPlanRecord } from "@/hooks/useWork";
import { cancelPaymentPlan, recordPlanPayment, savePaymentPlan } from "@/lib/workActions";
import { buildPlanItems, itemPaid, summarizePlan, validatePlanDraft, type PlanItem } from "@/lib/paymentPlan";
import { Btn, Field, Notice, Pill, W, inputStyle, rupees, todayKarachi } from "./workChrome";

/* -------------------------------------------------------------------------- */
/* Editor                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Make a plan: the total, the down payment (and whether it is already in),
 * then how many instalments and from when. The schedule is generated, shown,
 * and every line can still be changed by hand before saving.
 */
export function PlanEditor({
  leadId,
  existing,
  defaultTotal,
  onSaved,
  onCancel,
}: {
  leadId: string;
  existing?: PaymentPlanRecord | null;
  defaultTotal?: number | null;
  onSaved?: (text: string) => void;
  onCancel?: () => void;
}) {
  const { getIdToken } = useAuth();
  const [today] = useState(() => todayKarachi());
  const [total, setTotal] = useState(String(existing?.totalAmount ?? defaultTotal ?? ""));
  const [down, setDown] = useState("");
  const [downDay, setDownDay] = useState(today);
  const [downIn, setDownIn] = useState(true);
  const [count, setCount] = useState("6");
  const [firstDue, setFirstDue] = useState(today);
  const [every, setEvery] = useState("1");
  const [items, setItems] = useState<PlanItem[] | null>(existing ? existing.items.map((i) => ({ ...i })) : null);
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draft = {
    totalAmount: Number(total.replace(/[^0-9.]/g, "")) || 0,
    downPayment: Number(down.replace(/[^0-9.]/g, "")) || 0,
    downPaymentDay: downDay,
    downPaymentReceived: downIn,
    installments: Number(count) || 0,
    firstDueDay: firstDue,
    everyMonths: Number(every) || 1,
  };
  const draftErrors = validatePlanDraft(draft);

  const generate = () => {
    if (draftErrors.length) {
      setError(draftErrors[0]);
      return;
    }
    setError(null);
    setItems(buildPlanItems(draft));
  };

  const scheduleTotal = (items ?? []).reduce((s, i) => s + (Number(i.amount) || 0), 0);

  const save = async () => {
    if (!items || items.length === 0) return;
    setBusy(true);
    setError(null);
    const result = await savePaymentPlan(await getIdToken(), {
      planId: existing?.id ?? null,
      leadId,
      items: items.map((i) => ({ label: i.label, dueDayKey: i.dueDayKey, amount: Number(i.amount) || 0, paidAmount: i.paidAmount, isDownPayment: i.isDownPayment })),
      notes,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSaved?.(`Plan saved. ${result.data.reminders} payment reminder${result.data.reminders === 1 ? "" : "s"} scheduled.`);
  };

  const edit = (index: number, patch: Partial<PlanItem>) =>
    setItems((list) => (list ?? []).map((it, i) => (i === index ? { ...it, ...patch } : it)));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {!existing && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 12 }}>
            <Field label="Total to be paid (PKR)">
              <input inputMode="numeric" style={inputStyle} value={total} onChange={(e) => setTotal(e.target.value)} />
            </Field>
            <Field label="Down payment (PKR)">
              <input inputMode="numeric" style={inputStyle} value={down} placeholder="0" onChange={(e) => setDown(e.target.value)} />
            </Field>
            <Field label="Down payment date">
              <input type="date" style={inputStyle} value={downDay} onChange={(e) => setDownDay(e.target.value)} />
            </Field>
            <Field label="Instalments">
              <input inputMode="numeric" style={inputStyle} value={count} onChange={(e) => setCount(e.target.value)} />
            </Field>
            <Field label="First instalment due">
              <input type="date" style={inputStyle} value={firstDue} onChange={(e) => setFirstDue(e.target.value)} />
            </Field>
            <Field label="Every">
              <select style={inputStyle} value={every} onChange={(e) => setEvery(e.target.value)}>
                <option value="1">Month</option>
                <option value="2">2 months</option>
                <option value="3">3 months (quarterly)</option>
                <option value="6">6 months</option>
              </select>
            </Field>
          </div>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: W.ink2 }}>
            <input type="checkbox" checked={downIn} onChange={(e) => setDownIn(e.target.checked)} />
            The down payment has already been received
          </label>
          <div>
            <Btn onClick={generate}>{items ? "Make the schedule again" : "Make the schedule"}</Btn>
          </div>
        </>
      )}

      {items && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 12.5, color: W.ink3 }}>
            {items.length} payment{items.length === 1 ? "" : "s"} · schedule total <strong style={{ color: W.ink }}>{rupees(scheduleTotal)}</strong>
            {existing ? " · paid amounts are recorded with “Received”, not here" : " · change any line before saving"}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 360, overflowY: "auto" }}>
            {items.map((item, i) => {
              const locked = item.paidAmount > 0;
              return (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(110px,1.3fr) minmax(130px,1fr) minmax(110px,1fr) auto", gap: 6, alignItems: "center" }}>
                  <input style={{ ...inputStyle, padding: "7px 9px" }} value={item.label} onChange={(e) => edit(i, { label: e.target.value })} />
                  <input type="date" style={{ ...inputStyle, padding: "7px 9px" }} value={item.dueDayKey} onChange={(e) => edit(i, { dueDayKey: e.target.value })} />
                  <input
                    inputMode="numeric"
                    style={{ ...inputStyle, padding: "7px 9px" }}
                    value={String(item.amount)}
                    onChange={(e) => edit(i, { amount: Number(e.target.value.replace(/[^0-9]/g, "")) || 0 })}
                  />
                  <Btn small tone="ghost" disabled={locked} title={locked ? "Money has been received against it" : "Remove"} onClick={() => setItems((l) => (l ?? []).filter((_, j) => j !== i))}>
                    ✕
                  </Btn>
                </div>
              );
            })}
          </div>
          <div>
            <Btn
              small
              onClick={() => {
                const last = items[items.length - 1];
                setItems([...items, { label: `Instalment ${items.length + 1}`, dueDayKey: last?.dueDayKey ?? today, amount: 0, paidAmount: 0, paidOn: null }]);
              }}
            >
              + Add a payment
            </Btn>
          </div>
          <Field label="Notes (optional)">
            <textarea style={{ ...inputStyle, minHeight: 56 }} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
      )}

      {error && <Notice tone="error">{error}</Notice>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {items && (
          <Btn tone="brand" disabled={busy} onClick={save}>
            {busy ? "Saving…" : existing ? "Save changes" : "Save plan"}
          </Btn>
        )}
        {onCancel && (
          <Btn tone="ghost" onClick={onCancel}>
            Cancel
          </Btn>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* View                                                                       */
/* -------------------------------------------------------------------------- */

export function PlanView({ plan, onMessage }: { plan: PaymentPlanRecord; onMessage?: (tone: "info" | "error", text: string) => void }) {
  const { role, getIdToken } = useAuth();
  const [today] = useState(() => todayKarachi());
  const summary = useMemo(() => summarizePlan(plan.items ?? [], today), [plan.items, today]);
  const [paying, setPaying] = useState<{ index: number; amount: string; day: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancelled = plan.status === "CANCELLED";

  const pay = async () => {
    if (!paying) return;
    setBusy(true);
    const result = await recordPlanPayment(await getIdToken(), plan.id, paying.index, Number(paying.amount.replace(/[^0-9]/g, "")) || 0, paying.day);
    setBusy(false);
    if (!result.ok) {
      onMessage?.("error", result.error);
      return;
    }
    setPaying(null);
    onMessage?.("info", result.data.settled ? "Payment recorded — the plan is fully paid." : "Payment recorded.");
  };

  if (editing) {
    return (
      <PlanEditor
        leadId={plan.leadId}
        existing={plan}
        onSaved={(t) => {
          setEditing(false);
          onMessage?.("info", t);
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10 }}>
        <Fig label="Total" value={rupees(summary.total)} />
        <Fig label="Received" value={rupees(summary.paid)} tone="good" />
        <Fig label="Outstanding" value={rupees(summary.outstanding)} />
        <Fig label="Overdue" value={rupees(summary.overdue)} tone={summary.overdue ? "bad" : undefined} />
      </div>
      {summary.total > 0 && (
        <div style={{ height: 8, borderRadius: 999, background: W.paper2, overflow: "hidden" }} aria-hidden>
          <div style={{ width: `${Math.min(100, (summary.paid / summary.total) * 100)}%`, height: "100%", background: W.brand2 }} />
        </div>
      )}
      {cancelled && <Notice tone="error">This plan was cancelled. Its reminders are off.</Notice>}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {(plan.items ?? []).map((item, i) => {
          const paid = itemPaid(item);
          const late = !paid && item.dueDayKey < today;
          const left = item.amount - item.paidAmount;
          return (
            <div key={i} style={{ border: `1px solid ${late ? W.badEdge : W.rule}`, borderRadius: 10, padding: "9px 11px", background: paid ? W.paper : W.card }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 13.5, color: W.ink }}>{item.label}</strong>
                  <span style={{ fontSize: 12.5, color: W.ink3 }}>due {item.dueDayKey}</span>
                  {paid ? <Pill tone="good">Paid{item.paidOn ? ` ${item.paidOn}` : ""}</Pill> : late ? <Pill tone="bad">Overdue</Pill> : item.paidAmount > 0 ? <Pill tone="warn">Part paid</Pill> : null}
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: W.ink }}>{rupees(item.amount)}</span>
                  {!paid && !cancelled && (
                    <Btn small tone="brand" onClick={() => setPaying({ index: i, amount: String(left), day: today })}>
                      Received
                    </Btn>
                  )}
                </div>
              </div>
              {item.paidAmount > 0 && !paid && <div style={{ fontSize: 12, color: W.ink3, marginTop: 4 }}>{rupees(item.paidAmount)} received, {rupees(left)} left</div>}
              {paying?.index === i && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8, alignItems: "center" }}>
                  <input inputMode="numeric" style={{ ...inputStyle, width: 150 }} value={paying.amount} onChange={(e) => setPaying({ ...paying, amount: e.target.value })} />
                  <input type="date" style={{ ...inputStyle, width: 170 }} value={paying.day} max={today} onChange={(e) => setPaying({ ...paying, day: e.target.value })} />
                  <Btn small tone="brand" disabled={busy} onClick={pay}>
                    {busy ? "Saving…" : "Save payment"}
                  </Btn>
                  <Btn small tone="ghost" onClick={() => setPaying(null)}>
                    Cancel
                  </Btn>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {plan.notes && <div style={{ fontSize: 12.5, color: W.ink2, whiteSpace: "pre-wrap" }}>{plan.notes}</div>}
      {!cancelled && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Btn small onClick={() => setEditing(true)}>
            Change schedule
          </Btn>
          {(role === "admin" || role === "subadmin") && (
            <Btn
              small
              tone="danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const r = await cancelPaymentPlan(await getIdToken(), plan.id);
                setBusy(false);
                onMessage?.(r.ok ? "info" : "error", r.ok ? "Plan cancelled." : r.error);
              }}
            >
              Cancel plan
            </Btn>
          )}
        </div>
      )}
    </div>
  );
}

function Fig({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div style={{ border: `1px solid ${W.rule}`, borderRadius: 10, padding: "8px 10px" }}>
      <div style={{ fontSize: 11, color: W.ink3, fontWeight: 600, textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 700, color: tone === "good" ? W.good : tone === "bad" ? W.bad : W.ink }}>{value}</div>
    </div>
  );
}
