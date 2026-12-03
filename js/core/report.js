// The printable report: typewriter setting on A4 sheets, figures like in an old schoolbook.
// Returns HTML text; no DOM. The date of the report ("Stand") is the only "today" in it and
// is never written into the cassette.

import { RHYTHM_LABELS, summarize } from './budget.js?v=0.2.1';
import { formatAmount } from './money.js?v=0.2.1';
import { forecastRows, formatDate, goalStatus, journalRows, monthLabel, potBalance, yearOverview } from './pots.js?v=0.2.1';
import { FIGURE_DEFS, balanceSeries, columnChart } from './figures.js?v=0.2.1';

export function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

const two = (number) => String(number).padStart(2, '0');

function num(rappen, { blank = false } = {}) {
  return `<td class="num${rappen < 0 ? ' neg' : ''}">${blank && rappen === 0 ? '' : formatAmount(rappen)}</td>`;
}

function lead(label, rappenOrText) {
  const isAmount = typeof rappenOrText === 'number';
  const value = isAmount ? formatAmount(rappenOrText) : esc(rappenOrText);
  return `<div class="lead"><span>${esc(label)}</span><i></i><b${isAmount && rappenOrText < 0 ? ' class="neg"' : ''}>${value}</b></div>`;
}

function note(text) {
  return text ? `<small>${esc(text)}</small>` : '';
}

function table(head, body, className = '') {
  return `<table class="${className}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/** Wording for the goal of a pot. */
export function goalText(doc, pot, currentMonth) {
  const goal = goalStatus(doc, pot.id, currentMonth);
  switch (goal.status) {
    case 'none': return 'kein Saldoziel gesetzt';
    case 'reached': return 'erreicht';
    case 'planned': return `laut Planung im ${monthLabel(goal.month)}`;
    case 'extrapolated': return `nach der Planung, mit ${formatAmount(pot.monthlyDeposit)} pro Monat weitergerechnet: ${monthLabel(goal.month)}`;
    default: return 'mit dieser Planung nicht erreichbar';
  }
}

function budgetPart(doc, figure) {
  const summary = summarize(doc);
  const incomeRows = summary.income
    .map((entry) => `<tr><td class="what">${esc(entry.name)}${note(entry.note)}</td><td>${formatAmount(entry.amount)} ${RHYTHM_LABELS[entry.rhythm]}</td>${num(entry.values.month)}${num(entry.values.year)}</tr>`)
    .join('');
  const itemRows = summary.groups
    .map(
      (group, index) =>
        `<tr class="group"><td colspan="5">${two(index + 1)} ${esc(group.name)}</td></tr>` +
        group.items
          .map((entry) => `<tr><td class="what">${esc(entry.name)}${note(entry.note)}</td><td>${formatAmount(entry.amount)} ${RHYTHM_LABELS[entry.rhythm]}</td>${num(entry.values.week)}${num(entry.values.month)}${num(entry.values.year)}</tr>`)
          .join('') +
        `<tr class="subtotal"><td colspan="2">Zwischentotal ${esc(group.name)}</td>${num(group.total.week)}${num(group.total.month)}${num(group.total.year)}</tr>`,
    )
    .join('');
  const chart = summary.groups.length
    ? `<figure class="keep">${columnChart(
        summary.groups.map((group, index) => ({ label: two(index + 1), value: group.total.month })),
        { ariaLabel: 'Säulendiagramm: Budget pro Monat nach Gruppen' },
      )}<figcaption class="cap"><b>Abb. ${figure.next()}</b> Budget pro Monat nach Gruppen, in Franken. Die Nummer unter jeder Säule steht in der Liste vor dem Namen der Gruppe.</figcaption></figure>`
    : '';

  return `<section class="report-part">
    <h2>Budget <small>pro Monat und pro Jahr</small></h2>
    <div class="leads keep">
      ${lead('Einnahmen pro Monat', summary.incomeTotal.month)}
      ${lead('Budget pro Monat', summary.budgetTotal.month)}
      ${lead('Nicht verplant pro Monat', summary.unplanned.month)}
      ${lead('Einnahmen pro Jahr', summary.incomeTotal.year)}
      ${lead('Budget pro Jahr', summary.budgetTotal.year)}
      ${lead('Nicht verplant pro Jahr', summary.unplanned.year)}
    </div>
    ${chart}
    <h3>Einnahmen</h3>
    ${summary.income.length
      ? table('<th>Einnahme</th><th>Betrag</th><th class="num">Monat</th><th class="num">Jahr</th>',
          `${incomeRows}<tr class="total"><td colspan="2">Total Einnahmen</td>${num(summary.incomeTotal.month)}${num(summary.incomeTotal.year)}</tr>`)
      : '<p class="empty">Keine Einnahmen erfasst.</p>'}
    <h3>Budgetposten</h3>
    ${summary.groups.length
      ? table('<th>Posten</th><th>Betrag</th><th class="num">Woche</th><th class="num">Monat</th><th class="num">Jahr</th>',
          `${itemRows}<tr class="total"><td colspan="2">Total Budget</td>${num(summary.budgetTotal.week)}${num(summary.budgetTotal.month)}${num(summary.budgetTotal.year)}</tr>` +
          `<tr class="subtotal"><td colspan="2">Nicht verplant</td>${num(summary.unplanned.week)}${num(summary.unplanned.month)}${num(summary.unplanned.year)}</tr>`)
      : '<p class="empty">Keine Budgetposten erfasst.</p>'}
    <p class="cap">Umgerechnet wird über das Jahr: Woche mal 52, Monat mal 12. Totale sind aus den genauen Jahresbeträgen gerechnet und erst dann gerundet.</p>
  </section>`;
}

function potPart(doc, pot, currentMonth, figure) {
  const journal = journalRows(doc, pot.id);
  const forecast = forecastRows(doc, pot.id);
  const wishes = doc.wishes.filter((wish) => wish.pot === pot.id);
  const years = yearOverview(doc, pot.id);
  const balance = potBalance(doc, pot.id);
  const series = balanceSeries(doc, pot.id);

  const chart = series.length
    ? `<figure class="keep">${columnChart(series, { goal: pot.goal, ariaLabel: `Säulendiagramm: Saldo des Topfs ${pot.name} je Monat` })}<figcaption class="cap"><b>Abb. ${figure.next()}</b> Saldo am Ende jedes Monats, in Franken. Schraffiert: gebucht laut Journal, gestrichelt: Prognose laut Vorausplanung.${pot.goal !== null ? ' Die Strichpunktlinie ist das Saldoziel.' : ''}</figcaption></figure>`
    : '';

  const journalBody = journal
    .map((row) => `<tr><td class="nowrap">${formatDate(row.date)}</td><td class="what">${esc(row.what)}${note(row.note)}</td><td>${esc(row.area)}</td>${num(row.in, { blank: true })}${num(row.out, { blank: true })}${num(row.balance)}<td class="num">${row.attachments.length || ''}</td></tr>`)
    .join('');
  const planBody = forecast.rows
    .map((row) => `<tr><td class="bx">[ ]</td><td class="nowrap">${monthLabel(row.month)}</td><td class="what">${esc(row.what)}${row.open ? ' <span class="open">(offen, Annahme)</span>' : ''}${note(row.note)}</td>${num(row.in, { blank: true })}${num(row.out, { blank: true })}${num(row.balance)}</tr>`)
    .join('');

  return `<section class="report-part">
    <h2>Topf ${esc(pot.name)} <small>${esc(pot.note)}</small></h2>
    <div class="leads keep">
      ${lead('Einzahlung pro Monat', pot.monthlyDeposit)}
      ${pot.goal !== null ? lead('Saldoziel', pot.goal) : ''}
      ${lead('Saldo laut Journal', balance)}
      ${lead('Saldoziel erreicht', goalText(doc, pot, currentMonth))}
    </div>
    ${balance < 0 ? '<p class="keep"><b>Der Saldo ist negativ:</b> Der Topf ist im Moment überzogen.</p>' : ''}
    ${chart}
    <h3>Journal</h3>
    ${journal.length
      ? table('<th>Datum</th><th>Was</th><th>Bereich</th><th class="num">Ein</th><th class="num">Aus</th><th class="num">Saldo</th><th class="num">Belege</th>', journalBody)
      : '<p class="empty">Noch keine Buchungen.</p>'}
    <h3>Vorausplanung</h3>
    ${forecast.rows.length
      ? table('<th></th><th>Monat</th><th>Was</th><th class="num">Ein</th><th class="num">Aus</th><th class="num">Prognose</th>',
          `<tr class="start-row"><td></td><td>Ausgangslage</td><td>Saldo laut Journal</td><td></td><td></td>${num(forecast.start)}</tr>${planBody}`)
        + '<p class="cap">Das Kästchen ist zum Ankreuzen von Hand, sobald ein Eintrag bezahlt oder eingegangen ist.</p>'
      : '<p class="empty">Nichts geplant.</p>'}
    <div class="keep">
      <h3>Wunschliste <small>noch ohne Termin</small></h3>
      ${wishes.length
        ? table('<th>Was</th><th class="num">Schätzung</th><th>Stand</th>',
            wishes.map((wish) => `<tr><td class="what">${esc(wish.what)}${note(wish.note)}</td><td class="num">${wish.estimate === null ? 'offen' : formatAmount(wish.estimate)}</td><td>${esc(wish.status)}</td></tr>`).join(''))
        : '<p class="empty">Keine Wünsche.</p>'}
    </div>
    <div class="keep">
      <h3>Jahresübersicht</h3>
      ${years.length
        ? table('<th>Jahr</th><th class="num">Eingezahlt</th><th class="num">Ausgegeben</th><th class="num">Saldo Ende Jahr</th>',
            years.map((year) => `<tr><td>${year.year}</td>${num(year.in)}${num(year.out)}${num(year.balance)}</tr>`).join(''))
        : '<p class="empty">Noch keine Buchungen.</p>'}
    </div>
  </section>`;
}

/**
 * @param {object} doc
 * @param {{scope: string, date: string, pageBreak: boolean}} options
 *   scope: "all", "budget" or the id of a pot; date: the day of the report, JJJJ-MM-TT;
 *   pageBreak: every part (budget, each pot) starts on a new page
 */
export function reportHtml(doc, { scope = 'all', date, pageBreak = true }) {
  const currentMonth = date.slice(0, 7);
  let count = 0;
  const figure = { next: () => (count += 1) };
  const pots = scope === 'all' ? doc.pots : doc.pots.filter((pot) => pot.id === scope);
  const parts = [
    scope === 'all' || scope === 'budget' ? budgetPart(doc, figure) : '',
    ...pots.map((pot) => potPart(doc, pot, currentMonth, figure)),
  ];
  const subject =
    scope === 'all' ? 'Budget und Töpfe' : scope === 'budget' ? 'Budget' : `Topf ${pots[0]?.name ?? ''}`;
  return `<article class="report${pageBreak ? ' report-breaks' : ''}">
    ${FIGURE_DEFS}
    <header class="memo">
      <h1>${esc(doc.title)}</h1>
      <dl>
        <dt>Betreff:</dt><dd>${esc(subject)}</dd>
        <dt>Stand:</dt><dd>${formatDate(date)}</dd>
        <dt>Beträge:</dt><dd>in ${esc(doc.currency)}</dd>
      </dl>
    </header>
    ${parts.join('')}
  </article>`;
}
