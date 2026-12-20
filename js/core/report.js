import { isInventory, isPotFileRow } from './documents.js?v=0.11.0';
import { statement, family, period } from './statements.js?v=0.11.0';
// The printable report: typewriter setting on A4 sheets, figures like in an old schoolbook.
// Returns HTML text; no DOM. The date of the report ("Stand") is the only "today" in it and
// is never written into the cassette.

import { RHYTHM_LABELS, summarize } from './budget.js?v=0.11.0';
import { formatAmount } from './money.js?v=0.11.0';
import { datesToText } from './dates.js?v=0.11.0';
import {
  areaOverview, forecastRows, formatDate, goalStatus, journalRows, lastReconciliation, monthLabel, potBalance, yearOverview,
} from './pots.js?v=0.11.0';
import { FIGURE_DEFS, balanceSeries, columnChart } from './figures.js?v=0.11.0';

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

/** One line of small print under an entry: area, further dates, receipts. Nothing if there is nothing. */
export function detailLine(entry, { area = true } = {}) {
  const parts = [];
  if (area && entry.area) parts.push(entry.area);
  if (entry.dates?.length) parts.push(datesToText(entry.dates).split('\n').join(' · '));
  if (entry.attachments?.length) parts.push(`Beleg: ${entry.attachments.map((attachment) => attachment.name || attachment.ext).join(', ')}`);
  return parts.length ? `<small>${esc(parts.join(' · '))}</small>` : '';
}

export const TEXT_KINDS = { principle: 'Grundsatz', quote: 'Zitat', explanation: 'Erklärung', note: 'Hinweis' };

/** A free text as a block: kind and title, paragraphs (separated by an empty line), source. `attributes` is for the app. */
export function textBlock(entry, attributes = '') {
  const paragraphs = entry.text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `<p>${esc(part).replace(/\n/g, '<br>')}</p>`)
    .join('');
  return `<div class="text text-${entry.kind} keep"${attributes}>
    <p class="text-head"><span class="kind">${TEXT_KINDS[entry.kind]}</span>${entry.title ? ` <b>${esc(entry.title)}</b>` : ''}</p>
    ${paragraphs}${entry.source ? `<p class="source">— ${esc(entry.source)}</p>` : ''}</div>`;
}

function textsPart(texts) {
  texts = texts.filter(t => !isInventory(t) && !isPotFileRow(t));
  return texts.length ? `<h3>Grundsätze und Erklärungen</h3>${texts.map((entry) => textBlock(entry)).join('')}` : '';
}

/** What the report claims and what it does not: only the pots are kept up to date, the budget is a plan. */
export function scopeNote(doc, scope) {
  const pots = scope === 'all' || scope === 'budget' ? doc.pots : doc.pots.filter((pot) => pot.id === scope);
  const kept = pots.length ? pots.map((pot) => pot.name).join(', ') : 'keiner';
  const budget = 'Das Budget ist eine Planung, keine Buchhaltung: Es führt nicht alle Ein- und Ausgaben nach.';
  const reconciled = 'Wie verlässlich ein Saldo ist, zeigt der letzte Abgleich mit dem tatsächlichen Bestand.';
  if (scope === 'budget') return `Dieser Bericht erhebt keinen Anspruch auf Vollständigkeit. ${budget} Nachgeführt werden nur die Töpfe (${kept}).`;
  return `Dieser Bericht erhebt keinen Anspruch auf Vollständigkeit. ${budget} Nachgeführt ${pots.length === 1 ? 'wird nur der Topf' : 'werden nur die Töpfe'}: ${kept}. ${reconciled}`;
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
    default: return pot.series?.length?'im Vorschauzeitraum nicht erreicht':'mit dieser Planung nicht erreichbar';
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
    <p class="cap">Umgerechnet wird über das Jahr: Woche mal 52, Monat mal 12; jede Zeile ist auf den Rappen gerundet. Zwischentotale und Totale sind die Summe der gerundeten Zeilen, nur die Jahresspalte ist genau.</p>
    ${textsPart((doc.texts ?? []).filter((entry) => entry.pot === ''))}
  </section>`;
}

/** Table of the areas of a pot: booked in and out, balance, planned (net). */
export function areaTable(areas) {
  return table(
    '<th>Bereich</th><th class="num">Buchungen</th><th class="num">Ein</th><th class="num">Aus</th><th class="num">Saldo</th><th class="num">Geplant</th>',
    areas
      .map((row) => `<tr><td class="what">${row.area ? esc(row.area) : '<span class="muted">ohne Bereich</span>'}</td><td class="num">${row.count || ''}</td>${num(row.in, { blank: true })}${num(row.out, { blank: true })}${num(row.balance, { blank: true })}${num(row.planned, { blank: true })}</tr>`)
      .join(''),
  );
}

function potPart(doc, pot, currentMonth, figure) {
  const journal = journalRows(doc, pot.id);
  const forecast = forecastRows(doc, pot.id);
  const wishes = doc.wishes.filter((wish) => wish.pot === pot.id);
  const years = yearOverview(doc, pot.id);
  const balance = potBalance(doc, pot.id);
  const series = balanceSeries(doc, pot.id);
  const areas = areaOverview(doc, pot.id);
  const reconciled = lastReconciliation(doc, pot.id);

  const chart = series.length
    ? `<figure class="keep">${columnChart(series, { goal: pot.goal, ariaLabel: `Säulendiagramm: Saldo des Topfs ${pot.name} je Monat` })}<figcaption class="cap"><b>Abb. ${figure.next()}</b> Saldo am Ende jedes Monats, in Franken. Schraffiert: gebucht laut Journal, gestrichelt: Prognose laut Vorausplanung.${pot.goal !== null ? ' Die Strichpunktlinie ist das Saldoziel.' : ''}</figcaption></figure>`
    : '';

  const journalBody = journal
    .map((row) => `<tr><td class="nowrap">${formatDate(row.date)}</td><td class="what">${esc(row.what)}${note(row.note)}${detailLine(row, { area: false })}</td><td>${esc(row.area)}</td>${num(row.in, { blank: true })}${num(row.out, { blank: true })}${num(row.balance)}<td class="num">${row.attachments.length || ''}</td></tr>`)
    .join('');
  const planBody = forecast.rows
    .map((row) => `<tr><td class="bx">[ ]</td><td class="nowrap">${monthLabel(row.month)}</td><td class="what">${esc(row.what)}${row.open && !row.seriesId ? ' <span class="open">(offen, Annahme)</span>' : ''}${note(row.note)}${detailLine(row)}</td>${num(row.in, { blank: true })}${num(row.out, { blank: true })}${num(row.balance)}</tr>`)
    .join('');

  return `<section class="report-part">
    <h2>Topf ${esc(pot.name)} <small>${esc(pot.note)}</small></h2>
    <div class="leads keep">
      ${pot.goal !== null ? lead('Saldoziel', pot.goal) : ''}
      ${lead('Saldo laut Journal', balance)}
      ${pot.goal===null?'':lead('Saldoziel erreicht', goalText(doc, pot, currentMonth))}
      ${lead('Letzter Abgleich', reconciled ? `${formatDate(reconciled.date)}, Saldo ${formatAmount(reconciled.balance)}` : 'noch nie abgeglichen')}
    </div>
    ${textsPart((doc.texts ?? []).filter((entry) => entry.pot === pot.id))}
    ${(doc.texts??[]).filter(t=>t.pot===pot.id&&t.funding).map(t=>{
      const g=statement(doc,t);
      return `<h3>${esc(g.title)}</h3>${lead('Nettokosten',g.cost)}${lead('Gespart',g.saved)}${lead('Vorschuss',g.advanced)}${lead('Noch zurückzuführen',g.outstanding===null?'ungeklärt':g.outstanding)}`;
    }).join('')}
    ${balance < 0 ? '<p class="keep"><b>Der Saldo ist negativ:</b> Der Topf ist im Moment überzogen.</p>' : ''}
    ${chart}
    ${areas.length > 1
      ? `<div class="keep"><h3>Bereiche <small>Journal und Planung nach Bereich</small></h3>${areaTable(areas)}</div>`
      : ''}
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
            wishes.map((wish) => `<tr><td class="what">${esc(wish.what)}${note(wish.note)}${detailLine(wish)}</td><td class="num">${wish.estimate === null ? 'offen' : formatAmount(wish.estimate)}</td><td>${esc(wish.status)}</td></tr>`).join(''))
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
    <p class="scope-note keep">${esc(scopeNote(doc, scope))}</p>
    ${parts.join('')}
  </article>`;
}

export function discussion(doc,opts) {
  const {scope,date,from,until,mode,short}=opts;
  const data=period(doc,scope,from,until);
  const printed=mode==='files'?data.files.filter(f=>['pdf','png','jpg','jpeg','webp'].includes(f.ext)&&opts.settings?.[f.sha256]!=='skip'):data.files;
  const refs=r=>mode==='index'||mode==='files'?printed.filter(f=>r.attachments?.some(a=>a.sha256===f.sha256)).map(f=>' B'+f.number).join(''):'';
  const sum=(rows,key)=>rows.reduce((a,r)=>a+r[key],0);
  const single=scope.startsWith('statement/');
  const subject=single && data.texts.find(t=>t.id===scope.slice(10));
  const sections=doc.pots.filter(p=>scope==='all'||scope===p.id||subject?.pot===p.id).map(p=>{
    const actual=data.journal.filter(r=>r.pot===p.id);
    const plans=data.plan.filter(r=>r.pot===p.id);
    const all=doc.journal.filter(r=>r.pot===p.id);
    const end=all.filter(r=>!until||r.date<=until);
    const groups=data.texts.filter(t=>t.funding && t.pot===p.id).map(t=>{
      const g=statement(doc,t);
      const ids=family(doc,t.id);
      const rows=actual.filter(r=>ids.has(r.statement));
      return `<div class="keep"><h3>${esc(g.title)}${refs(t)} · ${g.closed?'abgeschlossen':'laufend'}</h3>
        ${lead(from||until?'Teilbetrag im Zeitraum':'Netto inkl. Unterabrechnungen',sum(rows,'out')-sum(rows,'in'))}
        ${lead('Gespart insgesamt',g.saved)}${lead('Sparlücke insgesamt',g.gap)}
        ${lead('Vorschuss',g.advanced)}${lead('Noch zurückzuführen',g.outstanding===null?'ungeklärt':g.outstanding)}</div>`;
    });
    const entries=(rows,field)=>rows.length?table('<th>Wann</th><th>Posten</th><th>Ein</th><th>Aus</th>',rows.map(r=>
      `<tr><td>${esc(r.date||r[field])}</td><td>${esc(r.what)}${refs(r)}${note(r.note)}</td>${num(r.in)}${num(r.out)}</tr>`).join('')):'';
    return `<section class="report-part"><h2>${esc(p.name)}${subject?' · '+esc(subject.title):''}${p.archived?' · Archiv':''}</h2>
      ${single?'':note(p.note)}${lead('Gebuchte Eingänge',sum(actual,'in'))}${lead('Gebuchte Ausgaben',sum(actual,'out'))}
      ${single?'':lead('Saldo bis Periodenende',sum(end,'in')-sum(end,'out'))}
      ${lead('Geplante Einzahlungen',sum(plans,'in'))}
      ${lead('Geplante Ausgaben inkl. Annahmen',sum(plans,'out'))}
      ${groups.join('')}
      ${short?'':'<h3>Gebucht</h3>'+entries(actual,'date')+'<h3>Geplant</h3>'+entries(plans,'month')+textsPart(data.texts.filter(t=>t.pot===p.id))}
      <h3>Notizen</h3><div class="writing"></div><div class="writing"></div></section>`;
  });
  const directory=mode==='index'||mode==='files'?`<section><h2>Belegverzeichnis</h2>${printed.map(f=>
    `<p>B${f.number} · ${esc(f.name)} · ${esc(f.uses.join(' / '))}</p>`).join('')}</section>`:'';
  const base=single||short||from||until?`<article class="report${opts.pageBreak===false?'':' report-breaks'}">${FIGURE_DEFS}
    <h1>${esc(doc.title)} · CHF</h1><p>Erstellt ${formatDate(date)} · Journal ${from?formatDate(from):'ab Beginn'} bis ${until?formatDate(until):'letzter Eintrag'}</p>
    <p>Planung nach ganzen Monaten. Budget und Finanzierung zeigen den aktuellen Stand.</p>
    ${scope==='all'||scope==='budget'?budgetPart(doc,{next:()=>1}):''}${sections.join('')}</article>`:reportHtml(doc,opts);
  return base.replace('</article>',directory+'</article>');
}
