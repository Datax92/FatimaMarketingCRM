"use server";

/**
 * Payment plans — a client's down payment and monthly instalments, each with
 * a reminder to whoever holds the lead (three days before, and on the day,
 * when the admin is told too). Rules in `lib/paymentPlan`.
 */

import { adminDb } from "@/lib/firebase/server";
import { verifyAuth, type DecodedAuth } from "@/lib/firebase/serverAuth";
import { runAction, UserFacingError, type ActionResult } from "@/lib/actionResult";
import { FieldValue, Transaction } from "@/lib/db/firestore";
import { applyPayment, cleanItems, summarizePlan, type PlanItem } from "@/lib/paymentPlan";
import { karachiInstant, reminderDayKey } from "@/lib/reminders";
import { REMINDERS, addReminder, readOwner } from "@/lib/server/reminderWrites";

const PLANS = "paymentPlans";
const HEADS_UP_DAYS = 3;

function mayTouchLead(auth: DecodedAuth, lead: Record<string, unknown>): boolean {
  if (auth.role === "admin" || auth.isHr) return true;
  if (lead.assignedUserId === auth.uid) return true;
  return auth.role === "subadmin" && lead.subAdminUid === auth.uid;
}

function mayTouchPlan(auth: DecodedAuth, plan: Record<string, unknown>): boolean {
  if (auth.role === "admin" || auth.isHr) return true;
  if (plan.holderUid === auth.uid) return true;
  return auth.role === "subadmin" && plan.subAdminUid === auth.uid;
}

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;

/** Closes every pending reminder of a plan (or of one item of it). */
async function closePlanReminders(planId: string, itemIndex?: number, reason = "PAID"): Promise<void> {
  const snap = await adminDb.collection(REMINDERS).where("planId", "==", planId).where("status", "==", "PENDING").get();
  const docs = snap.docs.filter((doc) => itemIndex === undefined || doc.data().itemIndex === itemIndex);
  for (let i = 0; i < docs.length; i += 300) {
    const batch = adminDb.batch();
    for (const doc of docs.slice(i, i + 300)) {
      batch.update(doc.ref, { status: "DONE", doneAt: FieldValue.serverTimestamp(), closedBy: reason });
    }
    await batch.commit();
  }
}

/** A reminder three days before and one on the day, for every unpaid item still ahead or due. */
async function writePlanReminders(
  planId: string,
  items: PlanItem[],
  holder: { uid: string; role: string; name: string },
  lead: { id: string; name: string | null },
  createdBy: { uid: string; name: string }
): Promise<number> {
  const today = reminderDayKey(Date.now());
  const batch = adminDb.batch();
  let count = 0;
  items.forEach((item, index) => {
    if (item.paidAmount >= item.amount) return;
    const left = item.amount - item.paidAmount;
    const dueMs = karachiInstant(item.dueDayKey, "10:00");
    if (dueMs === null) return;
    const headsUpMs = dueMs - HEADS_UP_DAYS * 86_400_000;
    if (reminderDayKey(headsUpMs) > today) {
      addReminder(batch, {
        owner: holder,
        kind: "INSTALLMENT",
        title: `${item.label} of ${rs(left)} is due in ${HEADS_UP_DAYS} days (${item.dueDayKey})`,
        dueMs: headsUpMs,
        leadId: lead.id,
        leadName: lead.name,
        planId,
        itemIndex: index,
        createdBy,
      });
      count += 1;
    }
    addReminder(batch, {
      owner: holder,
      kind: "INSTALLMENT",
      title:
        item.dueDayKey < today
          ? `${item.label} of ${rs(left)} was due on ${item.dueDayKey} and is unpaid`
          : `${item.label} of ${rs(left)} is due today`,
      dueMs: Math.max(dueMs, item.dueDayKey < today ? Date.now() : dueMs),
      leadId: lead.id,
      leadName: lead.name,
      planId,
      itemIndex: index,
      createdBy,
      notifyAdmin: true,
    });
    count += 1;
  });
  if (count > 0) await batch.commit();
  return count;
}

export interface PaymentPlanInput {
  /** Absent to create a plan. */
  planId?: string | null;
  leadId: string;
  items: Array<{ label: string; dueDayKey: string; amount: number; paidAmount?: number; isDownPayment?: boolean }>;
  notes?: string;
}

/**
 * Creates a plan, or rewrites an existing one's schedule. What has been paid
 * against an item is kept (by its place in the list) and an item can never be
 * set below what has been paid on it. The reminders are rebuilt either way.
 */
export async function savePaymentPlan(token: string, input: PaymentPlanInput): Promise<ActionResult<{ planId: string; reminders: number }>> {
  return runAction("savePaymentPlan", async () => {
    const auth = await verifyAuth(token);
    let items = cleanItems(input.items);
    if (items.length === 0) throw new UserFacingError("Add at least one payment with an amount and a date.");
    if (items.length > 121) throw new UserFacingError("Keep the plan to 120 instalments or fewer.");

    const leadSnap = await adminDb.collection("leads").doc(input.leadId).get();
    if (!leadSnap.exists) throw new UserFacingError("That lead no longer exists.");
    const lead = leadSnap.data()!;
    if (!mayTouchLead(auth, lead)) throw new UserFacingError("This lead is not yours to plan payments for.");
    const holderUid = (lead.assignedUserId as string) ?? auth.uid;
    const holder = (await readOwner(holderUid)) ?? { uid: auth.uid, role: auth.role ?? "employee", name: auth.name ?? "You", subAdminUid: null, disabled: false };

    const ref = input.planId ? adminDb.collection(PLANS).doc(input.planId) : adminDb.collection(PLANS).doc();
    if (input.planId) {
      const existing = await ref.get();
      if (!existing.exists) throw new UserFacingError("That plan no longer exists.");
      const old = existing.data()!;
      if (!mayTouchPlan(auth, old)) throw new UserFacingError("That plan is not yours.");
      if (old.leadId !== input.leadId) throw new UserFacingError("That plan belongs to another lead.");
      const oldItems = (old.items ?? []) as PlanItem[];
      // Payments are recorded with "Received", never typed here.
      items = items.map((item, i) => {
        const paid = Math.min(oldItems[i]?.paidAmount ?? 0, oldItems[i]?.amount ?? 0);
        if (paid > item.amount) {
          throw new UserFacingError(`${item.label} has ${rs(paid)} paid already — it cannot be less than that.`);
        }
        return { ...item, paidAmount: paid, paidOn: oldItems[i]?.paidOn ?? null };
      });
      const droppedPaid = oldItems.slice(items.length).some((it) => (it.paidAmount ?? 0) > 0);
      if (droppedPaid) throw new UserFacingError("A payment that has money against it cannot be removed.");
    }

    const today = reminderDayKey(Date.now());
    const summary = summarizePlan(items, today);
    const actorName = auth.name ?? auth.email ?? "Somebody";
    const data = {
      leadId: input.leadId,
      leadName: (lead.name as string) ?? null,
      clientPhone: (lead.phone as string) ?? null,
      holderUid: holder.uid,
      holderName: holder.name,
      holderRole: holder.role,
      subAdminUid: (lead.subAdminUid as string) ?? null,
      items,
      totalAmount: summary.total,
      paidAmount: summary.paid,
      nextDueDayKey: summary.next?.dueDayKey ?? null,
      status: summary.settled ? "COMPLETED" : "ACTIVE",
      notes: (input.notes ?? "").trim().slice(0, 1000) || null,
      updatedAt: FieldValue.serverTimestamp(),
      updatedByUid: auth.uid,
    };

    const batch = adminDb.batch();
    if (input.planId) batch.update(ref, data);
    else batch.set(ref, { ...data, createdByUid: auth.uid, createdByName: actorName, createdAt: FieldValue.serverTimestamp() });
    batch.update(adminDb.collection("leads").doc(input.leadId), { paymentPlanId: ref.id });
    batch.set(adminDb.collection("leads").doc(input.leadId).collection("events").doc(), {
      type: input.planId ? "PAYMENT_PLAN_UPDATED" : "PAYMENT_PLAN_CREATED",
      actorUid: auth.uid,
      at: FieldValue.serverTimestamp(),
      meta: { planId: ref.id, total: summary.total, items: items.length },
    });
    await batch.commit();

    // The reminders follow the schedule as it now stands.
    if (input.planId) await closePlanReminders(ref.id, undefined, "REPLANNED");
    const reminders = summary.settled
      ? 0
      : await writePlanReminders(ref.id, items, holder, { id: input.leadId, name: (lead.name as string) ?? null }, { uid: auth.uid, name: actorName });
    return { planId: ref.id, reminders };
  });
}

/** Records money received against one item of the plan. */
export async function recordPlanPayment(
  token: string,
  planId: string,
  itemIndex: number,
  amount: number,
  dayKey: string
): Promise<ActionResult<{ settled: boolean; itemPaid: boolean }>> {
  return runAction("recordPlanPayment", async () => {
    const auth = await verifyAuth(token);
    const result = await adminDb.runTransaction(async (t: Transaction) => {
      const ref = adminDb.collection(PLANS).doc(planId);
      const snap = await t.get(ref);
      if (!snap.exists) throw new UserFacingError("That plan no longer exists.");
      const plan = snap.data()!;
      if (!mayTouchPlan(auth, plan)) throw new UserFacingError("That plan is not yours.");
      if (plan.status === "CANCELLED") throw new UserFacingError("That plan was cancelled.");
      if (dayKey > reminderDayKey(Date.now())) throw new UserFacingError("The date received cannot be in the future.");
      let items: PlanItem[];
      try {
        items = applyPayment((plan.items ?? []) as PlanItem[], itemIndex, amount, dayKey);
      } catch (error) {
        throw new UserFacingError((error as Error).message);
      }
      const summary = summarizePlan(items, reminderDayKey(Date.now()));
      t.update(ref, {
        items,
        paidAmount: summary.paid,
        nextDueDayKey: summary.next?.dueDayKey ?? null,
        status: summary.settled ? "COMPLETED" : "ACTIVE",
        updatedAt: FieldValue.serverTimestamp(),
        updatedByUid: auth.uid,
      });
      const item = items[itemIndex];
      t.create(adminDb.collection("leads").doc(String(plan.leadId)).collection("events").doc(), {
        type: "PLAN_PAYMENT_RECEIVED",
        actorUid: auth.uid,
        at: FieldValue.serverTimestamp(),
        meta: { planId, item: item.label, amount, dayKey },
      });
      // The admin hears about money that came in.
      if (auth.role !== "admin") {
        t.create(adminDb.collection("notifications").doc(), {
          type: "PLAN_PAYMENT_RECEIVED",
          leadId: plan.leadId ?? null,
          targetRole: "admin",
          targetUid: null,
          payload: { message: `${plan.leadName ?? "A client"} paid ${rs(amount)} against ${item.label}.` },
          createdAt: FieldValue.serverTimestamp(),
          readAt: null,
        });
      }
      return { settled: summary.settled, itemPaid: item.paidAmount >= item.amount };
    });
    if (result.itemPaid) await closePlanReminders(planId, itemIndex);
    return result;
  });
}

/** Stops a plan and its reminders. The record stays. */
export async function cancelPaymentPlan(token: string, planId: string): Promise<ActionResult> {
  return runAction("cancelPaymentPlan", async () => {
    const auth = await verifyAuth(token);
    const ref = adminDb.collection(PLANS).doc(planId);
    const snap = await ref.get();
    if (!snap.exists) throw new UserFacingError("That plan no longer exists.");
    if (!mayTouchPlan(auth, snap.data()!)) throw new UserFacingError("That plan is not yours.");
    await ref.update({ status: "CANCELLED", cancelledAt: FieldValue.serverTimestamp(), cancelledByUid: auth.uid });
    await closePlanReminders(planId, undefined, "CANCELLED");
  });
}
