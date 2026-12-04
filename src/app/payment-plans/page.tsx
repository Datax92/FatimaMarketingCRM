"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { useProtectedRoute } from "@/hooks/useProtectedRoute";
import { usePaymentPlans, type PaymentPlanRecord } from "@/hooks/useWork";
import { FullPageSpinner } from "@/components/admin/AdminShared";
import { PlanView } from "@/components/work/PaymentPlanPanel";
import { Btn, Empty, Notice, Panel, Pill, Stat, W, WorkPage, inputStyle, rupees, todayKarachi } from "@/components/work/workChrome";
import { summarizePlan } from "@/lib/paymentPlan";
import { downloadXlsx } from "@/lib/downloadFile";

const ROLES = ["admin", "subadmin", "employee"] as const;
type Cut = "ALL" | "OVERDUE" | "DUE_SOON" | "ACTIVE" | "COMPLETED" | "CANCELLED";
const CUTS: Array<[Cut, string]> = [
  ["ALL", "All"],
  ["OVERDUE", "Overdue"],
  ["DUE_SOON", "Due in 7 days"],
  ["ACTIVE", "Active"],
  ["COMPLETED", "Paid off"],
  ["CANCELLED", "Cancelled"],
];

function leadsPath(role: string | null) {
  return role === "admin" ? "/admin/leads" : role === "subadmin" ? "/subadmin/leads" : "/employee/leads";
}

export default function PaymentPlansPage() {
  const { isAuthorized, loading: authLoading } = useProtectedRoute([...ROLES]);
  const { user, role, isHr } = useAuth();
  const { plans, loading, error } = usePaymentPlans(role, user?.uid, isHr);
  const [today] = useState(() => todayKarachi());
  const [weekAhead] = useState(() => new Date(Date.now() + 5 * 3_600_000 + 7 * 86_400_000).toISOString().slice(0, 10));
  const [cut, setCut] = useState<Cut>("ALL");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  const rows = useMemo(
    () =>
      plans.map((plan) => ({ plan, s: summarizePlan(plan.items ?? [], today) })).sort((a, b) =>
        (a.s.next?.dueDayKey ?? "9999").localeCompare(b.s.next?.dueDayKey ?? "9999")
      ),
    [plans, today]
  );

  const totals = useMemo(() => {
    let outstanding = 0;
    let overdue = 0;
    let received = 0;
    let dueSoon = 0;
    for (const { plan, s } of rows) {
      if (plan.status === "CANCELLED") continue;
      outstanding += s.outstanding;
      overdue += s.overdue;
      received += s.paid;
      for (const item of plan.items ?? []) {
        if (item.paidAmount < item.amount && item.dueDayKey >= today && item.dueDayKey <= weekAhead) dueSoon += item.amount - item.paidAmount;
      }
    }
    return { outstanding, overdue, received, dueSoon };
  }, [rows, today, weekAhead]);

  const matches = (plan: PaymentPlanRecord, s: ReturnType<typeof summarizePlan>) => {
    if (cut === "CANCELLED") return plan.status === "CANCELLED";
    if (plan.status === "CANCELLED") return cut === "ALL";
    if (cut === "COMPLETED") return s.settled;
    if (cut === "ACTIVE") return !s.settled;
    if (cut === "OVERDUE") return s.overdue > 0;
    if (cut === "DUE_SOON") return Boolean(s.next && s.next.dueDayKey >= today && s.next.dueDayKey <= weekAhead);
    return true;
  };
  const q = search.trim().toLowerCase();
  const visible = rows.filter(
    ({ plan, s }) =>
      matches(plan, s) &&
      (!q || [plan.leadName, plan.clientPhone, plan.holderName].some((v) => (v ?? "").toLowerCase().includes(q)))
  );

  const exportSheet = () =>
    downloadXlsx("Payment plans", [
      {
        name: "Plans",
        header: ["Client", "Phone", "Handled by", "Total", "Received", "Outstanding", "Overdue", "Next due", "Next amount", "Status"],
        rows: visible.map(({ plan, s }) => [
          plan.leadName ?? "",
          plan.clientPhone ?? "",
          plan.holderName ?? "",
          s.total,
          s.paid,
          s.outstanding,
          s.overdue,
          s.next?.dueDayKey ?? "",
          s.next ? s.next.amount - s.next.paidAmount : "",
          plan.status === "CANCELLED" ? "Cancelled" : s.settled ? "Paid off" : s.overdue ? "Overdue" : "Active",
        ]),
      },
      {
        name: "Instalments",
        header: ["Client", "Payment", "Due", "Amount", "Received", "Paid on"],
        rows: visible.flatMap(({ plan }) =>
          (plan.items ?? []).map((i) => [plan.leadName ?? "", i.label, i.dueDayKey, i.amount, i.paidAmount, i.paidOn ?? ""])
        ),
      },
    ]);

  if (authLoading || !isAuthorized) return <FullPageSpinner />;

  return (
    <WorkPage
      title="Payment Plans"
      subtitle="Down payments and instalments. Whoever holds the client is reminded 3 days before and on the day; the admin on the day."
      actions={<Btn onClick={exportSheet} disabled={visible.length === 0}>Export to Excel</Btn>}
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 12 }}>
        <Stat label="Still to come" value={rupees(totals.outstanding)} />
        <Stat label="Overdue" value={rupees(totals.overdue)} tone={totals.overdue ? "bad" : undefined} />
        <Stat label="Due in 7 days" value={rupees(totals.dueSoon)} tone={totals.dueSoon ? "warn" : undefined} />
        <Stat label="Received so far" value={rupees(totals.received)} tone="good" />
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {msg && (
        <Notice tone={msg.tone} onClose={() => setMsg(null)}>
          {msg.text}
        </Notice>
      )}

      <Panel>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 14 }}>
          {CUTS.map(([key, label]) => (
            <Btn key={key} small tone={cut === key ? "brand" : "plain"} onClick={() => setCut(key)}>
              {label}
            </Btn>
          ))}
          <input
            style={{ ...inputStyle, width: 240, marginLeft: "auto" }}
            placeholder="Search client, phone, person"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <p style={{ margin: "0 0 12px", fontSize: 12.5, color: W.ink3 }}>
          A plan is made from a client&apos;s lead: open the lead, then <strong>Payments &amp; Reminders</strong>.
        </p>

        {loading ? (
          <div style={{ fontSize: 13, color: W.ink3 }}>Loading…</div>
        ) : visible.length === 0 ? (
          <Empty>No plans here.</Empty>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {visible.map(({ plan, s }) => (
              <div key={plan.id} style={{ border: `1px solid ${s.overdue ? W.badEdge : W.rule}`, borderRadius: 12, overflow: "hidden" }}>
                <button
                  onClick={() => setOpen(open === plan.id ? null : plan.id)}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    background: open === plan.id ? W.brandWash : W.card,
                    border: 0,
                    padding: "11px 13px",
                    cursor: "pointer",
                    display: "grid",
                    gridTemplateColumns: "minmax(0,1.6fr) repeat(auto-fit, minmax(110px, 1fr))",
                    gap: 10,
                    alignItems: "center",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: W.ink }}>{plan.leadName ?? "Client"}</div>
                    <div style={{ fontSize: 12, color: W.ink3 }}>
                      {plan.clientPhone ?? ""} {plan.holderName ? `· ${plan.holderName}` : ""}
                    </div>
                  </div>
                  <div style={{ fontSize: 12.5, color: W.ink2 }}>
                    {rupees(s.paid)} / {rupees(s.total)}
                  </div>
                  <div style={{ fontSize: 12.5, color: W.ink2 }}>
                    {s.next ? `Next ${s.next.dueDayKey}: ${rupees(s.next.amount - s.next.paidAmount)}` : "—"}
                  </div>
                  <div>
                    {plan.status === "CANCELLED" ? (
                      <Pill>Cancelled</Pill>
                    ) : s.settled ? (
                      <Pill tone="good">Paid off</Pill>
                    ) : s.overdue ? (
                      <Pill tone="bad">{rupees(s.overdue)} overdue</Pill>
                    ) : (
                      <Pill tone="brand">Active</Pill>
                    )}
                  </div>
                </button>
                {open === plan.id && (
                  <div style={{ padding: 14, borderTop: `1px solid ${W.rule}` }}>
                    <PlanView plan={plan} onMessage={(tone, text) => setMsg({ tone, text })} />
                    <div style={{ marginTop: 10 }}>
                      <Link href={`${leadsPath(role)}?lead=${plan.leadId}`} style={{ fontSize: 12.5, color: W.brand, fontWeight: 600 }}>
                        Open the lead →
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>
    </WorkPage>
  );
}
