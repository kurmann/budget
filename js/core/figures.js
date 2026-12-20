// Figures for the report, drawn like in an old schoolbook: line drawings with hatching.
// Pure functions that return SVG text. The shapes go into a group with the filter "wob"
// (a slightly wobbling line, see FIGURE_DEFS); the lettering stays outside so it remains readable.
// Only presentation attributes are used, no inline styles (the page forbids them by policy).

import { divRound } from './money.js?v=0.11.0';
import { addMonths, forecastRows, journalRows } from './pots.js?v=0.11.0';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** Patterns and the wobble filter, to be placed once in the page. */
export const FIGURE_DEFS =
  '<svg class="fig-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>' +
  '<pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
  '<line x1="0" y1="0" x2="0" y2="5" stroke="currentColor" stroke-width="0.9"/></pattern>' +
  '<filter id="wob" x="-5%" y="-5%" width="110%" height="110%">' +
  '<feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="4" result="n"/>' +
  '<feDisplacementMap in="SourceGraphic" in2="n" scale="2.4"/></filter>' +
  '</defs></svg>';

/** Whole francs with apostrophes, for the lettering of a figure: 170050 -> "1'701" */
export function francs(rappen) {
  const value = divRound(rappen, 100);
  return `${value < 0 ? '−' : ''}${String(Math.abs(value)).replace(/\B(?=(\d{3})+(?!\d))/g, "'")}`;
}

function esc(text) {
  return String(text).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
}

/** A "nice" step (1, 2, 5 times a power of ten) so that about four ticks fit into the span. */
function niceStep(span) {
  const rough = span / 4;
  const power = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  return [1, 2, 5, 10].map((factor) => factor * power).find((step) => step >= rough) ?? 10 * power;
}

/**
 * Column chart.
 * @param {Array<{label: string, value: number, dashed?: boolean}>} columns  values in Rappen;
 *        dashed columns are drawn as a dashed outline (planned), the others hatched (actual)
 * @param {{goal?: number|null, goalLabel?: string, ariaLabel: string}} options
 */
export function columnChart(columns, { goal = null, goalLabel = 'Saldoziel', ariaLabel }) {
  const W = 640;
  const H = 210;
  const left = 58;
  const right = W - 14;
  const top = 26;
  const bottom = 168;
  const values = columns.map((column) => column.value).concat(goal ?? 0, 0);
  const step = niceStep(Math.max(...values) - Math.min(...values) || 100);
  const max = Math.max(step, Math.ceil(Math.max(...values) / step) * step);
  const min = Math.min(0, Math.floor(Math.min(...values) / step) * step);
  const y = (value) => bottom - ((value - min) / (max - min)) * (bottom - top);
  const slot = (right - left - 16) / Math.max(columns.length, 1);
  const width = Math.min(38, slot * 0.62);

  let shapes = '';
  let letters = '';
  for (let tick = min; tick <= max; tick += step) {
    if (tick !== 0) {
      shapes += `<line x1="${left}" y1="${y(tick)}" x2="${right - 8}" y2="${y(tick)}" stroke="currentColor" stroke-width="0.6" stroke-dasharray="1 5"/>`;
    }
    letters += `<text x="${left - 7}" y="${y(tick) + 3.5}" font-size="10" text-anchor="end">${francs(tick)}</text>`;
  }
  // Axes with arrowheads.
  shapes +=
    `<path d="M${left} ${bottom + 4} V${top - 12} M${left - 4} ${top - 5} L${left} ${top - 13} L${left + 4} ${top - 5}" fill="none" stroke="currentColor" stroke-width="1.5"/>` +
    `<path d="M${left - 4} ${y(0)} H${right} M${right - 7} ${y(0) - 4} L${right + 1} ${y(0)} L${right - 7} ${y(0) + 4}" fill="none" stroke="currentColor" stroke-width="1.5"/>`;

  columns.forEach((column, index) => {
    const x = left + 12 + slot * index + (slot - width) / 2;
    const y0 = y(0);
    const y1 = y(column.value);
    const rectTop = Math.min(y0, y1);
    const height = Math.max(Math.abs(y1 - y0), 0.5);
    shapes += column.dashed
      ? `<rect x="${x}" y="${rectTop}" width="${width}" height="${height}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="5 3"/>`
      : `<rect x="${x}" y="${rectTop}" width="${width}" height="${height}" fill="url(#hatch)" stroke="currentColor" stroke-width="1.5"/>`;
    const above = column.value >= 0;
    letters += `<text x="${x + width / 2}" y="${above ? y1 - 4 : y1 + 11}" font-size="10" font-weight="700" text-anchor="middle">${francs(column.value)}</text>`;
    letters += `<text x="${x + width / 2}" y="${bottom + 18}" font-size="10" text-anchor="middle">${esc(column.label)}</text>`;
  });

  if (goal !== null) {
    shapes += `<line x1="${left}" y1="${y(goal)}" x2="${right - 8}" y2="${y(goal)}" stroke="currentColor" stroke-width="1.4" stroke-dasharray="12 4 2 4"/>`;
    letters += `<text x="${right - 8}" y="${y(goal) - 5}" font-size="10" text-anchor="end">${esc(goalLabel)} ${francs(goal)}</text>`;
  }
  return (
    `<svg class="fig" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(ariaLabel)}">` +
    `<g filter="url(#wob)">${shapes}</g>${letters}</svg>`
  );
}

/** "2026-12" -> "Dez 26" */
export function monthShort(month) {
  return `${MONTHS_SHORT[Number(month.slice(5)) - 1]} ${month.slice(2, 4)}`;
}

/**
 * Balance of a pot at the end of each month: booked months from the journal, then the months of the plan.
 * A month counts as planned as soon as the plan has an entry in it. At most `past` booked and `ahead` planned months.
 */
export function balanceSeries(doc, potId, { past = 6, ahead = 8 } = {}) {
  const journal = journalRows(doc, potId);
  const forecast = forecastRows(doc, potId);
  if (!journal.length && !forecast.rows.length) return [];
  const planMonths = new Map(forecast.rows.map((row) => [row.month, row.balance]));
  const firstPlan = forecast.rows[0]?.month ?? null;
  const lastJournal = journal.length ? journal[journal.length - 1].date.slice(0, 7) : null;

  const booked = [];
  if (journal.length) {
    const balances = new Map(journal.map((row) => [row.date.slice(0, 7), row.balance]));
    let balance = 0;
    for (let month = journal[0].date.slice(0, 7); month <= lastJournal; month = addMonths(month, 1)) {
      balance = balances.get(month) ?? balance;
      if (firstPlan === null || month < firstPlan) booked.push({ month, value: balance, dashed: false });
    }
  }
  const planned = [];
  if (firstPlan) {
    const lastPlan = forecast.rows[forecast.rows.length - 1].month;
    let balance = forecast.start;
    for (let month = firstPlan; month <= lastPlan; month = addMonths(month, 1)) {
      balance = planMonths.get(month) ?? balance;
      planned.push({ month, value: balance, dashed: true });
    }
  }
  return [...booked.slice(-past), ...planned.slice(0, ahead)].map((entry) => ({ ...entry, label: monthShort(entry.month) }));
}
