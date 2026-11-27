export const MIN_BUDGET_EGP = 0;
export const MAX_BUDGET_EGP = 100_000;

export type BudgetValidationResult =
  | { ok: true; value: number | null }
  | { ok: false; value?: never; reason: string };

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
      reason: 'Field "budgetMaxEgp" must be a finite number between 0 and 100000, or null.',
    };
  }
  if (raw < MIN_BUDGET_EGP || raw > MAX_BUDGET_EGP) {
    return {
      ok: false,
      reason: `Field "budgetMaxEgp" must be between ${MIN_BUDGET_EGP} and ${MAX_BUDGET_EGP}.`,
    };
  }
  return { ok: true, value: raw };
}

/**
 * Strict normalizer for `budgetMaxEgp`:
 * - `null` / `undefined` -> `null` (no cap)
 * - `0` -> `0` (strict 0 EGP cap)
 * - Finite numbers in [0, 100_000] -> preserved
 * - Invalid values (negative, > 100_000, NaN, Infinity, non-number) -> throws RangeError
 */
export function normalizeBudgetMaxEgp(raw: unknown): number | null {
  const result = validateBudgetMaxEgp(raw);
  if (!result.ok) {
    throw new RangeError(result.reason);
  }
  return result.value;
}

export function formatBudgetDisplay(
  budgetMaxEgp: number | null | undefined,
  language: 'en' | 'ar'
): string {
  const result = validateBudgetMaxEgp(budgetMaxEgp);
  if (!result.ok) {
    return language === 'ar' ? 'ميزانية غير صالحة' : 'Invalid budget';
  }
  if (result.value === null) {
    return language === 'ar' ? 'مرنة / بدون حد أقصى' : 'Flexible / No cap';
  }
  return language === 'ar'
    ? `حتّى ${result.value.toLocaleString()} ج.م`
    : `Up to ${result.value.toLocaleString()} EGP`;
}
