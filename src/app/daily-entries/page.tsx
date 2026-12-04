"use client";

/**
 * Daily Entries — the office's day sheet (owner, 2026-12-04). Rules in
 * `lib/dailyEntries`: columns are renameable and new ones can be added (by the
 * admin and managers), Sr. No. is the row's place, Profit = Received − Sent.
 */

import { useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useProtectedRoute } from "@/hooks/useProtectedRoute";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useDailyConfig, useDailyEntries, type DailyEntryRecord } from "@/hooks/useWork";
import { FullPageSpinner } from "@/components/admin/AdminShared";
import { Btn, Empty, Field, Notice, Panel, Stat, W, WorkPage, inputStyle, rupees, todayKarachi } from "@/components/work/workChrome";
import { deleteDailyEntry, saveDailyColumns, saveDailyEntry } from "@/lib/workActions";
import { EXPORT_RANGES, EXPORT_RANGE_LABELS, describeBounds, exportBounds, type ExportRange } from "@/lib/exportRange";
import { PROFIT_KEY, SERIAL_LABEL, newColumnKey, rowProfit, sheetTotals, type DailyColumn, type DailyColumnType } from "@/lib/dailyEntries";
import { downloadXlsx } from "@/lib/downloadFile";

const ROLES = ["admin", "subadmin", "employee"] as const;
const RANGES = EXPORT_RANGES.filter((r) => r !== "ALL");

type Draft = Record<string, string>;
/** A typed amount as a number: "5,00,000" is 500000. */
const num = (v: string | undefined) => Number(String(v ?? "").replace(/[^0-9.-]/g, "")) || 0;

const TYPE_LABEL: Record<DailyColumnType, string> = { text: "Text", number: "Number", money: "Amount (PKR)" };

const show = (col: DailyColumn, v: unknown) =>
  v === undefined || v === null || v === "" ? "" : col.type === "money" ? rupees(Number(v)) : String(v);

export default function DailyEntriesPage() {
  const { isAuthorized, loading: authLoading } = useProtectedRoute([...ROLES]);
  const { user, role, isHr, getIdToken } = useAuth();
  const isMobile = useIsMobile();
  const [now] = useState(() => Date.now());
  const [range, setRange] = useState<ExportRange>("TODAY");
  const [custom, setCustom] = useState({ from: todayKarachi(), to: todayKarachi() });
  const bounds = useMemo(() => exportBounds(range, now, custom), [range, now, custom]);
  const { rows, loading, error } = useDailyEntries(role, user?.uid, bounds, isHr);
  const { columns: allColumns, profitLabel } = useDailyConfig();
  const columns = allColumns.filter((c) => !c.hidden);
  const canDesign = role === "admin" || role === "subadmin";
  const showWho = role !== "employee";

  const [newDay, setNewDay] = useState(() => todayKarachi());
  const [draft, setDraft] = useState<Draft>({});
  const [editing, setEditing] = useState<{ id: string; day: string; values: Draft } | null>(null);
  const [designing, setDesigning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  const totals = useMemo(() => sheetTotals(columns, rows), [columns, rows]);

  const act = async (fn: (token: string) => Promise<{ ok: boolean; error?: string }>, ok?: string) => {
    setBusy(true);
    const result = await fn(await getIdToken());
    setBusy(false);
    if (!result.ok) setMsg({ tone: "error", text: result.error ?? "That did not save." });
    else if (ok) setMsg({ tone: "info", text: ok });
    return result.ok;
  };

  const addRow = async () => {
    const values = { ...draft };
    if (Object.values(values).every((v) => !v.trim())) {
      setMsg({ tone: "error", text: "Fill in at least one field." });
      return;
    }
    if (await act((t) => saveDailyEntry(t, { dayKey: newDay, values }), "Entry added.")) setDraft({});
  };

  const exportSheet = () => {
    const header = [SERIAL_LABEL, "Date", ...columns.map((c) => c.label), profitLabel, ...(showWho ? ["Entered by"] : [])];
    const body = rows.map((r, i) => [
      i + 1,
      r.dayKey,
      ...columns.map((c) => r.values[c.key] ?? ""),
      rowProfit(r.values),
      ...(showWho ? [r.createdByName ?? ""] : []),
    ]);
    body.push(["", "Total", ...columns.map((c) => (c.type === "text" ? "" : totals[c.key])), totals[PROFIT_KEY], ...(showWho ? [""] : [])]);
    downloadXlsx(`Daily entries ${bounds.from ?? ""} ${bounds.to ?? ""}`.trim(), [{ name: "Daily entries", header, rows: body }]);
  };

  if (authLoading || !isAuthorized) return <FullPageSpinner />;

  const cellInput = (col: DailyColumn, values: Draft, set: (v: Draft) => void) => (
    <input
      style={{ ...inputStyle, padding: "7px 9px", minWidth: col.type === "text" ? 120 : 100 }}
      inputMode={col.type === "text" ? undefined : "decimal"}
      value={values[col.key] ?? ""}
      placeholder={col.label}
      aria-label={col.label}
      onChange={(e) => set({ ...values, [col.key]: e.target.value })}
    />
  );
  const draftProfit = rowProfit({ received: num(draft.received), sent: num(draft.sent) });

  return (
    <WorkPage
      title="Daily Entries"
      subtitle={`${describeBounds(bounds)} · ${rows.length} entr${rows.length === 1 ? "y" : "ies"}`}
      actions={
        <>
          {canDesign && <Btn onClick={() => setDesigning((v) => !v)}>{designing ? "Close columns" : "Columns"}</Btn>}
          <Btn onClick={exportSheet} disabled={rows.length === 0}>
            Export to Excel
          </Btn>
        </>
      }
    >
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        {RANGES.map((r) => (
          <Btn key={r} small tone={range === r ? "brand" : "plain"} onClick={() => setRange(r)}>
            {EXPORT_RANGE_LABELS[r]}
          </Btn>
        ))}
        {range === "CUSTOM" && (
          <>
            <input type="date" style={{ ...inputStyle, width: 170 }} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
            <span style={{ color: W.ink3 }}>to</span>
            <input type="date" style={{ ...inputStyle, width: 170 }} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
          </>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 12 }}>
        <Stat label={columns.find((c) => c.key === "received")?.label ?? "Received"} value={rupees(totals.received)} />
        <Stat label={columns.find((c) => c.key === "sent")?.label ?? "Sent"} value={rupees(totals.sent)} />
        <Stat label={profitLabel} value={rupees(totals[PROFIT_KEY])} tone={totals[PROFIT_KEY] < 0 ? "bad" : "good"} />
        <Stat label="Entries" value={rows.length} />
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {msg && (
        <Notice tone={msg.tone} onClose={() => setMsg(null)}>
          {msg.text}
        </Notice>
      )}

      {designing && canDesign && (
        <ColumnDesigner
          columns={allColumns}
          profitLabel={profitLabel}
          busy={busy}
          onSave={(cols, label) => act((t) => saveDailyColumns(t, { columns: cols, profitLabel: label }), "Columns saved.").then((ok) => ok && setDesigning(false))}
        />
      )}

      {/* New entry */}
      <Panel>
        <div style={{ fontSize: 14, fontWeight: 700, color: W.ink, marginBottom: 10 }}>New entry</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 10 }}>
          <Field label="Date">
            <input type="date" style={inputStyle} value={newDay} onChange={(e) => setNewDay(e.target.value)} />
          </Field>
          {columns.map((col) => (
            <Field key={col.key} label={col.label}>
              {cellInput(col, draft, setDraft)}
            </Field>
          ))}
          <Field label={profitLabel} hint="Received − Sent">
            <div style={{ ...inputStyle, background: W.paper2, fontWeight: 700, color: draftProfit < 0 ? W.bad : W.ink }}>{rupees(draftProfit)}</div>
          </Field>
        </div>
        <div style={{ marginTop: 12 }}>
          <Btn tone="brand" disabled={busy} onClick={addRow}>
            {busy ? "Saving…" : "Add entry"}
          </Btn>
        </div>
      </Panel>

      {/* The sheet */}
      <Panel pad={0}>
        {loading ? (
          <div style={{ padding: 18, fontSize: 13, color: W.ink3 }}>Loading…</div>
        ) : rows.length === 0 ? (
          <div style={{ padding: 18 }}>
            <Empty>No entries for {describeBounds(bounds).toLowerCase()}.</Empty>
          </div>
        ) : isMobile ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12 }}>
            {rows.map((r, i) => (
              <MobileRow
                key={r.id}
                index={i}
                row={r}
                columns={columns}
                profitLabel={profitLabel}
                showWho={showWho}
                editing={editing?.id === r.id ? editing : null}
                setEditing={setEditing}
                cellInput={cellInput}
                busy={busy}
                onSave={(e) => act((t) => saveDailyEntry(t, { id: e.id, dayKey: e.day, values: e.values })).then((ok) => ok && setEditing(null))}
                onDelete={() => act((t) => deleteDailyEntry(t, r.id))}
              />
            ))}
            <div style={{ borderTop: `1px solid ${W.rule}`, paddingTop: 8, fontSize: 13, fontWeight: 700, color: W.ink }}>
              Total {profitLabel}: {rupees(totals[PROFIT_KEY])}
            </div>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: W.paper2, color: W.ink2, textAlign: "left" }}>
                  <Th>{SERIAL_LABEL}</Th>
                  <Th>Date</Th>
                  {columns.map((c) => (
                    <Th key={c.key} right={c.type !== "text"}>
                      {c.label}
                    </Th>
                  ))}
                  <Th right>{profitLabel}</Th>
                  {showWho && <Th>Entered by</Th>}
                  <Th> </Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const isEditing = editing?.id === r.id;
                  const profit = isEditing
                    ? rowProfit({ received: num(editing.values.received), sent: num(editing.values.sent) })
                    : rowProfit(r.values);
                  return (
                    <tr key={r.id} style={{ borderTop: `1px solid ${W.rule}` }}>
                      <Td>{i + 1}</Td>
                      <Td>
                        {isEditing ? (
                          <input type="date" style={{ ...inputStyle, padding: "6px 8px", width: 150 }} value={editing.day} onChange={(e) => setEditing({ ...editing, day: e.target.value })} />
                        ) : (
                          r.dayKey
                        )}
                      </Td>
                      {columns.map((c) => (
                        <Td key={c.key} right={c.type !== "text"}>
                          {isEditing ? cellInput(c, editing.values, (values) => setEditing({ ...editing, values })) : show(c, r.values[c.key])}
                        </Td>
                      ))}
                      <Td right>
                        <strong style={{ color: profit < 0 ? W.bad : W.ink }}>{rupees(profit)}</strong>
                      </Td>
                      {showWho && <Td>{r.createdByName ?? ""}</Td>}
                      <Td>
                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                          {isEditing ? (
                            <>
                              <Btn
                                small
                                tone="brand"
                                disabled={busy}
                                onClick={() => act((t) => saveDailyEntry(t, { id: r.id, dayKey: editing.day, values: editing.values })).then((ok) => ok && setEditing(null))}
                              >
                                Save
                              </Btn>
                              <Btn small tone="ghost" onClick={() => setEditing(null)}>
                                Cancel
                              </Btn>
                            </>
                          ) : (
                            <>
                              <Btn small onClick={() => setEditing({ id: r.id, day: r.dayKey, values: toDraft(r) })}>
                                Edit
                              </Btn>
                              <Btn small tone="danger" disabled={busy} onClick={() => act((t) => deleteDailyEntry(t, r.id))}>
                                Delete
                              </Btn>
                            </>
                          )}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
                <tr style={{ borderTop: `2px solid ${W.rule2}`, background: W.paper, fontWeight: 700 }}>
                  <Td> </Td>
                  <Td>Total</Td>
                  {columns.map((c) => (
                    <Td key={c.key} right={c.type !== "text"}>
                      {c.type === "text" ? "" : c.type === "money" ? rupees(totals[c.key]) : totals[c.key]}
                    </Td>
                  ))}
                  <Td right>{rupees(totals[PROFIT_KEY])}</Td>
                  {showWho && <Td> </Td>}
                  <Td> </Td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </WorkPage>
  );
}

const toDraft = (r: DailyEntryRecord): Draft =>
  Object.fromEntries(Object.entries(r.values ?? {}).map(([k, v]) => [k, v === null || v === undefined ? "" : String(v)]));

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th style={{ padding: "10px 12px", fontWeight: 600, fontSize: 12, whiteSpace: "nowrap", textAlign: right ? "right" : "left" }}>{children}</th>;
}
function Td({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <td style={{ padding: "8px 12px", color: W.ink, whiteSpace: "nowrap", textAlign: right ? "right" : "left", verticalAlign: "middle" }}>{children}</td>;
}

function MobileRow({
  index,
  row,
  columns,
  profitLabel,
  showWho,
  editing,
  setEditing,
  cellInput,
  busy,
  onSave,
  onDelete,
}: {
  index: number;
  row: DailyEntryRecord;
  columns: DailyColumn[];
  profitLabel: string;
  showWho: boolean;
  editing: { id: string; day: string; values: Draft } | null;
  setEditing: (e: { id: string; day: string; values: Draft } | null) => void;
  cellInput: (col: DailyColumn, values: Draft, set: (v: Draft) => void) => React.ReactNode;
  busy: boolean;
  onSave: (e: { id: string; day: string; values: Draft }) => void;
  onDelete: () => void;
}) {
  return (
    <div style={{ border: `1px solid ${W.rule}`, borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: W.ink3 }}>
        <span>
          #{index + 1} · {row.dayKey}
        </span>
        {showWho && <span>{row.createdByName}</span>}
      </div>
      {editing ? (
        <>
          <input type="date" style={inputStyle} value={editing.day} onChange={(e) => setEditing({ ...editing, day: e.target.value })} />
          {columns.map((c) => (
            <Field key={c.key} label={c.label}>
              {cellInput(c, editing.values, (values) => setEditing({ ...editing, values }))}
            </Field>
          ))}
          <div style={{ display: "flex", gap: 8 }}>
            <Btn small tone="brand" disabled={busy} onClick={() => onSave(editing)}>
              Save
            </Btn>
            <Btn small tone="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Btn>
          </div>
        </>
      ) : (
        <>
          {columns.map((c) =>
            row.values[c.key] === undefined ? null : (
              <div key={c.key} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13.5 }}>
                <span style={{ color: W.ink3 }}>{c.label}</span>
                <span style={{ color: W.ink, textAlign: "right" }}>{show(c, row.values[c.key])}</span>
              </div>
            )
          )}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, fontWeight: 700 }}>
            <span>{profitLabel}</span>
            <span>{rupees(rowProfit(row.values))}</span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Btn small onClick={() => setEditing({ id: row.id, day: row.dayKey, values: toDraft(row) })}>
              Edit
            </Btn>
            <Btn small tone="danger" disabled={busy} onClick={onDelete}>
              Delete
            </Btn>
          </div>
        </>
      )}
    </div>
  );
}

/** Rename, hide, add columns; rename the profit column. Keys stay permanent. */
function ColumnDesigner({
  columns,
  profitLabel,
  busy,
  onSave,
}: {
  columns: DailyColumn[];
  profitLabel: string;
  busy: boolean;
  onSave: (columns: DailyColumn[], profitLabel: string) => void;
}) {
  const [cols, setCols] = useState<DailyColumn[]>(() => columns.map((c) => ({ ...c })));
  const [profit, setProfit] = useState(profitLabel);
  const [newLabel, setNewLabel] = useState("");
  const [newType, setNewType] = useState<DailyColumnType>("text");
  const patch = (i: number, p: Partial<DailyColumn>) => setCols((l) => l.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const move = (i: number, d: number) =>
    setCols((l) => {
      const j = i + d;
      if (j < 0 || j >= l.length) return l;
      const next = l.slice();
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  return (
    <Panel>
      <div style={{ fontSize: 14, fontWeight: 700, color: W.ink, marginBottom: 4 }}>Columns</div>
      <p style={{ margin: "0 0 12px", fontSize: 12.5, color: W.ink3 }}>
        Rename any column — the data under it stays. Built-in columns can be hidden, not removed; Received and Sent make the profit.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {cols.map((c, i) => (
          <div key={c.key} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <input style={{ ...inputStyle, flex: "1 1 200px", padding: "7px 9px" }} value={c.label} onChange={(e) => patch(i, { label: e.target.value })} />
            <span style={{ fontSize: 12, color: W.ink3, width: 92 }}>{TYPE_LABEL[c.type]}</span>
            <label style={{ fontSize: 12.5, color: W.ink2, display: "flex", gap: 5, alignItems: "center" }}>
              <input type="checkbox" checked={!c.hidden} onChange={(e) => patch(i, { hidden: !e.target.checked })} /> Show
            </label>
            <Btn small tone="ghost" onClick={() => move(i, -1)}>
              ↑
            </Btn>
            <Btn small tone="ghost" onClick={() => move(i, 1)}>
              ↓
            </Btn>
            {!c.builtin && (
              <Btn small tone="danger" onClick={() => setCols((l) => l.filter((_, j) => j !== i))}>
                Remove
              </Btn>
            )}
          </div>
        ))}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 4 }}>
          <input style={{ ...inputStyle, flex: "1 1 200px", padding: "7px 9px" }} value={profit} onChange={(e) => setProfit(e.target.value)} />
          <span style={{ fontSize: 12, color: W.ink3 }}>Calculated: Received − Sent</span>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 14, paddingTop: 12, borderTop: `1px solid ${W.rule}` }}>
        <input style={{ ...inputStyle, flex: "1 1 200px", padding: "7px 9px" }} placeholder="New column name" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
        <select style={{ ...inputStyle, width: 160, padding: "7px 9px" }} value={newType} onChange={(e) => setNewType(e.target.value as DailyColumnType)}>
          <option value="text">Text</option>
          <option value="number">Number</option>
          <option value="money">Amount (PKR)</option>
        </select>
        <Btn
          small
          disabled={!newLabel.trim()}
          onClick={() => {
            setCols((l) => [...l, { key: newColumnKey(l, Date.now()), label: newLabel.trim(), type: newType }]);
            setNewLabel("");
          }}
        >
          + Add column
        </Btn>
      </div>
      <div style={{ marginTop: 14 }}>
        <Btn tone="brand" disabled={busy} onClick={() => onSave(cols, profit)}>
          {busy ? "Saving…" : "Save columns"}
        </Btn>
      </div>
    </Panel>
  );
}
