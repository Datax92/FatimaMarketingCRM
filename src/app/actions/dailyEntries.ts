"use server";

/**
 * Daily Entries — the day sheet. Rules in `lib/dailyEntries`.
 *
 * Everybody can add rows. A person sees and edits their own rows; a manager
 * also their team's; the admin and HR everybody's. The admin and managers can
 * rename columns and add new ones.
 */

import { adminDb } from "@/lib/firebase/server";
import { verifyAuth, type DecodedAuth } from "@/lib/firebase/serverAuth";
import { runAction, UserFacingError, type ActionResult } from "@/lib/actionResult";
import { FieldValue } from "@/lib/db/firestore";
import {
  MAX_DAILY_COLUMNS,
  cleanRow,
  normalizeColumns,
  normalizeProfitLabel,
  type DailyColumn,
} from "@/lib/dailyEntries";

const ENTRIES = "dailyEntries";
const CONFIG = adminDb.collection("dailyEntryConfig").doc("main");

async function readColumns(): Promise<DailyColumn[]> {
  const snap = await CONFIG.get();
  return normalizeColumns(snap.exists ? snap.data()!.columns : []);
}

function mayEditRow(auth: DecodedAuth, row: Record<string, unknown>): boolean {
  if (auth.role === "admin" || auth.isHr) return true;
  if (row.createdByUid === auth.uid) return true;
  return auth.role === "subadmin" && row.subAdminUid === auth.uid;
}

export async function saveDailyColumns(
  token: string,
  input: { columns: DailyColumn[]; profitLabel?: string }
): Promise<ActionResult<{ columns: DailyColumn[] }>> {
  return runAction("saveDailyColumns", async () => {
    const auth = await verifyAuth(token);
    if (auth.role !== "admin" && auth.role !== "subadmin") {
      throw new UserFacingError("Only the admin and managers can change the columns.");
    }
    if (!Array.isArray(input.columns) || input.columns.length > MAX_DAILY_COLUMNS) {
      throw new UserFacingError(`Keep it to ${MAX_DAILY_COLUMNS} columns.`);
    }
    const before = await readColumns();
    const columns = normalizeColumns(input.columns);
    // A column that already holds data keeps its type: a text column switched
    // to money would turn every typed note into nothing.
    for (const col of columns) {
      const was = before.find((c) => c.key === col.key);
      if (was && was.type !== col.type) col.type = was.type;
    }
    await CONFIG.set(
      {
        columns,
        profitLabel: normalizeProfitLabel(input.profitLabel),
        updatedAt: FieldValue.serverTimestamp(),
        updatedByUid: auth.uid,
      },
      { merge: true }
    );
    return { columns };
  });
}

export async function saveDailyEntry(
  token: string,
  input: { id?: string | null; dayKey: string; values: Record<string, unknown> }
): Promise<ActionResult<{ id: string }>> {
  return runAction("saveDailyEntry", async () => {
    const auth = await verifyAuth(token);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dayKey ?? "")) throw new UserFacingError("Choose the day of the entry.");
    const columns = await readColumns();
    const values = cleanRow(columns, input.values);

    if (input.id) {
      const ref = adminDb.collection(ENTRIES).doc(input.id);
      const snap = await ref.get();
      if (!snap.exists) throw new UserFacingError("That row no longer exists.");
      if (!mayEditRow(auth, snap.data()!)) throw new UserFacingError("That row is not yours to change.");
      await ref.update({ values, dayKey: input.dayKey, updatedAt: FieldValue.serverTimestamp(), updatedByUid: auth.uid });
      return { id: input.id };
    }

    const me = await adminDb.collection("users").doc(auth.uid).get();
    const team = auth.role === "subadmin" ? auth.uid : ((me.data()?.subAdminUid as string) ?? null);
    const ref = adminDb.collection(ENTRIES).doc();
    await ref.set({
      dayKey: input.dayKey,
      values,
      createdByUid: auth.uid,
      createdByName: auth.name ?? auth.email ?? "Somebody",
      subAdminUid: team,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { id: ref.id };
  });
}

export async function deleteDailyEntry(token: string, id: string): Promise<ActionResult> {
  return runAction("deleteDailyEntry", async () => {
    const auth = await verifyAuth(token);
    const ref = adminDb.collection(ENTRIES).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return;
    if (!mayEditRow(auth, snap.data()!)) throw new UserFacingError("That row is not yours to delete.");
    await ref.delete();
  });
}
