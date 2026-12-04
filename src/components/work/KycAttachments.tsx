"use client";

/**
 * The files on a client record: CNIC copies, file papers, receipts
 * (2026-12-04). Uploaded to and served from `/api/kyc/attachments`, which
 * checks the same access as the lead — there is no public link to a file.
 */

import { useRef, useState } from "react";
import type { KycAttachment, Lead } from "@/hooks/useLeads";
import { IS_DEMO } from "@/lib/demo/store";
import { refreshAll } from "@/lib/db/client";
import { Btn, Notice, W } from "./workChrome";

const MAX_BYTES = 4 * 1024 * 1024;
const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function KycAttachments({
  lead,
  getIdToken,
  readOnly,
}: {
  lead: Lead;
  getIdToken: () => Promise<string>;
  readOnly?: boolean;
}) {
  const input = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  // Shown at once after an upload or delete, before the lead list refreshes.
  const [added, setAdded] = useState<KycAttachment[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const files = [...(lead.kycAttachments ?? []), ...added.filter((a) => !(lead.kycAttachments ?? []).some((b) => b.id === a.id))].filter(
    (a) => !removed.includes(a.id)
  );

  const upload = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setMsg(null);
    for (const file of Array.from(list)) {
      if (file.size > MAX_BYTES) {
        setMsg({ tone: "error", text: `${file.name} is over 4 MB. Take a smaller photo or compress the PDF.` });
        continue;
      }
      setBusy("upload");
      const body = new FormData();
      body.set("leadId", lead.id);
      body.set("file", file);
      try {
        const response = await fetch("/api/kyc/attachments", {
          method: "POST",
          headers: { authorization: `Bearer ${await getIdToken()}` },
          body,
        });
        const data = (await response.json().catch(() => ({}))) as { attachment?: KycAttachment; error?: string };
        if (!response.ok || !data.attachment) setMsg({ tone: "error", text: data.error ?? "The upload did not go through." });
        else {
          setAdded((a) => [...a, data.attachment!]);
          setMsg({ tone: "info", text: `${file.name} attached.` });
        }
      } catch {
        setMsg({ tone: "error", text: "Could not reach the server. Try again." });
      }
    }
    setBusy(null);
    if (input.current) input.current.value = "";
    refreshAll();
  };

  const open = async (a: KycAttachment) => {
    // Opened first, filled after, so a pop-up blocker sees the click.
    const tab = window.open("", "_blank");
    setBusy(a.id);
    try {
      const response = await fetch(`/api/kyc/attachments?leadId=${encodeURIComponent(lead.id)}&id=${encodeURIComponent(a.id)}`, {
        headers: { authorization: `Bearer ${await getIdToken()}` },
      });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error ?? "Could not open it.");
      const url = URL.createObjectURL(await response.blob());
      if (tab) tab.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (error) {
      tab?.close();
      setMsg({ tone: "error", text: (error as Error).message });
    }
    setBusy(null);
  };

  const remove = async (a: KycAttachment) => {
    setBusy(a.id);
    try {
      const response = await fetch(`/api/kyc/attachments?leadId=${encodeURIComponent(lead.id)}&id=${encodeURIComponent(a.id)}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${await getIdToken()}` },
      });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error ?? "Could not remove it.");
      setRemoved((r) => [...r, a.id]);
      refreshAll();
    } catch (error) {
      setMsg({ tone: "error", text: (error as Error).message });
    }
    setBusy(null);
  };

  return (
    <section style={{ marginTop: 22, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: W.ink }}>Attachments</div>
          <div style={{ fontSize: 12, color: W.ink3 }}>CNIC copies, file papers, receipts — photos or PDF, up to 4 MB each.</div>
        </div>
        {!readOnly && !IS_DEMO && (
          <>
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
              multiple
              style={{ display: "none" }}
              onChange={(e) => upload(e.target.files)}
            />
            <Btn small tone="brand" disabled={busy === "upload"} onClick={() => input.current?.click()}>
              {busy === "upload" ? "Uploading…" : "+ Attach file"}
            </Btn>
          </>
        )}
      </div>
      {msg && (
        <Notice tone={msg.tone} onClose={() => setMsg(null)}>
          {msg.text}
        </Notice>
      )}
      {files.length === 0 ? (
        <div style={{ fontSize: 13, color: W.ink3 }}>No files yet.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {files.map((a) => (
            <div
              key={a.id}
              style={{ display: "flex", alignItems: "center", gap: 10, border: `1px solid ${W.rule}`, borderRadius: 10, padding: "8px 10px" }}
            >
              <span style={{ fontSize: 11, fontWeight: 700, color: W.brand, background: W.brandWash, borderRadius: 6, padding: "3px 6px" }}>
                {a.contentType === "application/pdf" ? "PDF" : "IMG"}
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, color: W.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.name}</div>
                <div style={{ fontSize: 11.5, color: W.ink3 }}>
                  {size(a.size)} · {a.uploadedByName} · {new Date(a.uploadedAt).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi" })}
                </div>
              </div>
              <Btn small disabled={busy === a.id} onClick={() => open(a)}>
                Open
              </Btn>
              {!readOnly && (
                <Btn small tone="danger" disabled={busy === a.id} onClick={() => remove(a)}>
                  Remove
                </Btn>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
