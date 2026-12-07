"use client";

/**
 * What the client answered on the ad's form, on the lead itself — desktop
 * pane and phone alike. Inline-styled on the shared colour variables, so one
 * component serves both surfaces (Hard UI rule 2).
 */

import { ClipboardList } from "lucide-react";
import { formAnswers } from "@/lib/formAnswers";

export function FormAnswers({
  customFields,
  compact = false,
}: {
  customFields?: Record<string, unknown> | null;
  compact?: boolean;
}) {
  const answers = formAnswers(customFields);
  if (answers.length === 0) return null;

  return (
    <section
      aria-label="Form answers"
      style={{
        background: "var(--card)",
        border: compact ? "1px solid var(--rule)" : undefined,
        borderBottom: "1px solid var(--rule)",
        borderRadius: compact ? 16 : 0,
        padding: compact ? "12px 14px" : "12px 26px",
        marginBottom: compact ? 14 : 0,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 11,
          letterSpacing: "0.6px",
          color: "var(--ink-3)",
          marginBottom: 8,
        }}
      >
        <ClipboardList size={13} style={{ color: "var(--brand-2)" }} />
        FORM ANSWERS
      </div>
      <dl style={{ display: "grid", gap: 8, margin: 0 }}>
        {answers.map((item) => (
          <div key={item.question} style={{ minWidth: 0 }}>
            <dt style={{ fontSize: 12, color: "var(--ink-2)", lineHeight: 1.35 }}>{item.question}</dt>
            <dd
              style={{
                margin: "2px 0 0",
                fontSize: compact ? 14.5 : 14,
                fontWeight: 600,
                color: "var(--ink)",
                overflowWrap: "anywhere",
              }}
            >
              {item.answer}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
