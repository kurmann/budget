// Budget arithmetic. A row is converted through its exact amount per year: week x 52, month x 12, year x 1.

import { divRound } from './money.js?v=0.11.0';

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

/** Adds up rows of { week, month, year }: every column is the sum of the rows shown above it. */
function addUp(rows) {
  return rows.reduce(
    (total, row) => ({ week: total.week + row.week, month: total.month + row.month, year: total.year + row.year }),
    { week: 0, month: 0, year: 0 },
  );
}

const minus = (a, b) => ({ week: a.week - b.week, month: a.month - b.month, year: a.year - b.year });

/**
 * Each row is rounded to the Rappen on its own; subtotals and totals are the sum of the rounded rows, so that
 * every column adds up on paper (and "Nicht verplant" is income minus budget as shown). The yearly column is exact
 * in any case. A monthly figure times 12 can therefore differ from the yearly figure by a few Rappen, as in each row.
 */
export function summarize(doc) {
  const withValues = (entry) => ({ ...entry, values: convert(entry.amount, entry.rhythm) });
  const income = doc.income.map(withValues);
  const groups = groupNames(doc.items).map((name) => {
    const items = doc.items.filter((item) => item.group === name).map(withValues);
    return { name, items, total: addUp(items.map((item) => item.values)) };
  });
  const incomeTotal = addUp(income.map((entry) => entry.values));
  const budgetTotal = addUp(groups.map((group) => group.total));
  return { income, incomeTotal, groups, budgetTotal, unplanned: minus(incomeTotal, budgetTotal) };
}
