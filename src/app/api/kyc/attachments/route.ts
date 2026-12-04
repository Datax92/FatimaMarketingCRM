/**
 * KYC attachments (owner, 2026-12-04) — CNIC copies, file papers, receipts,
 * kept with the client record.
 *
 * Files live in Firebase Storage under `kyc/{leadId}/{id}`; the list lives on
 * the lead (`kycAttachments`), changed inside a transaction so two uploads at
 * once cannot drop each other. Files are served through this route, never by
 * a public link, so who may see one is decided here, by the same rule as the
 * lead itself.
 *
 *   POST   multipart: leadId, file      → add
 *   GET    ?leadId=&id=                 → the file
 *   DELETE ?leadId=&id=                 → remove
 *
 * Every call carries `Authorization: Bearer <Firebase ID token>`.
 */

import { getApp } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";
import { adminDb, getAdminAuth } from "@/lib/firebase/server";
import { verifyAuth, type DecodedAuth } from "@/lib/firebase/serverAuth";
import { FieldValue, type Transaction } from "@/lib/db/firestore";

export const runtime = "nodejs";

/** Under Vercel's 4.5 MB request limit. */
const MAX_KYC_FILE_BYTES = 4 * 1024 * 1024;
const MAX_FILES = 30;
const ALLOWED = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;

interface Attachment {
  id: string;
  name: string;
  contentType: string;
  size: number;
  uploadedByUid: string;
  uploadedByName: string;
  uploadedAt: number;
}

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

function bucket() {
  getAdminAuth(); // makes sure the default Firebase app exists
  const name =
    process.env.FIREBASE_STORAGE_BUCKET ||
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
    `${process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}.firebasestorage.app`;
  return getStorage(getApp()).bucket(name);
}

const fileFor = (leadId: string, id: string) => bucket().file(`kyc/${leadId}/${id}`);

async function caller(request: Request): Promise<DecodedAuth | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    return await verifyAuth(token);
  } catch {
    return null;
  }
}

/** Same reach as reading the lead. */
function mayRead(auth: DecodedAuth, lead: Record<string, unknown>): boolean {
  if (auth.role === "admin" || auth.isHr) return true;
  if (lead.assignedUserId === auth.uid) return true;
  return auth.role === "subadmin" && lead.subAdminUid === auth.uid;
}

/** Same reach as editing the KYC (`actions/kyc`). */
function mayEdit(auth: DecodedAuth, lead: Record<string, unknown>): boolean {
  if (auth.role === "admin") return true;
  if (auth.role === "subadmin") return lead.subAdminUid === auth.uid || lead.assignedUserId === auth.uid;
  return lead.assignedUserId === auth.uid;
}

const safeName = (name: string) => name.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "file";

export async function POST(request: Request) {
  const auth = await caller(request);
  if (!auth) return json(401, { error: "Please sign in again." });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(400, { error: "That upload could not be read." });
  }
  const leadId = String(form.get("leadId") ?? "");
  const file = form.get("file");
  if (!leadId || !(file instanceof File)) return json(400, { error: "Choose a file." });
  if (file.size > MAX_KYC_FILE_BYTES) return json(413, { error: "Keep files under 4 MB." });
  const contentType = file.type || "application/octet-stream";
  if (!ALLOWED.test(contentType)) return json(415, { error: "Upload a photo (JPG, PNG, WebP, HEIC) or a PDF." });

  const leadRef = adminDb.collection("leads").doc(leadId);
  const lead = await leadRef.get();
  if (!lead.exists) return json(404, { error: "That lead no longer exists." });
  if (!mayEdit(auth, lead.data()!)) return json(403, { error: "This client record is not yours to change." });
  if (((lead.data()!.kycAttachments as unknown[]) ?? []).length >= MAX_FILES) {
    return json(400, { error: `A client can have up to ${MAX_FILES} files. Remove one first.` });
  }

  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const attachment: Attachment = {
    id,
    name: safeName(file.name),
    contentType,
    size: file.size,
    uploadedByUid: auth.uid,
    uploadedByName: auth.name ?? auth.email ?? "Somebody",
    uploadedAt: Date.now(),
  };

  try {
    await fileFor(leadId, id).save(Buffer.from(await file.arrayBuffer()), {
      contentType,
      resumable: false,
      metadata: { cacheControl: "private, max-age=0", metadata: { leadId, uploadedBy: auth.uid, name: attachment.name } },
    });
  } catch (error) {
    console.error("[kyc] upload failed", error);
    return json(502, { error: "The file could not be stored. Try again." });
  }

  try {
    await adminDb.runTransaction(async (t: Transaction) => {
      const snap = await t.get(leadRef);
      const list = ((snap.data()?.kycAttachments as Attachment[]) ?? []).filter((a) => a.id !== id);
      t.update(leadRef, { kycAttachments: [...list, attachment] });
      t.create(leadRef.collection("events").doc(), {
        type: "KYC_FILE_ADDED",
        actorUid: auth.uid,
        at: FieldValue.serverTimestamp(),
        meta: { name: attachment.name, size: attachment.size },
      });
    });
  } catch (error) {
    // The file is stored but not listed — take it back out so nothing is orphaned.
    await fileFor(leadId, id).delete({ ignoreNotFound: true }).catch(() => {});
    console.error("[kyc] listing failed", error);
    return json(500, { error: "The file could not be added to the record. Try again." });
  }
  return json(200, { attachment });
}

export async function GET(request: Request) {
  const auth = await caller(request);
  if (!auth) return json(401, { error: "Please sign in again." });
  const params = new URL(request.url).searchParams;
  const leadId = params.get("leadId") ?? "";
  const id = params.get("id") ?? "";
  const lead = leadId ? await adminDb.collection("leads").doc(leadId).get() : null;
  if (!lead?.exists) return json(404, { error: "Not found." });
  if (!mayRead(auth, lead.data()!)) return json(403, { error: "Not yours to open." });
  const entry = ((lead.data()!.kycAttachments as Attachment[]) ?? []).find((a) => a.id === id);
  if (!entry) return json(404, { error: "That file is no longer on the record." });
  try {
    const [bytes] = await fileFor(leadId, id).download();
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "content-type": entry.contentType,
        "content-length": String(bytes.length),
        "content-disposition": `inline; filename="${entry.name.replace(/"/g, "")}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[kyc] download failed", error);
    return json(502, { error: "The file could not be fetched." });
  }
}

export async function DELETE(request: Request) {
  const auth = await caller(request);
  if (!auth) return json(401, { error: "Please sign in again." });
  const params = new URL(request.url).searchParams;
  const leadId = params.get("leadId") ?? "";
  const id = params.get("id") ?? "";
  const leadRef = adminDb.collection("leads").doc(leadId);
  const lead = leadId ? await leadRef.get() : null;
  if (!lead?.exists) return json(404, { error: "Not found." });
  if (!mayEdit(auth, lead.data()!)) return json(403, { error: "This client record is not yours to change." });

  let removed: Attachment | undefined;
  await adminDb.runTransaction(async (t: Transaction) => {
    const snap = await t.get(leadRef);
    const list = (snap.data()?.kycAttachments as Attachment[]) ?? [];
    removed = list.find((a) => a.id === id);
    if (!removed) return;
    t.update(leadRef, { kycAttachments: list.filter((a) => a.id !== id) });
    t.create(leadRef.collection("events").doc(), {
      type: "KYC_FILE_REMOVED",
      actorUid: auth.uid,
      at: FieldValue.serverTimestamp(),
      meta: { name: removed.name },
    });
  });
  if (removed) await fileFor(leadId, id).delete({ ignoreNotFound: true }).catch(() => {});
  return json(200, { ok: true });
}
