"use client";

/**
 * New Invoice (owner, 2026-12-04): fill in the client and the money, and the
 * CRM makes the lead, closes it as won (it lands under Closed in Leads and
 * waits in Profit Distribution), numbers the invoice and prints it.
 *
 * The money is the simple deal: Amount Received, Amount Sent, Profit =
 * Received − Sent. The profit is split by the admin in Profit Distribution —
 * 20% to the employee by default, the rest to the company.
 */

import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useProtectedRoute } from "@/hooks/useProtectedRoute";
import { useEmployees, useSubAdmins } from "@/hooks/useEmployees";
import { FullPageSpinner } from "@/components/admin/AdminShared";
import { usePrintReceipt } from "@/components/financials/DealReceipt";
import type { DealRecord } from "@/hooks/useFinancials";
import { Btn, Field, Notice, Panel, W, WorkPage, inputStyle, rupees, todayKarachi } from "@/components/work/workChrome";
import { createInvoice } from "@/lib/workActions";
import { formatInvoiceNo } from "@/lib/invoice";
import { PAYMENT_METHODS } from "@/lib/constants";
import { DEAL_CATEGORIES } from "@/lib/constants/deals";

const ROLES = ["admin", "subadmin", "employee"] as const;
const amount = (v: string) => Number(v.replace(/[^0-9.]/g, "")) || 0;

const blank = () => ({
  name: "",
  phone: "",
  email: "",
  cnic: "",
  address: "",
  city: "",
  description: "",
  received: "",
  sent: "",
  method: "Cash",
  category: "",
  date: todayKarachi(),
  notes: "",
  creditTo: "",
});

export default function InvoicePage() {
  const { isAuthorized, loading: authLoading } = useProtectedRoute([...ROLES]);
  const { user, role, isHr, getIdToken } = useAuth();
  const canPick = role === "admin" || role === "subadmin";
  const { employees } = useEmployees(canPick, { role, uid: user?.uid, companyWide: role === "admin" || isHr });
  const { subAdmins } = useSubAdmins(role === "admin");
  const print = usePrintReceipt();
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ deal: DealRecord; invoiceNo: number; reused: boolean; credited: string } | null>(null);

  const set = (key: keyof ReturnType<typeof blank>) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const received = amount(form.received);
  const sent = amount(form.sent);
  const profit = received - sent;

  const people = [
    ...(role === "admin" ? subAdmins.map((p) => ({ uid: p.uid, name: `${p.name} (manager)`, status: p.status })) : []),
    ...employees.map((e) => ({ uid: e.uid, name: e.name, status: e.status })),
  ].filter((p) => p.status !== "DISABLED" && p.uid !== user?.uid);

  const submit = async () => {
    setError(null);
    setBusy(true);
    const input = {
      customer: { name: form.name, phone: form.phone, email: form.email, cnic: form.cnic, address: form.address, city: form.city },
      serviceDescription: form.description,
      dealType: "SIMPLE",
      receivedAmount: received,
      payableAmount: sent,
      paymentMethod: form.method,
      dealCategory: form.category || undefined,
      dealDate: form.date,
      notes: form.notes,
      creditToUid: form.creditTo || null,
    };
    const result = await createInvoice(await getIdToken(), input);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const credited = people.find((p) => p.uid === form.creditTo)?.name ?? "you";
    // The printout reads these fields; the stored deal has the same figures.
    const deal = {
      id: result.data.dealId,
      leadId: result.data.leadId,
      userId: form.creditTo || user?.uid || "",
      customer: input.customer,
      serviceDescription: input.serviceDescription,
      dealType: "SIMPLE",
      receivedAmount: received,
      amountReceived: received,
      payableAmount: sent,
      remaining: result.data.profit,
      profit: result.data.profit,
      invoiceNo: result.data.invoiceNo,
      paymentMethod: input.paymentMethod,
      dealCategory: input.dealCategory,
      dealDate: input.dealDate,
      notes: input.notes,
      enteredAt: new Date(),
      fromInvoice: true,
    } as unknown as DealRecord;
    setDone({ deal, invoiceNo: result.data.invoiceNo, reused: result.data.reusedLead, credited });
    print(deal, credited === "you" ? undefined : credited);
  };

  if (authLoading || !isAuthorized) return <FullPageSpinner />;

  if (done) {
    return (
      <WorkPage title="Invoice made" subtitle={formatInvoiceNo(done.invoiceNo) ?? undefined}>
        <Panel>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 14, color: W.ink }}>
            <div>
              <strong>{formatInvoiceNo(done.invoiceNo)}</strong> for <strong>{done.deal.customer?.name}</strong> — profit{" "}
              <strong>{rupees(done.deal.profit)}</strong>.
            </div>
            <div style={{ color: W.ink2, fontSize: 13 }}>
              {done.reused ? "The client's existing lead was closed" : "A lead was made and closed"} as won and credited to {done.credited}. It is under{" "}
              <strong>Closed</strong> in Leads{role === "admin" ? ", and waiting in Profit Distribution for the split" : "; the admin splits the profit"}.
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Btn tone="brand" onClick={() => print(done.deal, done.credited === "you" ? undefined : done.credited)}>
                Print again
              </Btn>
              <Btn
                onClick={() => {
                  setDone(null);
                  setForm(blank());
                }}
              >
                New invoice
              </Btn>
            </div>
          </div>
        </Panel>
      </WorkPage>
    );
  }

  const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12 } as const;

  return (
    <WorkPage
      title="New Invoice"
      subtitle="Saving it closes the deal: the client goes under Closed in Leads and the profit waits for the admin to split (20% to the employee by default)."
    >
      <Panel>
        <div style={{ fontSize: 14, fontWeight: 700, color: W.ink, marginBottom: 10 }}>Client</div>
        <div style={grid}>
          <Field label="Name">
            <input style={inputStyle} value={form.name} onChange={set("name")} />
          </Field>
          <Field label="Phone">
            <input style={inputStyle} inputMode="tel" value={form.phone} onChange={set("phone")} />
          </Field>
          <Field label="CNIC (optional)">
            <input style={inputStyle} value={form.cnic} onChange={set("cnic")} />
          </Field>
          <Field label="Email (optional)">
            <input style={inputStyle} type="email" value={form.email} onChange={set("email")} />
          </Field>
          <Field label="City (optional)">
            <input style={inputStyle} value={form.city} onChange={set("city")} />
          </Field>
          <Field label="Address (optional)">
            <input style={inputStyle} value={form.address} onChange={set("address")} />
          </Field>
        </div>
      </Panel>

      <Panel>
        <div style={{ fontSize: 14, fontWeight: 700, color: W.ink, marginBottom: 10 }}>Deal</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Field label="Description">
            <input style={inputStyle} value={form.description} placeholder="5 Marla plot, Block C" onChange={set("description")} />
          </Field>
          <div style={grid}>
            <Field label="Amount received (PKR)">
              <input style={inputStyle} inputMode="numeric" value={form.received} onChange={set("received")} />
            </Field>
            <Field label="Amount sent (PKR)">
              <input style={inputStyle} inputMode="numeric" value={form.sent} onChange={set("sent")} />
            </Field>
            <Field label="Profit" hint="Received − Sent. Split by the admin: 20% to the employee by default.">
              <div style={{ ...inputStyle, background: W.paper2, fontWeight: 700, color: profit < 0 ? W.bad : W.ink }}>{rupees(profit)}</div>
            </Field>
            <Field label="Payment method">
              <select style={inputStyle} value={form.method} onChange={set("method")}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
            <Field label="Category (optional)">
              <select style={inputStyle} value={form.category} onChange={set("category")}>
                <option value="">—</option>
                {DEAL_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input type="date" style={inputStyle} value={form.date} onChange={set("date")} />
            </Field>
            {canPick && (
              <Field label="Credit to" hint="Whose deal this is.">
                <select style={inputStyle} value={form.creditTo} onChange={set("creditTo")}>
                  <option value="">Myself</option>
                  {people.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <Field label="Notes (optional)">
            <textarea style={{ ...inputStyle, minHeight: 64 }} value={form.notes} onChange={set("notes")} />
          </Field>
        </div>
      </Panel>

      {error && <Notice tone="error">{error}</Notice>}
      <div>
        <Btn tone="brand" disabled={busy} onClick={submit}>
          {busy ? "Saving…" : "Save & print invoice"}
        </Btn>
      </div>
    </WorkPage>
  );
}
