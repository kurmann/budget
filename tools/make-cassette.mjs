#!/usr/bin/env node
// Writes a valid budget cassette from a JSON file.
//
//   node tools/make-cassette.mjs eingabe.json ausgabe.budget
//
// The JSON has the shape of the document (see README, "Datenformat"), with these conveniences:
//   - Amounts: a whole number is taken as Rappen (170000), a string as francs ("1'700.00" or "1700").
//   - Missing "id" of an entry: a fixed one is derived from the position (e.g. "journal-0007").
//     Give your own ids if the entries are to keep them when the list changes.
//   - Missing optional values get their defaults (note "", in/out 0, goal null, attachments [] ...; texts: kind "note", pot "" for the whole budget).
//   - Attachments of a journal entry, a planned entry or a wish: [{ "path": "belege/quittung.pdf" }], relative to the JSON file;
//     checksum, extension and name are taken from the file.
//   - Missing top-level "id": a new ULID is generated (then two runs do not give the same bytes).
//
// As a module: import { buildCassette } from './tools/make-cassette.mjs'

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { sha256Hex, writeCassette } from '../js/core/cassette.js';
import { newUlid } from '../js/core/model.js';
import { parseAmount } from '../js/core/money.js';
import { FORM, TABLES } from '../js/core/schema.js';

const AMOUNT_KEYS = ['amount', 'monthlyDeposit', 'goal', 'in', 'out', 'estimate'];

const DEFAULTS = {
  income: { note: '' },
  items: { note: '' },
  pots: { monthlyDeposit: 0, goal: null, note: '' },
  journal: { area: '', in: 0, out: 0, note: '', attachments: [] },
  plan: { in: 0, out: 0, open: false, deposit: false, note: '' },
  wishes: { estimate: null, status: '', note: '' },
  texts: { pot: '', kind: 'note', title: '', text: '', source: '' },
};

// Tables whose entries may carry attachments given as files.
const WITH_ATTACHMENT_FILES = ['journal', 'plan', 'wishes'];

function toRappen(value, where) {
  if (value === null || Number.isInteger(value)) return value;
  if (typeof value === 'string') {
    const rappen = parseAmount(value);
    if (rappen !== null) return rappen;
  }
  throw new Error(`${where}: «${value}» ist kein Betrag (ganze Zahl in Rappen oder Text in Franken).`);
}

/**
 * @param {object} input     plain object as described above
 * @param {string} baseDir   directory against which attachment paths are resolved
 * @returns {Promise<Uint8Array>} the bytes of the cassette
 */
export async function buildCassette(input, baseDir = '.') {
  const doc = {
    form: input.form ?? FORM,
    id: input.id ?? newUlid(),
    title: input.title ?? 'Budget',
    currency: input.currency ?? 'CHF',
  };
  const attachments = new Map();
  const used = new Set(TABLES.flatMap((table) => (input[table] ?? []).map((entry) => entry.id)).filter(Boolean));

  for (const table of TABLES) {
    doc[table] = [];
    for (const [index, raw] of (input[table] ?? []).entries()) {
      const where = `${table}[${index}]`;
      const entry = { ...DEFAULTS[table], ...raw };
      if (!entry.id) {
        let number = index + 1;
        do entry.id = `${table}-${String(number++).padStart(4, '0')}`;
        while (used.has(entry.id));
        used.add(entry.id);
      }
      for (const key of AMOUNT_KEYS) {
        if (key in entry) entry[key] = toRappen(entry[key], `${where}.${key}`);
      }
      if (WITH_ATTACHMENT_FILES.includes(table) && entry.attachments) {
        entry.attachments = await Promise.all(
          entry.attachments.map(async (attachment) => {
            if (!attachment.path) return attachment;
            const content = new Uint8Array(await readFile(path.resolve(baseDir, attachment.path)));
            const sha256 = await sha256Hex(content);
            attachments.set(sha256, content);
            const ext = path.extname(attachment.path).slice(1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
            return { sha256, ext, name: attachment.name ?? path.basename(attachment.path) };
          }),
        );
      }
      doc[table].push(entry);
    }
  }
  return writeCassette(doc, attachments);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [inputPath, outputPath] = process.argv.slice(2);
  if (!inputPath || !outputPath) {
    console.error('Aufruf: node tools/make-cassette.mjs eingabe.json ausgabe.budget');
    process.exit(2);
  }
  try {
    const input = JSON.parse(await readFile(inputPath, 'utf8'));
    await writeFile(outputPath, await buildCassette(input, path.dirname(inputPath)));
  } catch (error) {
    console.error(`Fehler: ${error.message}`);
    for (const detail of error.details ?? []) console.error(`  ${detail}`);
    process.exit(1);
  }
}
