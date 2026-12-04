"use server";

/**
 * Reminders — add, finish, remove. Rules in `lib/reminders`.
 *
 * Anybody may set a reminder for themselves. The admin may set one for anybody,
 * a manager for their own team. A reminder on a lead needs the lead to be one
 * the person can work.
 */

import { adminDb } from "@/lib/firebase/server";
import { verifyAuth, type DecodedAuth } from "@/lib/firebase/serverAuth";
import { runAction, UserFacingError, type ActionResult } from "@/lib/actionResult";
import { FieldValue, Timestamp } from "@/lib/db/firestore";
import { karachiInstant, reminderDayKey } from "@/lib/reminders";
import { REMINDERS, addReminder, readOwner } from "@/lib/server/reminderWrites";

function mayTouchLead(auth: DecodedAuth, lead: Record<string, unknown>): boolean {
  if (auth.role === "admin" || auth.isHr) return true;
  if (lead.assignedUserId === auth.uid) return true;
  return auth.role === "subadmin" && lead.subAdminUid === auth.uid;
}

export interface ReminderInput {
  title: string;
  note?: string;
  /** `YYYY-MM-DD`, Karachi. */
  day: string;
  /** `HH:MM`, Karachi. Absent means 09:00. */
  time?: string;
  leadId?: string | null;
  /** Who it is for; absent means yourself. */
  forUid?: string | null;
}

export async function createReminder(token: string, input: ReminderInput): Promise<ActionResult<{ id: string }>> {
  return runAction("createReminder", async () => {
    const auth = await verifyAuth(token);
    const title = (input.title ?? "").trim();
    if (!title) throw new UserFacingError("Say what the reminder is about.");
    if (title.length > 200) throw new UserFacingError("Keep the reminder under 200 characters.");
    const dueMs = karachiInstant(input.day, input.time);
    if (dueMs === null) throw new UserFacingError("Choose the date for the reminder.");
    if (dueMs > Date.now() + 3 * 365 * 86_400_000) throw new UserFacingError("Choose a date within three years.");

    const forUid = (input.forUid ?? "").trim() || auth.uid;
    const owner = await readOwner(forUid);
    if (!owner) throw new UserFacingError("That account no longer exists.");
    if (forUid !== auth.uid) {
      const allowed =
        auth.role === "admin" || auth.isHr || (auth.role === "subadmin" && owner.subAdminUid === auth.uid);
      if (!allowed) throw new UserFacingError("You can set reminders for yourself or your own team.");
    }

    let leadName: string | null = null;
    if (input.leadId) {
      const lead = await adminDb.collection("leads").doc(input.leadId).get();
      if (!lead.exists) throw new UserFacingError("That lead no longer exists.");
      if (!mayTouchLead(auth, lead.data()!)) throw new UserFacingError("This lead is not yours to set a reminder on.");
      leadName = (lead.data()!.name as string) ?? null;
    }

    const batch = adminDb.batch();
    const id = addReminder(batch, {
      owner,
      kind: "GENERAL",
      title,
      note: input.note,
      dueMs,
      leadId: input.leadId ?? null,
      leadName,
      createdBy: { uid: auth.uid, name: auth.name ?? auth.email ?? "Somebody" },
    });
    if (input.leadId) {
      batch.set(adminDb.collection("leads").doc(input.leadId).collection("events").doc(), {
        type: "REMINDER_SET",
        actorUid: auth.uid,
        at: FieldValue.serverTimestamp(),
        meta: { reminderId: id, title, dueAt: dueMs, forUid, forName: owner.name },
      });
    }
    await batch.commit();
    return { id };
  });
}

async function loadOwned(auth: DecodedAuth, id: string) {
  const ref = adminDb.collection(REMINDERS).doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new UserFacingError("That reminder no longer exists.");
  const data = snap.data()!;
  const mine =
    data.ownerUid === auth.uid ||
    data.createdByUid === auth.uid ||
    auth.role === "admin";
  if (!mine) throw new UserFacingError("That reminder is not yours.");
  return { ref, data };
}

/** Marks a reminder done — or, with `done: false`, back to pending. */
export async function setReminderDone(token: string, id: string, done = true): Promise<ActionResult> {
  return runAction("setReminderDone", async () => {
    const auth = await verifyAuth(token);
    const { ref } = await loadOwned(auth, id);
    await ref.update(
      done
        ? { status: "DONE", doneAt: FieldValue.serverTimestamp(), doneByUid: auth.uid }
        : { status: "PENDING", doneAt: null, doneByUid: null }
    );
  });
}

/** Moves a reminder to another time. It will be announced again. */
export async function snoozeReminder(token: string, id: string, day: string, time?: string): Promise<ActionResult> {
  return runAction("snoozeReminder", async () => {
    const auth = await verifyAuth(token);
    const { ref } = await loadOwned(auth, id);
    const dueMs = karachiInstant(day, time);
    if (dueMs === null) throw new UserFacingError("Choose the new date.");
    await ref.update({
      dueAt: Timestamp.fromMillis(dueMs),
      dayKey: reminderDayKey(dueMs),
      notifiedAt: null,
      status: "PENDING",
      doneAt: null,
    });
  });
}

export async function deleteReminder(token: string, id: string): Promise<ActionResult> {
  return runAction("deleteReminder", async () => {
    const auth = await verifyAuth(token);
    const { ref, data } = await loadOwned(auth, id);
    if (data.kind === "INSTALLMENT" && auth.role !== "admin") {
      throw new UserFacingError("A payment reminder goes when the instalment is paid. Mark it done instead.");
    }
    await ref.delete();
  });
}
