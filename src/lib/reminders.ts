/**
 * Reminders (owner, 2026-12-04) — a note that comes back at a time.
 *
 * Three kinds, one collection (`reminders`), one engine:
 *
 * | kind | made by | says |
 * |---|---|---|
 * | GENERAL | anybody, on a lead or on its own | whatever they typed |
 * | ARRIVAL | a personal lead with an arrival date | "this client arrives today" |
 * | INSTALLMENT | a payment plan, one per unpaid instalment | "touch the client to pay" |
 *
 * **How a reminder reaches somebody.** The daily sweep (06:00 Karachi) writes a
 * bell notification for every reminder due that day or earlier that has not
 * been announced yet, and the app shows a reminder in a pop-up the moment its
 * time arrives for anybody who has it open. Either way it stays on the
 * Reminders page until it is marked done.
 *
 * Dependency-free so the unit tests run it under raw `--experimental-strip-types`.
 */

export const REMINDER_KINDS = ['GENERAL', 'ARRIVAL', 'INSTALLMENT'] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export const REMINDER_KIND_LABELS: Record<ReminderKind, string> = {
  GENERAL: 'Reminder',
  ARRIVAL: 'Client arrival',
  INSTALLMENT: 'Payment due',
};

/** The notification type each kind is announced as. All three are on the admin's bell. */
export const REMINDER_NOTIFICATION_TYPES: Record<ReminderKind, string> = {
  GENERAL: 'REMINDER_DUE',
  ARRIVAL: 'CLIENT_ARRIVAL',
  INSTALLMENT: 'INSTALLMENT_DUE',
};

export function normalizeReminderKind(value: unknown): ReminderKind {
  return typeof value === 'string' && (REMINDER_KINDS as readonly string[]).includes(value)
    ? (value as ReminderKind)
    : 'GENERAL';
}

const KARACHI_OFFSET_MS = 5 * 3_600_000;

/** `YYYY-MM-DD` in Karachi. */
export function reminderDayKey(ms: number): string {
  return new Date(ms + KARACHI_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * A Karachi date and time (`2026-12-05`, `14:30`) as an instant. A missing or
 * junk time is 09:00 — the start of the working day, when a dated reminder is
 * useful. Returns null for a junk date.
 */
export function karachiInstant(dayKey: string, time?: string | null): number | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dayKey ?? '').trim());
  if (!day) return null;
  const clock = /^(\d{1,2}):(\d{2})$/.exec((time ?? '').trim());
  const hours = clock ? Math.min(23, Number(clock[1])) : 9;
  const minutes = clock ? Math.min(59, Number(clock[2])) : 0;
  const ms = Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]), hours, minutes) - KARACHI_OFFSET_MS;
  return Number.isFinite(ms) ? ms : null;
}

/** `14:30` in Karachi. */
export function karachiClock(ms: number): string {
  return new Date(ms + KARACHI_OFFSET_MS).toISOString().slice(11, 16);
}

/** Where a pending reminder stands against the clock. */
export type ReminderTiming = 'OVERDUE' | 'NOW' | 'TODAY' | 'UPCOMING';

export function reminderTiming(dueMs: number, nowMs: number): ReminderTiming {
  const today = reminderDayKey(nowMs);
  const due = reminderDayKey(dueMs);
  if (due < today) return 'OVERDUE';
  if (due > today) return 'UPCOMING';
  return dueMs <= nowMs ? 'NOW' : 'TODAY';
}

/** The sentence a reminder is announced with. */
export function reminderMessage(input: {
  kind: ReminderKind;
  title: string;
  leadName?: string | null;
  dueMs: number;
}): string {
  const at = karachiClock(input.dueMs);
  const who = input.leadName ? ` — ${input.leadName}` : '';
  switch (input.kind) {
    case 'ARRIVAL':
      return `${input.leadName ?? 'A client'} is arriving today at ${at}. ${input.title}`.trim();
    case 'INSTALLMENT':
      return `${input.title}${who}. Contact the client to collect the payment.`;
    default:
      return `Reminder at ${at}: ${input.title}${who}`;
  }
}
