/**
 * The answers a client gave on the ad's form, as people should read them.
 *
 * Meta sends a custom question as its field key and a multiple-choice answer
 * as its option key — `aap_ki_file_ki_kitni_payment_ho_chuki_hai?` →
 * `aadhi_se_kam`. Intake stores them on `lead.customFields` beside the
 * columns every Meta folder carries (campaign, ad, submitted…), which the lead
 * already shows elsewhere. Owner, 2026-12-07: the answers reached WhatsApp but
 * the CRM showed only the number.
 *
 * Pure and dependency-free, so the plain strip-types test runner can load it.
 */

/** Folder columns that describe the ad, not the client's answers. */
const NOT_ANSWERS = new Set(
  ['full name', 'name', 'phone number', 'phone', 'email', 'city', 'campaign', 'ad', 'ad set', 'form', 'submitted']
);

/** `aadhi_se_kam` → `Aadhi se kam`; an ordinary sentence is left alone. */
export function readableFormText(raw: string): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (/\s/.test(text) && !text.includes('_')) return text;
  const spaced = text.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export interface FormAnswer {
  question: string;
  answer: string;
}

/** The client's answers, in the order they were stored, readable. */
export function formAnswers(customFields: Record<string, unknown> | null | undefined): FormAnswer[] {
  if (!customFields || typeof customFields !== 'object') return [];
  const out: FormAnswer[] = [];
  for (const [key, value] of Object.entries(customFields)) {
    if (NOT_ANSWERS.has(key.trim().toLowerCase())) continue;
    const answer = readableFormText(String(value ?? ''));
    const question = readableFormText(key);
    if (question && answer) out.push({ question, answer });
  }
  return out;
}

/** The lead's email, or the one the form carried when intake left it blank. */
export function formEmail(
  email: string | null | undefined,
  customFields: Record<string, unknown> | null | undefined
): string | null {
  if (email) return email;
  const fromForm = customFields?.Email ?? customFields?.email;
  return typeof fromForm === 'string' && fromForm.trim() ? fromForm.trim() : null;
}
