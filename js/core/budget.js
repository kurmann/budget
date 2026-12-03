// Budget arithmetic. Everything is derived from the exact amount per year,
// so week, month and year never drift apart: week x 52, month x 12, year x 1.

import { divRound } from './money.js?v=0.2.1';

export const RHYTHMS = ['week', 'month', 'year'];
export const RHYTHM_LABELS = { week: 'pro Woche', month: 'pro Monat', year: 'pro Jahr' };

const PER_YEAR = { week: 52, month: 12, year: 1 };

export function perYear(amount, rhythm) {
  const factor = PER_YEAR[rhythm];
  if (!factor) throw new Error(`Unbekannter Rhythmus: ${rhythm}`);
  return amount * factor;
}

/** { week, month, year } in Rappen, rounded to the Rappen, from an exact yearly amount. */
export function spread(yearly) {
  return { week: divRound(yearly, 52), month: divRound(yearly, 12), year: yearly };
}

/** An amount in its rhythm, shown per week, month and year (week -> month is x52 / 12). */
export function convert(amount, rhythm) {
  return spread(perYear(amount, rhythm));
}

/** Group names in order of first appearance. */
export function groupNames(items) {
  return [...new Set(items.map((item) => item.group))];
}

/**
 * Totals are computed from exact yearly sums and only then rounded;
 * a total per month can therefore differ by a Rappen from the sum of the rounded rows.
 */
export function summarize(doc) {
  const sum = (entries) => entries.reduce((total, entry) => total + perYear(entry.amount, entry.rhythm), 0);
  const withValues = (entry) => ({ ...entry, values: convert(entry.amount, entry.rhythm) });

  const groups = groupNames(doc.items).map((name) => {
    const items = doc.items.filter((item) => item.group === name);
    return { name, items: items.map(withValues), total: spread(sum(items)) };
  });
  const incomeYear = sum(doc.income);
  const budgetYear = sum(doc.items);
  return {
    income: doc.income.map(withValues),
    incomeTotal: spread(incomeYear),
    groups,
    budgetTotal: spread(budgetYear),
    unplanned: spread(incomeYear - budgetYear),
  };
}
