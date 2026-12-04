import "server-only";

/**
 * The server half of reminders — shared by the reminder actions, personal
 * leads (arrival dates), payment plans (instalments) and the daily sweep.
 * See `lib/reminders` for the rules.
 */

import { adminDb } from "@/lib/firebase/server";
import { FieldValue, Timestamp, type WriteBatch } from "@/lib/db/firestore";
import {
  REMINDER_NOTIFICATION_TYPES,
  normalizeReminderKind,
  reminderDayKey,
  reminderMessage,
  type ReminderKind,
} from "@/lib/reminders";

export const REMINDERS = "reminders";

export interface ReminderOwner {
  uid: string;
  role: string;
  name: string;
}

export interface ReminderSpec {
  owner: ReminderOwner;
  kind: ReminderKind;
  title: string;
  note?: string | null;
  dueMs: number;
  leadId?: string | null;
  leadName?: string | null;
  planId?: string | null;
  itemIndex?: number | null;
  createdBy: { uid: string; name: string };
  /** Also tell the admin when it fires (the due day of an instalment). */
  notifyAdmin?: boolean;
}

/** The document a reminder is stored as. */
export function reminderData(spec: ReminderSpec) {
  return {
    ownerUid: spec.owner.uid,
    ownerRole: spec.owner.role,
    ownerName: spec.owner.name,
    kind: spec.kind,
    title: spec.title.trim().slice(0, 200),
    note: (spec.note ?? "").trim().slice(0, 1000) || null,
    dueAt: Timestamp.fromMillis(spec.dueMs),
    dayKey: reminderDayKey(spec.dueMs),
    leadId: spec.leadId ?? null,
    leadName: spec.leadName ?? null,
    planId: spec.planId ?? null,
    itemIndex: spec.itemIndex ?? null,
    notifyAdmin: spec.notifyAdmin === true,
    status: "PENDING",
    notifiedAt: null,
    doneAt: null,
    createdByUid: spec.createdBy.uid,
    createdByName: spec.createdBy.name,
    createdAt: FieldValue.serverTimestamp(),
  };
}

/** Adds a reminder to a batch and returns its id. */
export function addReminder(batch: WriteBatch, spec: ReminderSpec): string {
  const ref = adminDb.collection(REMINDERS).doc();
  batch.set(ref, reminderData(spec));
  return ref.id;
}

/** Where a bell notification for this person goes: the admin's bell is read by role. */
export function bellTarget(owner: { uid: string; role: string }): { targetRole: string; targetUid: string | null } {
  return owner.role === "admin"
    ? { targetRole: "admin", targetUid: null }
    : { targetRole: owner.role || "employee", targetUid: owner.uid };
}

/** A person's uid, role and name, or null if the account is gone. */
export async function readOwner(uid: string): Promise<(ReminderOwner & { subAdminUid: string | null; disabled: boolean }) | null> {
  const snap = await adminDb.collection("users").doc(uid).get();
  if (!snap.exists) return null;
  const data = snap.data()!;
  return {
    uid,
    role: (data.role as string) ?? "employee",
    name: (data.name as string) ?? (data.email as string) ?? "Unnamed",
    subAdminUid: (data.subAdminUid as string) ?? null,
    disabled: data.status === "DISABLED",
  };
}

/**
 * Announces every reminder due by the end of today (Karachi) that has not been
 * announced yet. Run by the daily sweep. Idempotent: `notifiedAt` is written in
 * the same batch as the notification, and the notification id is derived from
 * the reminder's, so a double run updates one row.
 *
 * An instalment reminder whose instalment has since been paid is closed
 * quietly instead of announced. A due instalment also tells the admin.
 */
export async function announceDueReminders(nowMs: number = Date.now()): Promise<number> {
  const today = reminderDayKey(nowMs);
  const snap = await adminDb
    .collection(REMINDERS)
    .where("status", "==", "PENDING")
    .where("notifiedAt", "==", null)
    .limit(400)
    .get();
  const due = snap.docs.filter((doc) => {
    const key = doc.data().dayKey;
    return typeof key === "string" && key <= today;
  });
  if (due.length === 0) return 0;

  // Plans read once each, to skip instalments already paid.
  const planIds = [...new Set(due.map((d) => d.data().planId).filter((id): id is string => typeof id === "string"))];
  const plans = new Map<string, Record<string, unknown>>();
  for (const id of planIds) {
    const plan = await adminDb.collection("paymentPlans").doc(id).get();
    if (plan.exists) plans.set(id, plan.data()!);
  }

  let announced = 0;
  for (let i = 0; i < due.length; i += 150) {
    const batch = adminDb.batch();
    for (const doc of due.slice(i, i + 150)) {
      const r = doc.data();
      const kind = normalizeReminderKind(r.kind);
      if (kind === "INSTALLMENT" && typeof r.planId === "string") {
        const plan = plans.get(r.planId);
        const items = (plan?.items ?? []) as Array<{ amount?: number; paidAmount?: number }>;
        const item = typeof r.itemIndex === "number" ? items[r.itemIndex] : undefined;
        const paid = !plan || plan.status === "CANCELLED" || !item || (item.paidAmount ?? 0) >= (item.amount ?? 0);
        if (paid) {
          batch.update(doc.ref, { status: "DONE", doneAt: FieldValue.serverTimestamp(), closedBy: "PAID" });
          continue;
        }
      }
      const dueMs = (r.dueAt as Timestamp | undefined)?.toMillis?.() ?? nowMs;
      const message = reminderMessage({ kind, title: String(r.title ?? ""), leadName: r.leadName as string | null, dueMs });
      const base = {
        type: REMINDER_NOTIFICATION_TYPES[kind],
        leadId: (r.leadId as string) ?? null,
        reminderId: doc.id,
        payload: { message, dueAt: dueMs, kind },
        createdAt: FieldValue.serverTimestamp(),
        readAt: null,
      };
      batch.set(adminDb.collection("notifications").doc(`rem_${doc.id}`), {
        ...base,
        ...bellTarget({ uid: String(r.ownerUid), role: String(r.ownerRole ?? "employee") }),
      });
      // A payment that is due is the admin's business too.
      if (r.notifyAdmin === true && r.ownerRole !== "admin") {
        batch.set(adminDb.collection("notifications").doc(`rem_${doc.id}_admin`), {
          ...base,
          payload: { ...base.payload, message: `${message} (${r.ownerName ?? "the holder"} has been reminded.)` },
          targetRole: "admin",
          targetUid: null,
        });
      }
      batch.update(doc.ref, { notifiedAt: FieldValue.serverTimestamp() });
      announced += 1;
    }
    await batch.commit();
  }
  return announced;
}
