// Further dates of an entry ("Bestellt: 03.05.2026"), as lines of text in a form and as { label, date } in the data.

/** "03.05.2026" or "2026-05-03" -> "2026-05-03"; null if it is not a real day. */
export function parseDay(text) {
  const value = String(text ?? '').trim();
  const swiss = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const [year, month, day] = swiss ? [swiss[3], swiss[2], swiss[1]] : iso ? [iso[1], iso[2], iso[3]] : [];
  if (!year) return null;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const real = date.getUTCFullYear() === Number(year) && date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day);
  return real ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;
}

/** [{ label, date }] -> one line each: "Bestellt: 03.05.2026" */
export function datesToText(dates = []) {
  return dates.map(({ label, date }) => `${label}: ${date.slice(8)}.${date.slice(5, 7)}.${date.slice(0, 4)}`).join('\n');
}

/** Lines "Bezeichnung: Datum" -> { dates } or { error } naming the first line that does not fit. Empty lines are skipped. */
export function parseDates(text) {
  const dates = [];
  for (const [index, raw] of String(text ?? '').split('\n').entries()) {
    const line = raw.trim();
    if (!line) continue;
    const cut = line.lastIndexOf(':');
    const date = cut > 0 ? parseDay(line.slice(cut + 1)) : null;
    const label = cut > 0 ? line.slice(0, cut).trim() : '';
    if (!date || !label) return { error: `Weitere Daten, Zeile ${index + 1}: Bitte als «Bezeichnung: 03.05.2026» schreiben.` };
    dates.push({ label, date });
  }
  return { dates };
}
