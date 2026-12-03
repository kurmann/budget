import test from 'node:test';
import assert from 'node:assert/strict';

import { divRound, formatAmount, parseAmount, toInput } from '../js/core/money.js';
import { convert, summarize } from '../js/core/budget.js';
import {
  addMonths, forecastRows, goalStatus, journalFromPlan, journalRows, monthLabel, potBalance, suggestDeposits, yearOverview,
} from '../js/core/pots.js';
import { exampleCassette } from '../js/core/example.js';
import { budgetCsv, journalCsv, toCsv } from '../js/core/csv.js';

const example = () => exampleCassette().doc;

test('Beträge: Darstellung und Eingabe', () => {
  assert.equal(formatAmount(170000), "1'700.00");
  assert.equal(formatAmount(1234567805), "12'345'678.05");
  assert.equal(formatAmount(-67220), '−672.20');
  assert.equal(formatAmount(0), '0.00');
  assert.equal(parseAmount("1'700.00"), 170000);
  assert.equal(parseAmount('1700'), 170000);
  assert.equal(parseAmount('1700,5'), 170050);
  assert.equal(parseAmount('−12.30'), -1230);
  assert.equal(parseAmount('12.345'), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount(''), null);
  assert.equal(toInput(-67220), '-672.20');
  assert.equal(divRound(5, 2), 3);
  assert.equal(divRound(-5, 2), -3);
});

test('Rhythmus: Woche wird über das Jahr umgerechnet (mal 52, durch 12)', () => {
  assert.deepEqual(convert(8000, 'week'), { week: 8000, month: 34667, year: 416000 });
  assert.deepEqual(convert(5000, 'week'), { week: 5000, month: 21667, year: 260000 });
  assert.deepEqual(convert(30000, 'month'), { week: 6923, month: 30000, year: 360000 });
  assert.deepEqual(convert(600000, 'year'), { week: 11538, month: 50000, year: 600000 });
  assert.throws(() => convert(100, 'day'));
});

test('Budget: Zwischentotale, Total und «Nicht verplant»', () => {
  const summary = summarize(example());
  assert.deepEqual(summary.groups.map((group) => group.name), ['Wohnen', 'Haushalt', 'Versicherungen', 'Steuern', 'Mobilität', 'Töpfe']);
  assert.equal(summary.incomeTotal.year, 600000 * 13);
  assert.equal(summary.incomeTotal.month, 650000);
  const haushalt = summary.groups[1];
  assert.equal(haushalt.total.year, 25000 * 52 + 5000 * 52 + 15000 * 12);
  assert.equal(haushalt.total.month, divRound(haushalt.total.year, 12));
  const budgetYear = summary.groups.reduce((sum, group) => sum + group.total.year, 0);
  assert.equal(summary.budgetTotal.year, budgetYear);
  assert.equal(summary.unplanned.year, 7800000 - budgetYear);
  assert.equal(summary.unplanned.month, divRound(7800000 - budgetYear, 12));
});

test('Monate', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2026-03', 24), '2028-03');
  assert.equal(monthLabel('2027-03'), 'März 2027');
});

test('Journal: laufender Saldo nach Datum, negativer Saldo bleibt sichtbar', () => {
  const doc = example();
  const rows = journalRows(doc, 'pot-anschaffungen');
  assert.deepEqual(rows.map((row) => row.balance), [30000, 60000, 36000, 66000, 96000, -33000, -3000, -21000]);
  assert.equal(potBalance(doc, 'pot-anschaffungen'), -21000);
  assert.equal(potBalance(doc, 'pot-ferien'), 50000);

  // A later entered but earlier dated entry is sorted in; same day keeps the order of entry.
  doc.journal.push({ id: 'j-x', pot: 'pot-anschaffungen', date: '2026-07-01', what: 'Nachtrag', area: '', in: 0, out: 1000, note: '', attachments: [] });
  const again = journalRows(doc, 'pot-anschaffungen');
  assert.deepEqual(again.slice(0, 3).map((row) => row.id), ['j-001', 'j-x', 'j-002']);
  assert.equal(again[1].balance, 29000);
});

test('Prognose: beginnt beim Journalsaldo und läuft durch die Planung', () => {
  const doc = example();
  const { start, rows, end } = forecastRows(doc, 'pot-anschaffungen');
  assert.equal(start, -21000);
  assert.deepEqual(rows.map((row) => row.balance), [9000, 24000, 54000, 84000, 49000, 79000]);
  assert.equal(end, 79000);
});

test('Saldoziel: erreicht, in der Planung, hochgerechnet, nie', () => {
  const doc = example();
  // Goal 1'500.00, plan ends March 2027 at 790.00, 300.00 per month: April 1090, May 1390, June 1690.
  assert.deepEqual(goalStatus(doc, 'pot-anschaffungen', '2026-12'), { status: 'extrapolated', month: '2027-06' });
  doc.pots[0].goal = 80000;
  // February ends at 490.00 although it touches 840.00 in between: only the end of the month counts.
  assert.deepEqual(goalStatus(doc, 'pot-anschaffungen', '2026-12'), { status: 'extrapolated', month: '2027-04' });
  doc.pots[0].goal = 50000;
  assert.deepEqual(goalStatus(doc, 'pot-anschaffungen', '2026-12'), { status: 'planned', month: '2027-01' });
  doc.pots[0].goal = 150000;
  doc.pots[0].monthlyDeposit = 0;
  assert.deepEqual(goalStatus(doc, 'pot-anschaffungen', '2026-12'), { status: 'never' });
  assert.deepEqual(goalStatus(doc, 'pot-ferien', '2026-12'), { status: 'none' });
  doc.pots[1].goal = 50000;
  assert.deepEqual(goalStatus(doc, 'pot-ferien', '2026-12'), { status: 'reached' });
});

test('Einzahlungen vorschlagen: je Monat eine, Vorhandenes wird nicht verdoppelt', () => {
  const doc = example();
  // November is booked in the journal, December to March are planned.
  const proposals = suggestDeposits(doc, 'pot-anschaffungen', '2026-11', 7);
  assert.deepEqual(proposals.map((entry) => entry.month), ['2027-04', '2027-05']);
  assert.deepEqual(proposals[0], {
    pot: 'pot-anschaffungen', month: '2027-04', what: 'Budget April', in: 30000, out: 0, open: false, deposit: true, note: '',
  });
  doc.pots[0].monthlyDeposit = 0;
  assert.deepEqual(suggestDeposits(doc, 'pot-anschaffungen', '2026-11', 7), []);
});

test('Geplantes ins Journal übernehmen', () => {
  const doc = example();
  const deposit = journalFromPlan(doc.plan[0], '2026-12-01');
  assert.deepEqual(deposit, {
    pot: 'pot-anschaffungen', date: '2026-12-01', what: 'Budget Dezember', area: 'Einzahlung', in: 30000, out: 0, note: '', attachments: [],
  });
  assert.equal(journalFromPlan(doc.plan[4], '2027-02-10').out, 35000);
});

test('Jahresübersicht', () => {
  const doc = example();
  assert.deepEqual(yearOverview(doc, 'pot-anschaffungen'), [{ year: '2026', in: 150000, out: 171000, balance: -21000 }]);
  doc.journal.push({ id: 'j-y', pot: 'pot-anschaffungen', date: '2027-01-01', what: 'Budget Januar', area: 'Einzahlung', in: 30000, out: 0, note: '', attachments: [] });
  assert.deepEqual(yearOverview(doc, 'pot-anschaffungen')[1], { year: '2027', in: 30000, out: 0, balance: 9000 });
});

test('CSV: Semikolon, BOM, CRLF, Anführungszeichen, keine Formeln', () => {
  assert.equal(toCsv([['a', 'b;c'], ['d"e', 'f\ng']]), '﻿a;"b;c"\r\n"d""e";"f\ng"\r\n');
  const doc = example();
  doc.items[0].note = '=SUMME(A1)';
  const budget = budgetCsv(doc);
  assert.ok(budget.startsWith('﻿Gruppe;Posten;Betrag;Rhythmus;pro Woche;pro Monat;pro Jahr;Notiz\r\n'));
  assert.ok(budget.includes('Einnahmen;Nettolohn;6000.00;pro Monat;1384.62;6000.00;72000.00;\r\n'));
  assert.ok(budget.includes("Wohnen;Miete;1800.00;pro Monat;415.38;1800.00;21600.00;'=SUMME(A1)\r\n"));
  const journal = journalCsv(doc, 'pot-anschaffungen').split('\r\n');
  assert.equal(journal[0], '﻿Datum;Was;Bereich;Ein;Aus;Saldo;Belege;Notiz');
  assert.equal(journal[6], '17.10.2026;Waschmaschine;Geräte;;1290.00;-330.00;;ersetzt das alte Gerät');
});
