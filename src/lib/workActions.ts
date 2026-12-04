"use client";

/**
 * Client wrappers for invoices, reminders, payment plans and the day sheet
 * (2026-12-04). The demo build has no database for these and says so rather
 * than pretending to save.
 */

import { IS_DEMO } from "@/lib/demo/store";
import type { ActionResult } from "@/lib/actionResult";
import { createInvoice as _createInvoice, type InvoiceInput } from "@/app/actions/closedDeals";
import {
  createReminder as _createReminder,
  setReminderDone as _setReminderDone,
  snoozeReminder as _snoozeReminder,
  deleteReminder as _deleteReminder,
  type ReminderInput,
} from "@/app/actions/reminders";
import {
  savePaymentPlan as _savePaymentPlan,
  recordPlanPayment as _recordPlanPayment,
  cancelPaymentPlan as _cancelPaymentPlan,
  type PaymentPlanInput,
} from "@/app/actions/paymentPlans";
import {
  saveDailyColumns as _saveDailyColumns,
  saveDailyEntry as _saveDailyEntry,
  deleteDailyEntry as _deleteDailyEntry,
} from "@/app/actions/dailyEntries";
import type { DailyColumn } from "@/lib/dailyEntries";

export type { InvoiceInput, ReminderInput, PaymentPlanInput };

const DEMO: { ok: false; error: string } = { ok: false, error: "Not available in the demo." };
const demoRefuse = async <T,>(): Promise<ActionResult<T>> => DEMO;

export const createInvoice = (token: string, input: InvoiceInput) =>
  IS_DEMO ? demoRefuse<Awaited<ReturnType<typeof _createInvoice>> extends ActionResult<infer T> ? T : never>() : _createInvoice(token, input);

export const createReminder = (token: string, input: ReminderInput) =>
  IS_DEMO ? demoRefuse<{ id: string }>() : _createReminder(token, input);
export const setReminderDone = (token: string, id: string, done = true) =>
  IS_DEMO ? demoRefuse<void>() : _setReminderDone(token, id, done);
export const snoozeReminder = (token: string, id: string, day: string, time?: string) =>
  IS_DEMO ? demoRefuse<void>() : _snoozeReminder(token, id, day, time);
export const deleteReminder = (token: string, id: string) =>
  IS_DEMO ? demoRefuse<void>() : _deleteReminder(token, id);

export const savePaymentPlan = (token: string, input: PaymentPlanInput) =>
  IS_DEMO ? demoRefuse<{ planId: string; reminders: number }>() : _savePaymentPlan(token, input);
export const recordPlanPayment = (token: string, planId: string, index: number, amount: number, dayKey: string) =>
  IS_DEMO ? demoRefuse<{ settled: boolean; itemPaid: boolean }>() : _recordPlanPayment(token, planId, index, amount, dayKey);
export const cancelPaymentPlan = (token: string, planId: string) =>
  IS_DEMO ? demoRefuse<void>() : _cancelPaymentPlan(token, planId);

export const saveDailyColumns = (token: string, input: { columns: DailyColumn[]; profitLabel?: string }) =>
  IS_DEMO ? demoRefuse<{ columns: DailyColumn[] }>() : _saveDailyColumns(token, input);
export const saveDailyEntry = (token: string, input: { id?: string | null; dayKey: string; values: Record<string, unknown> }) =>
  IS_DEMO ? demoRefuse<{ id: string }>() : _saveDailyEntry(token, input);
export const deleteDailyEntry = (token: string, id: string) =>
  IS_DEMO ? demoRefuse<void>() : _deleteDailyEntry(token, id);
