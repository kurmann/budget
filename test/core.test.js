import test from 'node:test';
import assert from 'node:assert/strict';

import { divRound, formatAmount, parseAmount, toInput } from '../js/core/money.js';
import { convert, summarize } from '../js/core/budget.js';
import {
  RECONCILE_AREA, addMonths, areaOverview, balanceAt, forecastRows, goalStatus, journalFromPlan, journalRows, lastReconciliation,
  monthLabel, potBalance, reconcile, suggestDeposits, yearOverview,
} from '../js/core/pots.js';
import { datesToText, parseDates, parseDay } from '../js/core/dates.js';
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
  assert.equal(haushalt.total.month, haushalt.items.reduce((sum, item) => sum + item.values.month, 0));
  const budgetYear = summary.groups.reduce((sum, group) => sum + group.total.year, 0);
  assert.equal(summary.budgetTotal.year, budgetYear);
  assert.equal(summary.unplanned.year, 7800000 - budgetYear);
  assert.equal(summary.unplanned.month, summary.incomeTotal.month - summary.budgetTotal.month);
});

test('Budget: jede Spalte geht auf, auch wenn ein Total genau auf einen halben Rappen fällt', () => {
  // Two rows of 6000.06 per year: each is 500.005 per month and shown as 500.01. Together they are exactly 1000.01 per month
  // (12000.12 / 12), but the two shown rows add up to 1000.02. The total has to say what the rows above it say.
  const doc = {
    income: [{ id: 'i', name: 'Lohn', amount: 1200001, rhythm: 'year', note: '' }],
    items: [
      { id: 'a', group: 'G', name: 'A', amount: 600006, rhythm: 'year', note: '' },
      { id: 'b', group: 'G', name: 'B', amount: 600006, rhythm: 'year', note: '' },
    ],
  };
  const summary = summarize(doc);
  assert.deepEqual(summary.groups[0].items.map((item) => item.values.month), [50001, 50001]);
  assert.equal(summary.groups[0].total.month, 100002, 'Summe der angezeigten Zeilen, nicht 100001');
  assert.equal(summary.budgetTotal.month, 100002);
  assert.equal(summary.budgetTotal.year, 1200012, 'die Jahresspalte ist genau');
  assert.equal(summary.incomeTotal.month, 100000);
  assert.equal(summary.unplanned.month, 100000 - 100002, 'Einnahmen minus Budget, wie angezeigt');
  assert.equal(summary.unplanned.week, summary.incomeTotal.week - summary.budgetTotal.week);
  assert.equal(summary.unplanned.year, 1200001 - 1200012);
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

test('Geplantes ins Journal: Bereich, weitere Daten und Belege gehen mit', () => {
  const doc = example();
  const staubsauger = doc.plan.find((entry) => entry.id === 'p-005');
  const attachment = { sha256: 'a'.repeat(64), ext: 'pdf', name: 'offerte.pdf' };
  const booked = journalFromPlan({ ...staubsauger, attachments: [attachment] }, '2027-02-10');
  assert.equal(booked.area, 'Geräte');
  assert.deepEqual(booked.dates, [{ label: 'Angebot gültig bis', date: '2027-01-31' }]);
  assert.deepEqual(booked.attachments, [attachment]);
  assert.notEqual(booked.attachments[0], attachment, 'eine Kopie, kein gemeinsames Objekt');
  assert.equal('dates' in journalFromPlan(doc.plan[0], '2026-12-01'), false);
});

test('Abgleich: die Differenz zum tatsächlichen Stand wird gebucht', () => {
  const doc = example();
  // Ferien: 400 + 400 - 300 = 500.00 laut Journal.
  assert.equal(balanceAt(doc, 'pot-ferien', '2026-11-30'), 50000);
  assert.equal(balanceAt(doc, 'pot-ferien', '2026-11-19'), 80000, 'der Stand an einem früheren Tag');

  const less = reconcile(doc, 'pot-ferien', 22035, '2026-12-04');
  assert.deepEqual([less.expected, less.counted, less.difference], [50000, 22035, -27965]);
  assert.deepEqual(less.entry, {
    pot: 'pot-ferien', date: '2026-12-04', what: 'Abgleich', area: RECONCILE_AREA, in: 0, out: 27965, note: '', attachments: [],
  });
  const more = reconcile(doc, 'pot-ferien', 52000, '2026-12-04', { what: 'Münzen gefunden', note: 'im Sofa' });
  assert.deepEqual([more.entry.in, more.entry.out, more.entry.what, more.entry.note], [2000, 0, 'Münzen gefunden', 'im Sofa']);
  assert.deepEqual([reconcile(doc, 'pot-ferien', 50000, '2026-12-04').entry.in, reconcile(doc, 'pot-ferien', 50000, '2026-12-04').entry.out], [0, 0]);

  // Booked, the balance is what was counted.
  doc.journal.push({ id: 'j-abgleich', ...less.entry });
  assert.equal(potBalance(doc, 'pot-ferien'), 22035);
  assert.deepEqual(lastReconciliation(doc, 'pot-ferien'), { date: '2026-12-04', balance: 22035 });
  assert.equal(lastReconciliation(doc, 'pot-anschaffungen'), null);
  // The reconciliation of the example (without difference, on 30 November) is the one before.
  assert.equal(journalRows(doc, 'pot-ferien').filter((row) => row.area === RECONCILE_AREA).length, 2);
});

test('Abgleich: spätere Buchungen bleiben unberührt', () => {
  const doc = example();
  doc.journal.push({ id: 'j-spaet', pot: 'pot-ferien', date: '2027-01-10', what: 'Buchung in der Zukunft', area: '', in: 0, out: 10000, note: '', attachments: [] });
  const result = reconcile(doc, 'pot-ferien', 40000, '2026-12-04');
  assert.equal(result.expected, 50000, 'ohne die spätere Buchung');
  doc.journal.push({ id: 'j-abgleich', ...result.entry });
  const rows = journalRows(doc, 'pot-ferien');
  assert.equal(rows.find((row) => row.id === 'j-abgleich').balance, 40000);
  assert.equal(rows[rows.length - 1].balance, 30000);
});

test('Bereiche: Journal und Planung nach Bereich, grösste Ausgabe zuerst', () => {
  const doc = example();
  doc.journal.push({ id: 'j-ohne', pot: 'pot-anschaffungen', date: '2026-11-20', what: 'Kleinkram', area: '', in: 0, out: 500, note: '', attachments: [] });
  const rows = areaOverview(doc, 'pot-anschaffungen');
  assert.deepEqual(rows.map((row) => row.area), ['Geräte', 'Möbel', 'Haushalt', '', 'Einzahlung']);
  assert.deepEqual(rows[0], { area: 'Geräte', count: 1, in: 0, out: 129000, balance: -129000, plannedCount: 1, planned: -35000 });
  assert.deepEqual(rows[4], { area: 'Einzahlung', count: 5, in: 150000, out: 0, balance: 150000, plannedCount: 0, planned: 0 });
  const total = rows.reduce((sum, row) => sum + row.balance, 0);
  assert.equal(total, potBalance(doc, 'pot-anschaffungen'), 'die Bereiche ergeben zusammen den Saldo');
  assert.deepEqual(areaOverview(doc, 'kein-topf'), []);
});

test('Weitere Daten: Zeilen «Bezeichnung: Datum»', () => {
  assert.equal(parseDay('03.05.2026'), '2026-05-03');
  assert.equal(parseDay('3.5.2026'), '2026-05-03');
  assert.equal(parseDay('2026-05-03'), '2026-05-03');
  assert.equal(parseDay('31.02.2026'), null);
  assert.equal(parseDay('morgen'), null);
  assert.deepEqual(parseDates('Bestellt: 03.05.2026\n\n  Geliefert : 2026-05-10 \n').dates, [
    { label: 'Bestellt', date: '2026-05-03' }, { label: 'Geliefert', date: '2026-05-10' },
  ]);
  assert.deepEqual(parseDates('').dates, []);
  assert.match(parseDates('Bestellt: 03.05.2026\nirgendwann').error, /Zeile 2/);
  assert.match(parseDates(': 03.05.2026').error, /Zeile 1/);
  assert.equal(datesToText([{ label: 'Bestellt', date: '2026-05-03' }]), 'Bestellt: 03.05.2026');
  assert.equal(parseDates(datesToText(example().journal[5].dates)).dates.length, 3);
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
  assert.equal(journal[0], '﻿Datum;Was;Bereich;Ein;Aus;Saldo;Belege;Notiz;Weitere Daten');
  assert.equal(journal[6], '17.10.2026;Waschmaschine;Geräte;;1290.00;-330.00;;ersetzt das alte Gerät;Bestellt: 05.10.2026 · Geliefert: 17.10.2026 · Garantie bis: 17.10.2028');
});
