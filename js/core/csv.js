// CSV export: semicolon-separated, UTF-8 with BOM, CRLF — opens correctly in Excel and Numbers with Swiss settings.

import { RHYTHM_LABELS, summarize } from './budget.js?v=0.11.0';
import { formatDate, journalRows } from './pots.js?v=0.11.0';
import { toInput } from './money.js?v=0.11.0';
import { datesToText } from './dates.js?v=0.11.0';

/** Text cells that a spreadsheet would read as a formula get a leading apostrophe. */
function text(value) {
  const cell = String(value ?? '');
  return /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
}

function quote(cell) {
  return /[";\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

/** rows: array of arrays of strings. */
export function toCsv(rows) {
  return `﻿${rows.map((row) => row.map((cell) => quote(String(cell))).join(';')).join('\r\n')}\r\n`;
}

const money = (rappen) => (rappen ? toInput(rappen) : '');

export function budgetCsv(doc) {
  const summary = summarize(doc);
  const rows = [['Gruppe', 'Posten', 'Betrag', 'Rhythmus', 'pro Woche', 'pro Monat', 'pro Jahr', 'Notiz']];
  const line = (group, entry) => [
    text(group),
    text(entry.name),
    toInput(entry.amount),
    RHYTHM_LABELS[entry.rhythm],
    toInput(entry.values.week),
    toInput(entry.values.month),
    toInput(entry.values.year),
    text(entry.note),
  ];
  for (const entry of summary.income) rows.push(line('Einnahmen', entry));
  for (const group of summary.groups) for (const entry of group.items) rows.push(line(group.name, entry));
  return toCsv(rows);
}

export function journalCsv(doc, potId) {
  const rows = [['Datum', 'Was', 'Bereich', 'Ein', 'Aus', 'Saldo', 'Belege', 'Notiz', 'Weitere Daten']];
  for (const row of journalRows(doc, potId)) {
    rows.push([
      formatDate(row.date),
      text(row.what),
      text(row.area),
      money(row.in),
      money(row.out),
      toInput(row.balance),
      text(row.attachments.map((attachment) => attachment.name).join(', ')),
      text(row.note),
      text(datesToText(row.dates).split('\n').join(' · ')),
    ]);
  }
  return toCsv(rows);
}
