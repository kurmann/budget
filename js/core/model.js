// The document held in memory, its canonical form and its validation.

import { validateSeries } from './series.js?v=0.11.0';
import { FORM, OMIT_WHEN_EMPTY, SCHEMA, TABLES, validate } from './schema.js?v=0.11.0';
import { groupNames } from './budget.js?v=0.11.0';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function randomChars(count, alphabet) {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(count));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

/** Fixed id of an entry: ten random characters. */
export function newId() {
  return randomChars(10, CROCKFORD.toLowerCase());
}

/** ULID for the cassette itself (Process-Identifier). */
export function newUlid(now = Date.now()) {
  let time = '';
  let rest = now;
  for (let index = 0; index < 10; index += 1) {
    time = CROCKFORD[rest % 32] + time;
    rest = Math.floor(rest / 32);
  }
  return time + randomChars(16, CROCKFORD);
}

export function emptyDoc(title = 'Budget') {
  return { form: FORM, id: newUlid(), title, currency: 'CHF', income: [], items: [], pots: [], journal: [], plan: [], wishes: [], texts: [] };
}

function stableSort(entries, compare) {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => compare(a.entry, b.entry) || a.index - b.index)
    .map(({ entry }) => entry);
}

function byText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

const isEmpty = (value) => value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

/** Keys in the order of the schema, so that the same data always gives the same bytes. */
function ordered(table, entry) {
  const schema = SCHEMA.$defs[table];
  const result = {};
  for (const key of Object.keys(schema.properties)) {
    if (!(key in entry)) continue;
    if (OMIT_WHEN_EMPTY[table]?.includes(key) && isEmpty(entry[key])) continue;
    if (key === 'attachments') result[key] = entry.attachments.map(({ sha256, ext, name }) => ({ sha256, ext, name }));
    else if (key === 'dates') result[key] = entry.dates.map(({ label, date }) => ({ label, date }));
    else result[key] = entry[key];
  }
  return result;
}

/**
 * Canonical form: fixed key order and stable sorting.
 * - income, pots, wishes: order as arranged in the app (wishes grouped by pot)
 * - items: grouped, groups in order of first appearance
 * - journal: by pot, then date; plan: by pot, then month; ties keep their order
 * - texts: those of the whole budget first, then by pot
 */
export function canonical(doc) {
  const potIndex = new Map(doc.pots.map((pot, index) => [pot.id, index]));
  const byPot = (a, b) => (potIndex.get(a.pot) ?? Infinity) - (potIndex.get(b.pot) ?? Infinity);
  const groups = groupNames(doc.items);
  const sorted = {
    income: doc.income,
    items: stableSort(doc.items, (a, b) => groups.indexOf(a.group) - groups.indexOf(b.group)),
    pots: doc.pots,
    journal: stableSort(doc.journal, (a, b) => byPot(a, b) || byText(a.date, b.date)),
    plan: stableSort(doc.plan, (a, b) => byPot(a, b) || byText(a.month, b.month)),
    wishes: stableSort(doc.wishes, byPot),
    texts: stableSort(doc.texts ?? [], (a, b) => (a.pot === '' ? -1 : potIndex.get(a.pot) ?? Infinity) - (b.pot === '' ? -1 : potIndex.get(b.pot) ?? Infinity)),
  };
  const result = { form: doc.form, id: doc.id, title: doc.title, currency: doc.currency };
  for (const table of TABLES) result[table] = sorted[table].map((entry) => ordered(table, entry));
  return result;
}

/** Messages for everything that does not fit the schema or does not fit together. Empty if valid. */
export function validateDoc(doc) {
  const { income, items, pots, journal, plan, wishes, texts, ...head } = doc;
  const errors = validate(SCHEMA, head, 'budget.json');
  const tables = { income, items, pots, journal, plan, wishes, texts };
  const ids = new Set();
  for (const table of TABLES) {
    if (!Array.isArray(tables[table])) {
      errors.push(`${table}: keine Liste`);
      continue;
    }
    tables[table].forEach((entry, index) => {
      const where = `${table}.jsonl Zeile ${index + 1}`;
      errors.push(...validate(SCHEMA.$defs[table], entry, where));
      if (entry && typeof entry.id === 'string') {
        if (ids.has(entry.id)) errors.push(`${where}: Kennung «${entry.id}» kommt mehrfach vor`);
        ids.add(entry.id);
      }
    });
  }
  if (errors.length) return errors;
  try { validateSeries(doc); } catch (error) { errors.push(error.message); }
  const potIds = new Set(pots.map((pot) => pot.id));
  for (const table of ['journal', 'plan', 'wishes', 'texts']) {
    tables[table].forEach((entry, index) => {
      if (entry.pot !== '' && !potIds.has(entry.pot)) errors.push(`${table}.jsonl Zeile ${index + 1}: Topf «${entry.pot}» gibt es nicht`);
    });
  }
  const groups = new Map(doc.texts.filter(t=>t.funding).map(t=>[t.id,t]));
  for (const group of groups.values()) {
    const seen = new Set();
    for (let t=group;t;t=groups.get(t.statement)) {
      if (seen.has(t.id)) {errors.push('Zirkel in den Abrechnungen.'); break;}
      seen.add(t.id);
    }
  }
  for (const row of [...doc.journal,...doc.plan,...doc.texts]) {
    if (row.statement && !doc.texts.some(t => t.id === row.statement && t.funding && t.pot === row.pot))
      errors.push('Ungültige Abrechnungszuordnung.');
  }
  for (const item of doc.texts) {
    if (item.funding && (!item.pot || item.funding.returned > item.funding.advanced))
      errors.push('Topf oder Rückführung der Abrechnung prüfen.');
  }
  return errors;
}

/** Tables whose entries can carry attachments. */
export const ATTACHMENT_TABLES = ['journal', 'plan', 'wishes', 'texts'];

/** Checksums of all attachments referenced from the journal, the plan and the wishes. */
export function referencedAttachments(doc) {
  const refs = new Map();
  for (const table of ATTACHMENT_TABLES) {
    for (const entry of doc[table] ?? []) {
      for (const attachment of entry.attachments ?? []) refs.set(attachment.sha256, attachment.ext);
    }
  }
  return refs;
}
