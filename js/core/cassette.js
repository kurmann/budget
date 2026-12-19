// The budget cassette: a BagIt bag (RFC 8493), serialized as ZIP, extension .budget (the same extension as the unpacked bag folder; until 0.1.2: .budgetkassette).
//
//   budget/                      the one top-level directory of the serialization
//     bagit.txt
//     bag-info.txt               label, with Payload-Oxum
//     manifest-sha256.txt        every file under data/
//     tagmanifest-sha256.txt     bagit.txt, bag-info.txt, manifest-sha256.txt, README.md
//     README.md                  explains the format for people
//     data/budget.json           head: form, id, title, currency
//     data/budget.schema.json    JSON Schema of all data
//     data/<table>.jsonl         one entry per line
//     data/attachments/<sha256>.<ext>
//
// Nothing in the cassette depends on the time of saving: the same data gives the same bytes.

import { FORM, OPTIONAL_TABLES, SCHEMA, TABLES } from './schema.js?v=0.10.0';
import { canonical, referencedAttachments, validateDoc } from './model.js?v=0.10.0';
import { VERSION } from './version.js?v=0.10.0';
import { readZip, writeZip } from './zip.js?v=0.10.0';

export const EXTENSION = '.budget';
// Written until 0.1.2; still opened.
export const LEGACY_EXTENSIONS = ['.budgetkassette'];
export const BASE_DIR = 'budget';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** Error that prevents opening; `code` tells why (not-a-cassette, unknown-form, invalid-data). */
export class CassetteError extends Error {
  constructor(code, message, details = []) {
    super(message);
    this.name = 'CassetteError';
    this.code = code;
    this.details = details;
  }
}

export async function sha256Hex(bytes) {
  if (!globalThis.crypto.subtle && globalThis.budgetNative) {
    return globalThis.budgetNative.request('sha256', { contents: bytes.toBase64 ? bytes.toBase64() : btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')) });
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function bagSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function readme(attachmentCount) {
  const attachments =
    attachmentCount === 0
      ? '- `data/attachments/` – fehlt, weil diese Kassette keine Anhänge trägt.'
      : `- \`data/attachments/\` – ${attachmentCount} ${attachmentCount === 1 ? 'Anhang' : 'Anhänge'} (Belege). ` +
        'Jede Datei heisst nach der SHA-256-Prüfsumme ihres Inhalts; Buchungen, geplante Einträge und Wünsche verweisen über diese Prüfsumme darauf.';
  return `# Budgetkassette

Diese Datei ist eine Budgetkassette: ein Haushaltsbudget mit Einnahmen und Budgetposten und beliebig vielen
Töpfen, je mit Journal, Vorausplanung, Wunschliste und freien Texten. Das Budget ist eine Planung und keine Buchhaltung;
nachgeführt werden nur die Töpfe. Geschrieben hat sie die Web-App «Budget». Die App läuft
im Browser oder lokal. Eine Arbeitsfassung kann im Browser oder in einem lokalen BagIt-Ordner liegen.
Diese Kassette enthält den vollständigen exportierten Bestand einschliesslich aller Belege.

Eine Kassette ist ein Ordner nach BagIt (RFC 8493), hier als ZIP verpackt. Sie lässt sich mit jedem ZIP-Programm
auspacken und ohne die App lesen: Alle Daten sind Text. Prüfen lässt sie sich im ausgepackten Ordner mit
\`shasum -a 256 -c manifest-sha256.txt\`.

## Die Dateien

Zur Kassette selbst:

- \`README.md\` – diese Erklärung.
- \`bagit.txt\` – sagt, dass dies ein Bag nach BagIt 1.0 ist.
- \`bag-info.txt\` – das Etikett: Kennung, Art, Form, Titel sowie Grösse und Anzahl der Dateien unter \`data/\` (Payload-Oxum).
- \`manifest-sha256.txt\` – die SHA-256-Prüfsumme jeder Datei unter \`data/\`.
- \`tagmanifest-sha256.txt\` – die Prüfsummen der vier Dateien oben.

Die Daten:

- \`data/budget.json\` – Kopf: Form mit Version, Kennung, Titel, Währung.
- \`data/budget.schema.json\` – das Schema (JSON Schema 2020-12). Es erklärt jeden Schlüssel und gilt.
- \`data/income.jsonl\` – die Einnahmen.
- \`data/items.jsonl\` – die Budgetposten.
- \`data/pots.jsonl\` – die Töpfe.
- \`data/journal.jsonl\` – die Buchungen aller Töpfe.
- \`data/plan.jsonl\` – die Vorausplanung aller Töpfe.
- \`data/wishes.jsonl\` – die Wunschlisten aller Töpfe.
- \`data/texts.jsonl\` – freie Texte: Grundsätze, Zitate, Erklärungen und Hinweise zum Budget oder zu einem Topf.
${attachments}

## Übersicht der Daten

Die Dateien auf \`.jsonl\` tragen einen Eintrag je Zeile (JSON Lines). Jeder Eintrag hat eine feste Kennung (\`id\`).
Alle Beträge sind ganze Zahlen in Rappen: 170000 heisst 1'700.00. Ein Saldo steht nirgends; er wird gerechnet.

${TABLES.map((table) => `- \`${table}.jsonl\`: ${Object.keys(SCHEMA.$defs[table].properties).join(', ')}`).join('\n')}

Form der Daten: \`${FORM}\`. Eine App, die diese Form nicht kennt, öffnet die Kassette nicht und schreibt nicht hinein.
`;
}

function jsonLines(entries) {
  return entries.map((entry) => `${JSON.stringify(entry)}\n`).join('');
}

function oneLine(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

/**
 * Writes a cassette.
 * @param {object} doc         the document (see model.js); it is validated and brought into canonical form
 * @param {Map<string, Uint8Array>} attachments  content by SHA-256; only referenced ones are written
 * @returns {Promise<Uint8Array>} the bytes of the .budget file
 */
export async function writeCassette(doc, attachments = new Map()) {
  const errors = validateDoc(doc);
  if (errors.length) throw new CassetteError('invalid-data', 'Die Daten passen nicht zum Schema.', errors);
  const data = canonical(doc);
  const { income, items, pots, journal, plan, wishes, texts, ...head } = data;
  const tables = { income, items, pots, journal, plan, wishes, texts };

  const payload = [
    ['data/budget.json', `${JSON.stringify(head, null, 2)}\n`],
    ['data/budget.schema.json', `${JSON.stringify(SCHEMA, null, 2)}\n`],
    ...TABLES.map((table) => [`data/${table}.jsonl`, jsonLines(tables[table])]),
  ].map(([name, text]) => ({ name, data: encoder.encode(text) }));

  const refs = [...referencedAttachments(data)].sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [sha256, ext] of refs) {
    const content = attachments.get(sha256);
    if (!content) throw new CassetteError('invalid-data', `Der Anhang ${sha256}.${ext} fehlt.`);
    if ((await sha256Hex(content)) !== sha256) {
      throw new CassetteError('invalid-data', `Der Anhang ${sha256}.${ext} hat nicht diese Prüfsumme.`);
    }
    payload.push({ name: `data/attachments/${sha256}.${ext}`, data: content });
  }
  payload.sort((a, b) => (a.name < b.name ? -1 : 1));

  const manifestOf = async (files) =>
    encoder.encode((await Promise.all(files.map(async (file) => `${await sha256Hex(file.data)}  ${file.name}\n`))).join(''));

  const octets = payload.reduce((sum, file) => sum + file.data.length, 0);
  const tags = [
    { name: 'bagit.txt', data: encoder.encode('BagIt-Version: 1.0\nTag-File-Character-Encoding: UTF-8\n') },
    {
      name: 'bag-info.txt',
      data: encoder.encode(
        [
          `Process-Identifier: ${data.id}`,
          'Sort: state',
          'Kind: budget',
          'Kind-Name: Budget',
          `Form: ${FORM}`,
          `Title: ${oneLine(data.title)}`,
          `Producer: Budget (Web-App) ${VERSION}`,
          `Payload-Oxum: ${octets}.${payload.length}`,
          `Bag-Size: ${bagSize(octets)}`,
          '',
        ].join('\n'),
      ),
    },
    { name: 'manifest-sha256.txt', data: await manifestOf(payload) },
    { name: 'README.md', data: encoder.encode(readme(refs.length)) },
  ];
  const tagManifest = { name: 'tagmanifest-sha256.txt', data: await manifestOf(tags) };

  return writeZip(
    [...tags, tagManifest, ...payload].map((file) => ({ name: `${BASE_DIR}/${file.name}`, data: file.data })),
  );
}

function parseManifest(text) {
  const entries = new Map();
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line.trimEnd());
    if (!match || entries.has(match[2]) || /[\\\x00-\x1f]/.test(match[2])
      || match[2].split('/').some(part => !part || part === '.' || part === '..')) {
      throw new CassetteError('invalid-data', 'Ungültiges oder mehrdeutiges Prüfsummenmanifest.');
    }
    entries.set(match[2].normalize('NFC'), match[1].toLowerCase());
  }
  return entries;
}

function parseJson(name, text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new CassetteError('invalid-data', `${name} ist kein gültiges JSON.`, [String(error.message)]);
  }
}

/**
 * Reads a cassette and checks every file against the manifests.
 * @returns {Promise<{doc, attachments: Map<string, Uint8Array>, problems: string[]}>}
 *   problems lists deviations (changed, missing or unlisted files); the data could still be read.
 * @throws {CassetteError} if it is not a cassette, the form is unknown, or the data is invalid
 */
export async function readCassette(bytes) {
  let entries;
  try {
    entries = await readZip(bytes);
  } catch (error) {
    throw new CassetteError('not-a-cassette', `Das ist keine Budgetkassette. ${error.message}`);
  }
  entries = entries.filter((entry) => !/(^|\/)(__MACOSX\/|\.DS_Store$)/.test(entry.name));
  const marker = entries
    .filter((entry) => /(^|\/)bagit\.txt$/.test(entry.name))
    .sort((a, b) => a.name.length - b.name.length)[0];
  if (!marker) throw new CassetteError('not-a-cassette', 'Das ist keine Budgetkassette: bagit.txt fehlt.');
  const prefix = marker.name.slice(0, -'bagit.txt'.length);

  const files = new Map();
  const problems = [];
  for (const entry of entries) {
    if (!entry.name.startsWith(prefix)) {
      problems.push(`${entry.name}: liegt ausserhalb der Kassette und wird übergangen.`);
      continue;
    }
    const name = entry.name.slice(prefix.length);
    if (files.has(name)) problems.push(`${name}: kommt mehrmals in der Kassette vor.`);
    files.set(name, entry.data);
    if (!entry.crcOk) problems.push(`${name}: Die ZIP-Prüfsumme stimmt nicht; die Datei ist beschädigt.`);
  }
  return parseFiles(files, problems);
}

// Only for a committed revision. Deferred receipts carry verified directory
// metadata, never placeholder bytes that could be exported or persisted.
export async function readOverview(files, deferred) {
  const opened = await parseFiles(files, [], deferred);
  if (opened.problems.length) throw new Error(opened.problems.join('; '));
  return opened;
}

async function parseFiles(files, problems, deferred = new Map()) {
  const textOf = (name) => {
    try {
      return decoder.decode(files.get(name));
    } catch {
      throw new CassetteError('invalid-data', `${name} ist kein gültiges UTF-8.`);
    }
  };

  // The form first: an unknown form is not opened, whatever else is in the file.
  if (!files.has('data/budget.json')) throw new CassetteError('not-a-cassette', 'Das ist keine Budgetkassette: data/budget.json fehlt.');
  const head = parseJson('data/budget.json', textOf('data/budget.json'));
  if (head?.form !== FORM) {
    throw new CassetteError(
      'unknown-form',
      `Diese Kassette hat die Form «${head?.form ?? 'unbekannt'}». Diese Fassung der App kennt nur «${FORM}» ` +
        'und öffnet sie darum nicht, damit beim Speichern nichts verloren geht.',
    );
  }

  // Integrity: every payload file against manifest-sha256.txt, the tag files against tagmanifest-sha256.txt.
  const checkAgainst = async (manifestName, isCovered) => {
    if (!files.has(manifestName)) {
      problems.push(`${manifestName} fehlt; die Dateien liessen sich nicht prüfen.`);
      return;
    }
    const manifest = parseManifest(textOf(manifestName));
    for (const [name, expected] of manifest) {
      if (deferred.has(name)) {
        if (deferred.get(name).sha256 !== expected) problems.push(name + ': Beleg-Prüfsumme stimmt nicht.');
      } else if (!files.has(name)) problems.push(`${name}: steht in ${manifestName}, fehlt aber.`);
      else if ((await sha256Hex(files.get(name))) !== expected) {
        problems.push(`${name}: Die Prüfsumme weicht von ${manifestName} ab; die Datei wurde verändert.`);
      }
    }
    for (const name of [...files.keys(), ...deferred.keys()]) {
      if (isCovered(name) && !manifest.has(name)) problems.push(`${name}: steht nicht in ${manifestName}.`);
    }
  };
  await checkAgainst('manifest-sha256.txt', (name) => name.startsWith('data/'));
  await checkAgainst('tagmanifest-sha256.txt', (name) =>
    ['bagit.txt', 'bag-info.txt', 'manifest-sha256.txt', 'README.md'].includes(name),
  );

  if (files.has('bag-info.txt')) {
    const oxum = /^Payload-Oxum:\s*(\d+)\.(\d+)\s*$/m.exec(textOf('bag-info.txt'));
    const payload = [...files].filter(([name]) => name.startsWith('data/'));
    const octets = payload.reduce((sum, [, content]) => sum + content.length, 0)
      + [...deferred.values()].reduce((sum, file) => sum + file.size, 0);
    if (!oxum) problems.push('bag-info.txt: Payload-Oxum fehlt.');
    else if (Number(oxum[1]) !== octets || Number(oxum[2]) !== payload.length + deferred.size) {
      problems.push(
        `bag-info.txt: Payload-Oxum nennt ${oxum[1]} Bytes in ${oxum[2]} Dateien, vorhanden sind ${octets} Bytes in ${payload.length} Dateien.`,
      );
    }
  } else problems.push('bag-info.txt fehlt.');

  // The data.
  const doc = { ...head };
  for (const table of TABLES) {
    const name = `data/${table}.jsonl`;
    doc[table] = [];
    if (!files.has(name)) {
      if (!OPTIONAL_TABLES.includes(table)) problems.push(`${name} fehlt und gilt als leer.`);
      continue;
    }
    textOf(name)
      .split('\n')
      .forEach((line, index) => {
        if (line.trim()) doc[table].push(parseJson(`${name} Zeile ${index + 1}`, line));
      });
  }
  const errors = validateDoc(doc);
  if (errors.length) {
    throw new CassetteError('invalid-data', 'Die Daten der Kassette passen nicht zum Schema und werden nicht geöffnet.', [...problems, ...errors]);
  }

  const attachments = new Map();
  for (const [sha256, ext] of referencedAttachments(doc)) {
    const content = files.get(`data/attachments/${sha256}.${ext}`);
    if (deferred.has(`data/attachments/${sha256}.${ext}`)) continue;
    if (!content) problems.push(`data/attachments/${sha256}.${ext}: Der Anhang fehlt, eine Buchung verweist darauf.`);
    else attachments.set(sha256, content);
  }
  return { doc: canonical(doc), attachments, problems };
}
