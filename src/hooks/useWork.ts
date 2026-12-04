'use client';

/**
 * Reads for reminders, payment plans and the day sheet (2026-12-04).
 *
 * Every query carries the clause its read rule checks (`lib/db/access`), and
 * goes through the shared live store so two screens asking the same question
 * share one listener. Sorted in memory: these lists are small.
 */

import { useCallback, useMemo } from 'react';
import { collection, query, where, limit, doc, documentId } from '@/lib/db/client';
import { db } from '@/lib/firebase/client';
import { describeLiveError, type FirestoreTimestamp } from './useLeads';
import { useLive } from './useLive';
import { IS_DEMO } from '@/lib/demo/store';
import { timestampMillis } from '@/lib/dates';
import type { ReminderKind } from '@/lib/reminders';
import type { PlanItem } from '@/lib/paymentPlan';
import { normalizeColumns, normalizeProfitLabel, type DailyColumn } from '@/lib/dailyEntries';

export interface ReminderRecord {
  id: string;
  ownerUid: string;
  ownerName?: string;
  kind: ReminderKind;
  title: string;
  note?: string | null;
  dueAt?: FirestoreTimestamp;
  dayKey: string;
  leadId?: string | null;
  leadName?: string | null;
  planId?: string | null;
  status: 'PENDING' | 'DONE';
  notifiedAt?: FirestoreTimestamp | null;
  createdByUid?: string;
  createdByName?: string;
}

export const dueMillis = (r: { dueAt?: unknown }): number => timestampMillis(r.dueAt) ?? 0;

/** One person's reminders: pending, and the latest done ones. */
export function useMyReminders(uid: string | null | undefined) {
  const enabled = !IS_DEMO && Boolean(uid);
  const buildPending = useCallback(
    () => query(collection(db, 'reminders'), where('ownerUid', '==', uid ?? '-'), where('status', '==', 'PENDING'), limit(500)),
    [uid]
  );
  const buildDone = useCallback(
    () => query(collection(db, 'reminders'), where('ownerUid', '==', uid ?? '-'), where('status', '==', 'DONE'), limit(100)),
    [uid]
  );
  const pending = useLive(`reminders:pending:${uid}`, buildPending, enabled, describeLiveError);
  const done = useLive(`reminders:done:${uid}`, buildDone, enabled, describeLiveError);
  return useMemo(
    () => ({
      pending: (pending.rows as unknown as ReminderRecord[]).slice().sort((a, b) => dueMillis(a) - dueMillis(b)),
      done: (done.rows as unknown as ReminderRecord[]).slice().sort((a, b) => dueMillis(b) - dueMillis(a)),
      loading: enabled && pending.loading,
      error: pending.error ?? done.error,
    }),
    [pending, done, enabled]
  );
}

/** Reminders on one lead, whoever they are for — only the ones the reader may see arrive. */
export function useLeadReminders(leadId: string | null | undefined, uid: string | null | undefined) {
  const enabled = !IS_DEMO && Boolean(leadId) && Boolean(uid);
  const build = useCallback(
    () => query(collection(db, 'reminders'), where('leadId', '==', leadId ?? '-'), where('ownerUid', '==', uid ?? '-'), limit(100)),
    [leadId, uid]
  );
  const live = useLive(`reminders:lead:${leadId}:${uid}`, build, enabled, describeLiveError);
  return useMemo(
    () => ({
      reminders: (live.rows as unknown as ReminderRecord[]).slice().sort((a, b) => dueMillis(a) - dueMillis(b)),
      loading: enabled && live.loading,
      error: live.error,
    }),
    [live, enabled]
  );
}

export interface PaymentPlanRecord {
  id: string;
  leadId: string;
  leadName?: string | null;
  clientPhone?: string | null;
  holderUid: string;
  holderName?: string;
  subAdminUid?: string | null;
  items: PlanItem[];
  totalAmount: number;
  paidAmount: number;
  nextDueDayKey?: string | null;
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  notes?: string | null;
  createdByName?: string;
  createdAt?: FirestoreTimestamp;
}

/** The plans a person can see: everybody's for the admin and HR, a team's for a manager, their own otherwise. */
export function usePaymentPlans(role: string | null | undefined, uid: string | null | undefined, companyWide = false) {
  const everyone = role === 'admin' || companyWide;
  const enabled = !IS_DEMO && Boolean(uid) && Boolean(role);
  const buildMain = useCallback(
    () =>
      everyone
        ? query(collection(db, 'paymentPlans'), limit(1000))
        : role === 'subadmin'
          ? query(collection(db, 'paymentPlans'), where('subAdminUid', '==', uid ?? '-'), limit(1000))
          : query(collection(db, 'paymentPlans'), where('holderUid', '==', uid ?? '-'), limit(1000)),
    [everyone, role, uid]
  );
  const buildOwn = useCallback(
    () => query(collection(db, 'paymentPlans'), where('holderUid', '==', uid ?? '-'), limit(1000)),
    [uid]
  );
  const main = useLive(`plans:${everyone ? 'all' : `${role}:${uid}`}`, buildMain, enabled, describeLiveError);
  // A manager holding a plan themselves, on a lead outside any team.
  const own = useLive(`plans:holder:${uid}`, buildOwn, enabled && role === 'subadmin', describeLiveError);
  return useMemo(() => {
    const seen = new Set<string>();
    const plans = [...(main.rows as unknown as PaymentPlanRecord[]), ...(own.rows as unknown as PaymentPlanRecord[])].filter(
      (p) => (seen.has(p.id) ? false : (seen.add(p.id), true))
    );
    return { plans, loading: enabled && main.loading, error: main.error };
  }, [main, own, enabled]);
}

/** The plan on one lead. */
export function useLeadPlan(planId: string | null | undefined) {
  const enabled = !IS_DEMO && Boolean(planId);
  const build = useCallback(
    () => query(collection(db, 'paymentPlans'), where(documentId(), '==', planId ?? '-'), limit(1)),
    [planId]
  );
  const live = useLive(`plan:${planId}`, build, enabled, describeLiveError);
  return useMemo(
    () => ({ plan: (live.rows[0] as unknown as PaymentPlanRecord | undefined) ?? null, loading: enabled && live.loading }),
    [live, enabled]
  );
}

export interface DailyEntryRecord {
  id: string;
  dayKey: string;
  values: Record<string, string | number>;
  createdByUid: string;
  createdByName?: string;
  subAdminUid?: string | null;
  createdAt?: FirestoreTimestamp;
}

/** The day sheet's rows in a range of days (inclusive). Null bounds are open. */
export function useDailyEntries(
  role: string | null | undefined,
  uid: string | null | undefined,
  bounds: { from: string | null; to: string | null },
  companyWide = false
) {
  const everyone = role === 'admin' || companyWide;
  const enabled = !IS_DEMO && Boolean(uid) && Boolean(role);
  const { from, to } = bounds;
  const build = useCallback(() => {
    const scope = everyone
      ? null
      : role === 'subadmin'
        ? where('subAdminUid', '==', uid ?? '-')
        : where('createdByUid', '==', uid ?? '-');
    return query(
      collection(db, 'dailyEntries'),
      scope,
      from ? where('dayKey', '>=', from) : null,
      to ? where('dayKey', '<=', to) : null,
      limit(3000)
    );
  }, [everyone, role, uid, from, to]);
  const live = useLive(`daily:${everyone ? 'all' : `${role}:${uid}`}:${from}:${to}`, build, enabled, describeLiveError);
  return useMemo(() => {
    const rows = (live.rows as unknown as DailyEntryRecord[]).slice().sort(
      (a, b) =>
        a.dayKey.localeCompare(b.dayKey) ||
        (timestampMillis(a.createdAt) ?? Number.MAX_SAFE_INTEGER) - (timestampMillis(b.createdAt) ?? Number.MAX_SAFE_INTEGER)
    );
    return { rows, loading: enabled && live.loading, error: live.error };
  }, [live, enabled]);
}

/** The day sheet's columns. */
export function useDailyConfig() {
  const enabled = !IS_DEMO;
  const build = useCallback(() => query(collection(db, 'dailyEntryConfig'), limit(1)), []);
  const live = useLive('dailyEntryConfig', build, enabled, describeLiveError);
  return useMemo(() => {
    const row = live.rows.find((r) => r.id === 'main') as Record<string, unknown> | undefined;
    const columns: DailyColumn[] = normalizeColumns(row?.columns ?? []);
    return { columns, profitLabel: normalizeProfitLabel(row?.profitLabel), loading: enabled && live.loading };
  }, [live, enabled]);
}

// Kept for callers that want a single document reference.
export const dailyConfigRef = () => doc(db, 'dailyEntryConfig', 'main');
