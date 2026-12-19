// Pots ("Töpfe"): journal with running balance, forward planning with forecast, goal month, year overview.

export const DEPOSIT_AREA = 'Einzahlung';
/** Area of the booking that an "Abgleich" (reconciliation) writes. */
export const RECONCILE_AREA = 'Abgleich';

const MONTH_NAMES = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

/** "2026-12" + 1 -> "2027-01" */
export function addMonths(month, count) {
  const [year, mon] = month.split('-').map(Number);
  const index = year * 12 + (mon - 1) + count;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** "2026-12" -> "Dezember 2026" */
export function monthLabel(month) {
  const [year, mon] = month.split('-').map(Number);
  return `${MONTH_NAMES[mon - 1]} ${year}`;
}

export function monthName(month) {
  return MONTH_NAMES[Number(month.split('-')[1]) - 1];
}

/** "2026-12-03" -> "03.12.2026" */
export function formatDate(date) {
  const [year, mon, day] = date.split('-');
  return `${day}.${mon}.${year}`;
}

function stableSortBy(entries, key) {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (a.entry[key] < b.entry[key] ? -1 : a.entry[key] > b.entry[key] ? 1 : a.index - b.index))
    .map(({ entry }) => entry);
}

/** Journal of a pot, by date (same day: order of entry), each row with its running balance. */
export function journalRows(doc, potId) {
  let balance = 0;
  return stableSortBy(doc.journal.filter((entry) => entry.pot === potId), 'date').map((entry) => {
    balance += entry.in - entry.out;
    return { ...entry, balance };
  });
}

export function potBalance(doc, potId) {
  return doc.journal
    .filter((entry) => entry.pot === potId)
    .reduce((balance, entry) => balance + entry.in - entry.out, 0);
}

/** Planned entries of a pot by month, each with the forecast balance, starting at the journal balance. */
export function forecastRows(doc, potId) {
  const start = potBalance(doc, potId);
  let balance = start;
  const rows = stableSortBy(doc.plan.filter((entry) => entry.pot === potId), 'month').map((entry) => {
    balance += entry.in - entry.out;
    return { ...entry, balance };
  });
  return { start, rows, end: balance };
}

/**
 * When is the balance goal reached?
 * - none: the pot has no goal
 * - reached: the journal balance already is at or above the goal
 * - planned: first month whose forecast balance at the end of the month reaches the goal
 * - extrapolated: not within the plan; continued with the monthly deposit after the last planned month
 * - never: not within the plan and no monthly deposit (or not within 100 years)
 */
export function goalStatus(doc, potId, currentMonth) {
  const pot = doc.pots.find((candidate) => candidate.id === potId);
  if (!pot || pot.goal === null) return { status: 'none' };
  const { start, rows, end } = forecastRows(doc, potId);
  if (start >= pot.goal) return { status: 'reached' };

  for (let index = 0; index < rows.length; index += 1) {
    const lastOfMonth = index === rows.length - 1 || rows[index + 1].month !== rows[index].month;
    if (lastOfMonth && rows[index].balance >= pot.goal) return { status: 'planned', month: rows[index].month };
  }

  if (pot.series?.length || pot.monthlyDeposit <= 0) return { status: 'never' };
  let month = rows.length && rows[rows.length - 1].month > currentMonth ? rows[rows.length - 1].month : currentMonth;
  let balance = end;
  for (let step = 0; step < 1200; step += 1) {
    month = addMonths(month, 1);
    balance += pot.monthlyDeposit;
    if (balance >= pot.goal) return { status: 'extrapolated', month };
  }
  return { status: 'never' };
}

/**
 * Proposed plan entries (without id) for the monthly budget deposit, one per month starting at fromMonth.
 * A month is skipped if a deposit is already planned or already booked (journal entry with area "Einzahlung").
 */
export function suggestDeposits(doc, potId, fromMonth, count) {
  const pot = doc.pots.find((candidate) => candidate.id === potId);
  if (!pot || pot.monthlyDeposit <= 0) return [];
  const taken = new Set([
    ...doc.plan.filter((entry) => entry.pot === potId && entry.deposit).map((entry) => entry.month),
    ...doc.journal
      .filter((entry) => entry.pot === potId && entry.area === DEPOSIT_AREA)
      .map((entry) => entry.date.slice(0, 7)),
  ]);
  const proposals = [];
  for (let step = 0; step < count; step += 1) {
    const month = addMonths(fromMonth, step);
    if (taken.has(month)) continue;
    proposals.push({
      pot: potId,
      month,
      what: `Budget ${monthName(month)}`,
      in: pot.monthlyDeposit,
      out: 0,
      open: false,
      deposit: true,
      note: '',
    });
  }
  return proposals;
}

/** The journal entry (without id) that results from a planned entry being paid on a date. */
export function journalFromPlan(planEntry, date) {
  const entry = {
    pot: planEntry.pot,
    date,
    what: planEntry.what,
    area: planEntry.deposit ? DEPOSIT_AREA : planEntry.area ?? '',
    in: planEntry.in,
    out: planEntry.out,
    note: planEntry.note,
    attachments: (planEntry.attachments ?? []).map((attachment) => ({ ...attachment })),
  };
  if (planEntry.statement) entry.statement=planEntry.statement;
  if (planEntry.dates?.length) entry.dates = planEntry.dates.map((item) => ({ ...item }));
  return entry;
}

/** Balance of a pot on a day (JJJJ-MM-TT): everything booked up to and including it. */
export function balanceAt(doc, potId, date) {
  return doc.journal
    .filter((entry) => entry.pot === potId && entry.date <= date)
    .reduce((balance, entry) => balance + entry.in - entry.out, 0);
}

/**
 * Reconciliation like in YNAB: "On this day there really are 220.35 in the pot."
 * Returns the booking (without id) that makes the journal agree, plus the figures behind it.
 * A difference of 0 gives a booking without amount; it only records that the balance was checked.
 */
export function reconcile(doc, potId, counted, date, { what = 'Abgleich', note = '' } = {}) {
  const expected = balanceAt(doc, potId, date);
  const difference = counted - expected;
  return {
    expected,
    counted,
    difference,
    entry: {
      pot: potId,
      date,
      what,
      area: RECONCILE_AREA,
      in: Math.max(difference, 0),
      out: Math.max(-difference, 0),
      note,
      attachments: [],
    },
  };
}

/** The last reconciliation of a pot: its date and the balance right after it, or null if there was none. */
export function lastReconciliation(doc, potId) {
  const rows = journalRows(doc, potId).filter((row) => row.area === RECONCILE_AREA);
  const last = rows[rows.length - 1];
  return last ? { date: last.date, balance: last.balance } : null;
}

/**
 * The entries of a pot grouped by area ("Bereich"), for the overview: what came in and went out in the journal,
 * and what is planned (net: in minus out). Areas without a name are one group with area "".
 * Largest spending first, then by name.
 */
export function areaOverview(doc, potId) {
  const areas = new Map();
  const get = (area) => {
    if (!areas.has(area)) areas.set(area, { area, count: 0, in: 0, out: 0, balance: 0, plannedCount: 0, planned: 0 });
    return areas.get(area);
  };
  for (const entry of doc.journal.filter((item) => item.pot === potId)) {
    const row = get(entry.area ?? '');
    row.count += 1;
    row.in += entry.in;
    row.out += entry.out;
    row.balance += entry.in - entry.out;
  }
  for (const entry of doc.plan.filter((item) => item.pot === potId)) {
    const row = get(entry.area ?? '');
    row.plannedCount += 1;
    row.planned += entry.in - entry.out;
  }
  return [...areas.values()].sort((a, b) => b.out - a.out || (a.area < b.area ? -1 : a.area > b.area ? 1 : 0));
}

/** Per calendar year: paid in, spent, balance at the end of the year. */
export function yearOverview(doc, potId) {
  const years = new Map();
  for (const row of journalRows(doc, potId)) {
    const year = row.date.slice(0, 4);
    const entry = years.get(year) ?? { year, in: 0, out: 0, balance: 0 };
    entry.in += row.in;
    entry.out += row.out;
    entry.balance = row.balance;
    years.set(year, entry);
  }
  return [...years.values()];
}
