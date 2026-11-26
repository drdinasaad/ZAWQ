export const MIN_BUDGET_EGP = 0;
export const MAX_BUDGET_EGP = 100_000;

export type BudgetValidationResult =
  | { ok: true; value: number | null }
  | { ok: false; value: null; reason: string };

/**
 * Authoritative shared validation for `budgetMaxEgp`:
 * - `null` or `undefined` => Flexible / no budget cap (`null`).
 * - `0` => Strict 0 EGP cap (only free / 0 EGP items are within cap; NEVER coerced to `null`).
 * - Finite numbers in [0, 100_000] => Valid numeric cap.
 * - Negative numbers, > 100_000, NaN, Infinity, strings, booleans, objects => Rejected.
 */
export function validateBudgetMaxEgp(raw: unknown): BudgetValidationResult {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return {
      ok: false,
      value: null,
      reason: 'Field "budgetMaxEgp" must be a finite number between 0 and 100000, or null.',
    };
  }
  if (raw < MIN_BUDGET_EGP || raw > MAX_BUDGET_EGP) {
    return {
      ok: false,
      value: null,
      reason: `Field "budgetMaxEgp" must be between ${MIN_BUDGET_EGP} and ${MAX_BUDGET_EGP}.`,
    };
  }
  return { ok: true, value: raw };
}

/**
 * Safe normalizer for stored/local Taste DNA profiles:
 * Preserves `0` explicitly and falls back to `null` only on null/undefined/invalid values.
 */
export function normalizeBudgetMaxEgp(raw: unknown): number | null {
  const result = validateBudgetMaxEgp(raw);
  return result.ok ? result.value : null;
}

export function formatBudgetDisplay(
  budgetMaxEgp: number | null | undefined,
  language: 'en' | 'ar'
): string {
  const normalized = normalizeBudgetMaxEgp(budgetMaxEgp);
  if (normalized === null) {
    return language === 'ar' ? 'مرنة / بدون حد أقصى' : 'Flexible / No cap';
  }
  return language === 'ar'
    ? `حتّى ${normalized.toLocaleString()} ج.م`
    : `Up to ${normalized.toLocaleString()} EGP`;
}
