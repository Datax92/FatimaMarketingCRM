"use client";

/**
 * Leads to Excel, by date — Today, Yesterday, Last 7 days, This month, Last
 * month, This year, picked dates, or everything.
 *
 * Exports **the leads this screen already holds** (the person's own scope: an
 * employee their leads, a manager their team's, the admin everybody's), so it
 * costs no extra reads and can never hand anybody a lead they cannot open.
 * The date can be when the lead was added, last worked, or closed.
 */

import { useMemo, useState } from "react";
import { FileSpreadsheet, Download } from "lucide-react";
import { OverlayPanel, OverlayCard } from "@/components/ui/OverlayPanel";
import { downloadXlsx } from "@/lib/downloadFile";
import {
  EXPORT_RANGES,
  EXPORT_RANGE_LABELS,
  describeBounds,
  exportBounds,
  inBounds,
  dayKeyOf,
  type ExportRange,
} from "@/lib/exportRange";
import { timestampMillis } from "@/lib/dates";
import { statusLabel } from "@/lib/leadStatus";
import { pipelineStage, PIPELINE_STAGE_LABELS } from "@/lib/pipelineStage";
import { describeLeadSource } from "@/lib/leadSource";
import type { Lead } from "@/hooks/useLeads";

type DateBasis = "createdAt" | "lastActivityAt" | "closedAt";
const BASIS_LABELS: Record<DateBasis, string> = {
  createdAt: "Date added",
  lastActivityAt: "Last worked",
  closedAt: "Date closed",
};

const FIELD =
  "w-full rounded-lg border border-[var(--rule)] bg-white px-3 py-2.5 text-[16px] sm:text-[13.5px] text-[var(--ink)]";

function when(value: unknown): string {
  const ms = timestampMillis(value);
  if (ms === null) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(ms));
}

export function ExportLeadsModal({
  leads,
  listed,
  nameFor,
  onClose,
}: {
  /** Every lead this screen holds. */
  leads: Lead[];
  /** The leads under the current filter and search. */
  listed: Lead[];
  nameFor: (uid: string | null | undefined, lead?: Lead) => string | undefined;
  onClose: () => void;
}) {
  const [range, setRange] = useState<ExportRange>("TODAY");
  const [basis, setBasis] = useState<DateBasis>("createdAt");
  const [which, setWhich] = useState<"all" | "listed">("all");
  const [from, setFrom] = useState(() => dayKeyOf(Date.now()));
  const [to, setTo] = useState(from);

  // The export is cut at the moment the panel opened.
  const [now] = useState(() => Date.now());
  const bounds = useMemo(() => exportBounds(range, now, { from, to }), [range, now, from, to]);
  const chosen = useMemo(
    () =>
      (which === "listed" ? listed : leads)
        .filter((lead) => inBounds(timestampMillis((lead as unknown as Record<string, unknown>)[basis]), bounds))
        .sort(
          (a, b) =>
            (timestampMillis((a as unknown as Record<string, unknown>)[basis]) ?? 0) -
            (timestampMillis((b as unknown as Record<string, unknown>)[basis]) ?? 0)
        ),
    [which, listed, leads, basis, bounds]
  );

  const download = () => {
    const header = [
      "#",
      "Name",
      "Phone",
      "Email",
      "City",
      "Status",
      "Stage",
      "Source",
      "Assigned to",
      "Added",
      "Last worked",
      "Closed",
      "Entries",
      "Calls",
      "Connects",
      "Meeting held",
      "Arrival",
      "Added by",
    ];
    const rows = chosen.map((lead, i) => {
      const extra = lead as unknown as Record<string, unknown>;
      const stage = pipelineStage(lead).value;
      return [
        i + 1,
        lead.name ?? "",
        lead.phone ?? "",
        lead.email ?? "",
        lead.city ?? "",
        statusLabel(lead.status),
        stage ? PIPELINE_STAGE_LABELS[stage] : "",
        describeLeadSource(lead),
        nameFor(lead.assignedUserId, lead) ?? lead.assigneeName ?? "",
        when(lead.createdAt),
        when(lead.lastActivityAt),
        when(lead.closedAt),
        lead.followUpCount ?? 0,
        lead.callCount ?? 0,
        lead.connectCount ?? 0,
        lead.meetingHeld ? "Yes" : "",
        when(extra.arrivalAt),
        typeof extra.personalLeadByName === "string" ? extra.personalLeadByName : "",
      ];
    });
    const label = range === "ALL" ? "All" : describeBounds(bounds);
    downloadXlsx(`Leads ${label}`, [{ name: "Leads", header, rows }]);
  };

  return (
    <OverlayPanel
      title="Export leads to Excel"
      subtitle={`${chosen.length} lead${chosen.length === 1 ? "" : "s"} · ${describeBounds(bounds)}`}
      icon={<FileSpreadsheet size={19} />}
      maxWidth={560}
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <button type="button" onClick={onClose} className="px-4 py-2.5 text-[13.5px] text-[var(--ink-2)]">
            Cancel
          </button>
          <button
            type="button"
            onClick={download}
            disabled={chosen.length === 0}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-2.5 text-[13.5px] font-semibold text-white disabled:opacity-50"
          >
            <Download size={15} />
            Download .xlsx
          </button>
        </div>
      }
    >
      <OverlayCard title="Which leads">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-[12.5px] text-[var(--ink-2)]">
            Period
            <select value={range} onChange={(e) => setRange(e.target.value as ExportRange)} className={FIELD}>
              {EXPORT_RANGES.map((key) => (
                <option key={key} value={key}>
                  {EXPORT_RANGE_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[12.5px] text-[var(--ink-2)]">
            Date by
            <select value={basis} onChange={(e) => setBasis(e.target.value as DateBasis)} className={FIELD}>
              {(Object.keys(BASIS_LABELS) as DateBasis[]).map((key) => (
                <option key={key} value={key}>
                  {BASIS_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
          {range === "CUSTOM" && (
            <>
              <label className="flex flex-col gap-1.5 text-[12.5px] text-[var(--ink-2)]">
                From
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={FIELD} />
              </label>
              <label className="flex flex-col gap-1.5 text-[12.5px] text-[var(--ink-2)]">
                To
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={FIELD} />
              </label>
            </>
          )}
          <label className="flex flex-col gap-1.5 text-[12.5px] text-[var(--ink-2)] sm:col-span-2">
            From
            <select value={which} onChange={(e) => setWhich(e.target.value as "all" | "listed")} className={FIELD}>
              <option value="all">Every lead I can see ({leads.length})</option>
              <option value="listed">Only the leads listed now — current filter and search ({listed.length})</option>
            </select>
          </label>
        </div>
        <p className="mt-3 text-[12px] text-[var(--ink-3)]">
          {chosen.length === 0
            ? "No leads in this period. Try a wider one."
            : `${chosen.length} lead${chosen.length === 1 ? "" : "s"} will be written, oldest first, one row each.`}
        </p>
      </OverlayCard>
    </OverlayPanel>
  );
}
