"use client";

import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useEmployees, useSubAdmins } from "@/hooks/useEmployees";
import { createReminder } from "@/lib/workActions";
import { Btn, Field, Notice, W, inputStyle, todayKarachi } from "./workChrome";

/**
 * Add a reminder: what, when, and — for the admin and managers — for whom.
 * `leadId` ties it to a lead; it then shows on that lead too.
 */
export function ReminderForm({
  leadId,
  leadName,
  onDone,
  compact,
}: {
  leadId?: string | null;
  leadName?: string | null;
  onDone?: () => void;
  compact?: boolean;
}) {
  const { user, role, isHr, getIdToken } = useAuth();
  const canPick = role === "admin" || role === "subadmin";
  const { employees } = useEmployees(canPick, { role, uid: user?.uid, companyWide: role === "admin" || isHr });
  const { subAdmins } = useSubAdmins(role === "admin");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [day, setDay] = useState(() => todayKarachi());
  const [time, setTime] = useState("10:00");
  const [forUid, setForUid] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  const people = [
    ...(role === "admin" ? subAdmins.map((p) => ({ uid: p.uid, name: `${p.name} (manager)` })) : []),
    ...employees.filter((e) => e.status !== "DISABLED").map((e) => ({ uid: e.uid, name: e.name })),
  ].filter((p) => p.uid !== user?.uid);

  const submit = async () => {
    setBusy(true);
    setMsg(null);
    const result = await createReminder(await getIdToken(), {
      title,
      note,
      day,
      time,
      leadId: leadId ?? null,
      forUid: forUid || null,
    });
    setBusy(false);
    if (!result.ok) {
      setMsg({ tone: "error", text: result.error });
      return;
    }
    setTitle("");
    setNote("");
    setMsg({ tone: "info", text: "Reminder saved." });
    onDone?.();
  };

  const cols = compact ? "1fr 1fr" : "repeat(auto-fill, minmax(180px, 1fr))";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {leadName && (
        <div style={{ fontSize: 12.5, color: W.ink3 }}>
          On <strong style={{ color: W.ink }}>{leadName}</strong>
        </div>
      )}
      <Field label="Remind me to…">
        <input
          style={inputStyle}
          value={title}
          maxLength={200}
          placeholder={leadId ? "Call back about the plot price" : "What is it about?"}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: cols, gap: 12 }}>
        <Field label="Date">
          <input type="date" style={inputStyle} value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <Field label="Time">
          <input type="time" style={inputStyle} value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
        {canPick && people.length > 0 && (
          <Field label="For">
            <select style={inputStyle} value={forUid} onChange={(e) => setForUid(e.target.value)}>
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
      <Field label="Note (optional)">
        <textarea style={{ ...inputStyle, minHeight: 64, resize: "vertical" }} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div>
        <Btn tone="brand" onClick={submit} disabled={busy || !title.trim()}>
          {busy ? "Saving…" : "Add reminder"}
        </Btn>
      </div>
    </div>
  );
}
