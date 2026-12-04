/**
 * Invoice numbers (owner, 2026-12-04). Every closed deal gets the next number
 * from `config/invoiceCounter`, inside the transaction that closes it, so two
 * deals closed at once can never share one. Older deals have none and print
 * their old receipt reference instead.
 *
 * Dependency-free.
 */

export const INVOICE_COUNTER_PATH = { collection: 'config', doc: 'invoiceCounter' } as const;

/** `INV-00042`. */
export function formatInvoiceNo(n: number | null | undefined): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return null;
  return `INV-${String(Math.floor(n)).padStart(5, '0')}`;
}

/** The reference printed on a deal's invoice: its number, else the old receipt id. */
export function invoiceReference(deal: { id?: string; invoiceNo?: number | null }): string {
  return formatInvoiceNo(deal.invoiceNo) ?? `MRE-${(deal.id ?? '').slice(-6).toUpperCase()}`;
}

/** The number after the stored counter; junk reads as zero. */
export function nextInvoiceNo(stored: unknown): number {
  const n = typeof stored === 'number' && Number.isFinite(stored) && stored > 0 ? Math.floor(stored) : 0;
  return n + 1;
}
