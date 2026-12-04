import test from 'node:test';
import assert from 'node:assert/strict';

import { CassetteError, readCassette, sha256Hex, writeCassette } from '../js/core/cassette.js';
import { crc32, readZip, writeZip } from '../js/core/zip.js';
import { canonical, emptyDoc, newId, newUlid, validateDoc } from '../js/core/model.js';
import { buildExample } from '../js/core/example.js';
import { SCHEMA, validate } from '../js/core/schema.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Replaces the content of one file in a cassette without touching the manifests. */
async function tamper(bytes, name, change) {
  const entries = await readZip(bytes);
  return writeZip(entries.map((entry) => (entry.name === name ? { name, data: change(entry.data) } : entry)));
}

test('ZIP: CRC-32, ungepackt, UTF-8-Kennzeichen, NFC, feste Zeit', async () => {
  assert.equal(crc32(encoder.encode('123456789')), 0xcbf43926);
  const zip = writeZip([{ name: 'ordner/ä.txt', data: encoder.encode('hallo') }]); // NFD name
  const view = new DataView(zip.buffer);
  assert.equal(view.getUint16(6, true) & 0x0800, 0x0800, 'UTF-8-Kennzeichen');
  assert.equal(view.getUint16(8, true), 0, 'ungepackt');
  assert.equal(view.getUint16(10, true), 0, 'Zeit');
  assert.equal(view.getUint16(12, true), 0x21, 'Datum 1980-01-01');
  const [entry] = await readZip(zip);
  assert.equal(entry.name, 'ordner/ä.txt');
  assert.equal(decoder.decode(entry.data), 'hallo');
  assert.equal(entry.crcOk, true);
  await assert.rejects(readZip(encoder.encode('kein zip')), /Kein ZIP/);
});

test('ZIP: liest auch gepackte Einträge (deflate) eines anderen Programms', async () => {
  // "hallo hallo hallo" packed with deflate, produced by a standard zip tool layout written by hand here.
  const raw = encoder.encode('hallo hallo hallo hallo hallo');
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const packed = new Uint8Array(await new Response(stream).arrayBuffer());
  const stored = writeZip([{ name: 'a.txt', data: packed }]);
  const view = new DataView(stored.buffer);
  const centralStart = view.getUint32(stored.length - 22 + 16, true);
  for (const [methodAt, crcAt, sizeAt] of [[8, 14, 22], [centralStart + 10, centralStart + 16, centralStart + 24]]) {
    view.setUint16(methodAt, 8, true);
    view.setUint32(crcAt, crc32(raw), true);
    view.setUint32(sizeAt, raw.length, true);
  }
  const [entry] = await readZip(stored);
  assert.equal(decoder.decode(entry.data), 'hallo hallo hallo hallo hallo');
  assert.equal(entry.crcOk, true);
});

test('Kassette: schreiben und lesen ergibt identische Daten', async () => {
  const { doc, attachments } = await buildExample(sha256Hex);
  const bytes = await writeCassette(doc, attachments);
  const read = await readCassette(bytes);
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.doc, canonical(doc));
  assert.deepEqual(read.doc, doc, 'das Beispiel ist bereits in kanonischer Form');
  assert.equal(read.attachments.size, 1);
  const [[sha256, content]] = [...read.attachments];
  assert.equal(await sha256Hex(content), sha256);
  assert.deepEqual(content, attachments.get(sha256));
});

test('Kassette: zweimal speichern ergibt identische Bytes', async () => {
  const { doc, attachments } = await buildExample(sha256Hex);
  const first = await writeCassette(doc, attachments);
  const second = await writeCassette(structuredClone(doc), attachments);
  assert.deepEqual(first, second);
  // Open and save again without a change: still the same bytes.
  const read = await readCassette(first);
  const third = await writeCassette(read.doc, read.attachments);
  assert.deepEqual(third, first);
  // The order in which entries were made does not matter where the format sorts.
  const shuffled = structuredClone(doc);
  shuffled.journal.reverse();
  shuffled.journal.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)); // same day order is kept by the format
  assert.deepEqual(await writeCassette(shuffled, attachments), first);
});

test('Kassette: Aufbau nach BagIt, Manifest und Payload-Oxum stimmen', async () => {
  const { doc, attachments } = await buildExample(sha256Hex);
  const entries = await readZip(await writeCassette(doc, attachments));
  const names = entries.map((entry) => entry.name);
  assert.deepEqual(names.slice(0, 5), [
    'budget/bagit.txt', 'budget/bag-info.txt', 'budget/manifest-sha256.txt', 'budget/README.md', 'budget/tagmanifest-sha256.txt',
  ]);
  const payload = entries.filter((entry) => entry.name.startsWith('budget/data/'));
  assert.deepEqual(payload.map((entry) => entry.name), [...payload.map((entry) => entry.name)].sort());
  const text = (name) => decoder.decode(entries.find((entry) => entry.name === `budget/${name}`).data);
  assert.equal(text('bagit.txt'), 'BagIt-Version: 1.0\nTag-File-Character-Encoding: UTF-8\n');
  const octets = payload.reduce((sum, entry) => sum + entry.data.length, 0);
  assert.match(text('bag-info.txt'), new RegExp(`^Payload-Oxum: ${octets}\\.${payload.length}$`, 'm'));
  assert.match(text('bag-info.txt'), /^Form: budget\/1$/m);
  const manifest = text('manifest-sha256.txt').trimEnd().split('\n');
  assert.equal(manifest.length, payload.length);
  for (const line of manifest) {
    const [sum, name] = line.split('  ');
    assert.equal(await sha256Hex(entries.find((entry) => entry.name === `budget/${name}`).data), sum);
  }
  const attachment = payload.find((entry) => entry.name.includes('/attachments/'));
  assert.equal(attachment.name, `budget/data/attachments/${await sha256Hex(attachment.data)}.png`);
  assert.equal(text('data/journal.jsonl').split('\n').length - 1, doc.journal.length, 'ein Eintrag pro Zeile');
  assert.doesNotMatch(text('bag-info.txt') + text('data/budget.json'), /20\d\d-\d\d-\d\dT|Bagging-Date|saved|modified/i);
  assert.deepEqual(JSON.parse(text('data/budget.schema.json')), SCHEMA);
});

test('Kassette: manipulierte Datei wird gemeldet', async () => {
  const { doc, attachments } = await buildExample(sha256Hex);
  const bytes = await writeCassette(doc, attachments);

  const changed = await tamper(bytes, 'budget/data/journal.jsonl', (data) =>
    encoder.encode(decoder.decode(data).replace('"out":129000', '"out":129001')),
  );
  const read = await readCassette(changed);
  assert.equal(read.problems.length, 1);
  assert.match(read.problems[0], /data\/journal\.jsonl: Die Prüfsumme weicht/);

  const attachmentName = (await readZip(bytes)).find((entry) => entry.name.includes('/attachments/')).name;
  const longer = await tamper(bytes, attachmentName, (data) => Uint8Array.from([...data, 0]));
  const problems = (await readCassette(longer)).problems;
  assert.ok(problems.some((problem) => /attachments.*Prüfsumme weicht/.test(problem)));
  assert.ok(problems.some((problem) => /Payload-Oxum/.test(problem)));

  const label = await tamper(bytes, 'budget/bag-info.txt', (data) => encoder.encode(decoder.decode(data).replace('Title: ', 'Title: X')));
  assert.match((await readCassette(label)).problems.join('\n'), /bag-info\.txt: Die Prüfsumme weicht von tagmanifest-sha256\.txt ab/);

  const entries = await readZip(bytes);
  const missing = writeZip(entries.filter((entry) => !entry.name.includes('/attachments/')));
  assert.match((await readCassette(missing)).problems.join('\n'), /fehlt/);
  const extra = writeZip([...entries, { name: 'budget/data/fremd.txt', data: encoder.encode('x') }]);
  assert.match((await readCassette(extra)).problems.join('\n'), /data\/fremd\.txt: steht nicht in manifest-sha256\.txt/);

  // A flipped byte inside the file (bit rot) is found as well.
  const rotten = bytes.slice();
  const needle = encoder.encode('Waschmaschine');
  const at = rotten.findIndex((_, index) => needle.every((byte, offset) => rotten[index + offset] === byte));
  rotten[at] ^= 1;
  assert.match((await readCassette(rotten)).problems.join('\n'), /journal\.jsonl/);
});

test('Kassette: unbekannte Form wird nicht geöffnet', async () => {
  const { doc, attachments } = await buildExample(sha256Hex);
  const bytes = await writeCassette(doc, attachments);
  const future = await tamper(bytes, 'budget/data/budget.json', (data) =>
    encoder.encode(decoder.decode(data).replace('budget/1', 'budget/2')),
  );
  await assert.rejects(readCassette(future), (error) => error instanceof CassetteError && error.code === 'unknown-form' && /budget\/2/.test(error.message));
  await assert.rejects(writeCassette({ ...doc, form: 'budget/2' }, attachments), (error) => error.code === 'invalid-data');
});

test('Kassette: Fremdes und Ungültiges wird abgewiesen', async () => {
  await assert.rejects(readCassette(encoder.encode('irgendetwas')), (error) => error.code === 'not-a-cassette');
  await assert.rejects(readCassette(writeZip([{ name: 'a.txt', data: encoder.encode('x') }])), /bagit\.txt fehlt/);
  const { doc, attachments } = await buildExample(sha256Hex);
  const bytes = await writeCassette(doc, attachments);
  const broken = await tamper(bytes, 'budget/data/pots.jsonl', (data) =>
    encoder.encode(decoder.decode(data).replace('"monthlyDeposit":30000', '"monthlyDeposit":"viel"')),
  );
  await assert.rejects(readCassette(broken), (error) => error.code === 'invalid-data' && /monthlyDeposit/.test(error.details.join()));
  await assert.rejects(writeCassette(doc, new Map()), /Anhang .* fehlt/);
});

test('Kassette: auch ohne Oberordner und neu gepackt lesbar', async () => {
  const { doc, attachments } = await buildExample(sha256Hex);
  const entries = await readZip(await writeCassette(doc, attachments));
  const flat = writeZip([
    ...entries.map((entry) => ({ name: entry.name.replace(/^budget\//, ''), data: entry.data })),
    { name: '__MACOSX/._bagit.txt', data: encoder.encode('x') },
    { name: '.DS_Store', data: encoder.encode('x') },
  ]);
  const read = await readCassette(flat);
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.doc, doc);
});

test('Modell: leeres Dokument, Kennungen, Prüfung der Verweise', async () => {
  const doc = emptyDoc();
  assert.deepEqual(validateDoc(doc), []);
  assert.match(doc.id, /^[0-9A-HJKMNP-TV-Z]{26}$/);
  assert.match(newId(), /^[0-9a-z]{10}$/);
  assert.equal(newUlid(0).slice(0, 10), '0000000000');
  const read = await readCassette(await writeCassette(doc));
  assert.deepEqual(read.doc, doc);

  doc.pots.push({ id: 'pot-a', name: 'A', monthlyDeposit: 0, goal: null, note: '' });
  doc.wishes.push({ id: 'w-1', pot: 'pot-b', what: 'x', estimate: null, status: '', note: '' });
  assert.match(validateDoc(doc).join(), /Topf «pot-b» gibt es nicht/);
  doc.wishes[0].pot = 'pot-a';
  doc.wishes[0].id = 'pot-a';
  assert.match(validateDoc(doc).join(), /mehrfach/);
  assert.match(validate(SCHEMA.$defs.items, { id: 'ab', group: 'G', name: 'N', amount: -1, rhythm: 'day', note: '', x: 1 }).join(), /kleiner als 0.*|erlaubt/);
});

test('Kanonische Form: Gruppen bleiben beisammen, Journal nach Topf und Datum', async () => {
  const { doc } = await buildExample(sha256Hex);
  doc.items.push({ id: 'it-neu', group: 'Wohnen', name: 'Nebenkosten', amount: 1000, rhythm: 'month', note: '' });
  doc.journal.unshift({ id: 'j-neu', pot: 'pot-ferien', date: '2026-01-01', what: 'x', area: '', in: 1, out: 0, note: '', attachments: [], origin: '' });
  const result = canonical(doc);
  assert.equal(result.items[3].id, 'it-neu');
  assert.equal(result.journal.findIndex((entry) => entry.id === 'j-neu'), 8);
  assert.equal('origin' in result.journal[8], false, 'leere Herkunft wird nicht geschrieben');
  assert.deepEqual(Object.keys(result.items[0]), ['id', 'group', 'name', 'amount', 'rhythm', 'note']);
});

test('Version: eine Quelle, index.html und package.json tragen denselben Wert', async () => {
  const { VERSION } = await import('../js/core/version.js');
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.deepEqual([...html.matchAll(/\?v=([^"]+)"/g)].map((match) => match[1]), [VERSION, VERSION]);
  assert.equal(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version, VERSION);
  // Every relative import carries the version, so a browser never mixes modules of two releases.
  const { readdir } = await import('node:fs/promises');
  const files = ['../js/app.js', ...(await readdir(new URL('../js/core/', import.meta.url))).map((name) => `../js/core/${name}`)];
  for (const file of files) {
    const source = await readFile(new URL(file, import.meta.url), 'utf8');
    for (const [, specifier] of source.matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
      assert.ok(specifier.endsWith(`.js?v=${VERSION}`), `${file}: ${specifier}`);
    }
  }
  const { doc, attachments } = await buildExample(sha256Hex);
  const entries = await readZip(await writeCassette(doc, attachments));
  assert.match(decoder.decode(entries.find((entry) => entry.name === 'budget/bag-info.txt').data), new RegExp(`^Producer: Budget \\(Web-App\\) ${VERSION}$`, 'm'));
});

test('Kompatibilität: eine Kassette von 0.2.1 (ohne texts.jsonl) öffnet ohne Meldung und bleibt gleich', async () => {
  const { readFile } = await import('node:fs/promises');
  const old = new Uint8Array(await readFile(new URL('./fixtures/v0.2.1.budget', import.meta.url)));
  const names = (await readZip(old)).map((entry) => entry.name);
  assert.ok(!names.includes('budget/data/texts.jsonl'), 'die Fixture stammt aus der Zeit vor den Texten');
  const read = await readCassette(old);
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.doc.texts, []);
  assert.equal(read.doc.journal.length, 11);
  // Same data as today's example, minus what 0.3 added to it.
  const { doc: example } = await buildExample(sha256Hex);
  assert.deepEqual(read.doc.journal.filter((entry) => entry.id !== 'j-104').map(({ dates, ...entry }) => entry), example.journal.filter((entry) => entry.id !== 'j-104').map(({ dates, ...entry }) => entry));
  // Saved again, it is a cassette of today with an empty texts.jsonl, and reads back the same.
  const again = await readCassette(await writeCassette(read.doc, read.attachments));
  assert.deepEqual(again.problems, []);
  assert.deepEqual(again.doc, read.doc);
  // Nothing new appears in the lines as long as nothing new is used.
  const lines = decoder.decode((await readZip(await writeCassette(read.doc, read.attachments))).find((entry) => entry.name === 'budget/data/plan.jsonl').data);
  assert.doesNotMatch(lines, /"area"|"dates"|"attachments"/);
});

test('Texte: Zeilen, Reihenfolge (Budget zuerst, dann nach Topf), Prüfung des Topfs', async () => {
  const { doc, attachments } = await buildExample(sha256Hex);
  assert.deepEqual(doc.texts.map((entry) => entry.id), ['t-001', 't-002', 't-003']);
  const bytes = await writeCassette(doc, attachments);
  const entries = await readZip(bytes);
  const lines = decoder.decode(entries.find((entry) => entry.name === 'budget/data/texts.jsonl').data).trimEnd().split('\n');
  assert.equal(lines.length, 3);
  assert.deepEqual(Object.keys(JSON.parse(lines[0])), ['id', 'pot', 'kind', 'title', 'text', 'source']);
  assert.equal(JSON.parse(lines[0]).pot, '', 'leer: das ganze Budget');
  assert.deepEqual((await readCassette(bytes)).doc.texts, doc.texts);

  const shuffled = structuredClone(doc);
  shuffled.texts.reverse();
  assert.deepEqual(canonical(shuffled).texts.map((entry) => entry.pot), ['', '', 'pot-anschaffungen']);

  shuffled.texts[0].pot = 'pot-fehlt';
  assert.match(validateDoc(shuffled).join(), /texts\.jsonl Zeile 1: Topf «pot-fehlt» gibt es nicht/);
  shuffled.texts[0].pot = '';
  shuffled.texts[0].kind = 'gedicht';
  assert.match(validateDoc(shuffled).join(), /erlaubt sind principle, quote, explanation, note/);
});

test('Neue Felder: Bereich, weitere Daten und Belege an Plan und Wunsch; leere Felder stehen nicht in der Zeile', async () => {
  const { doc, attachments } = await buildExample(sha256Hex);
  const offer = new Uint8Array([1, 2, 3, 4]);
  const sha = await sha256Hex(offer);
  const wish = doc.wishes[0];
  wish.attachments = [{ sha256: sha, ext: 'pdf', name: 'offerte.pdf' }];
  wish.dates = [{ label: 'Angebot gültig bis', date: '2027-02-28' }];
  attachments.set(sha, offer);
  const plain = doc.wishes[1];
  plain.attachments = [];
  plain.dates = [];
  plain.area = '';

  const bytes = await writeCassette(doc, attachments);
  const read = await readCassette(bytes);
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.attachments.get(sha), offer, 'der Beleg am Wunsch liegt in der Kassette');
  assert.deepEqual(read.doc.wishes[0].attachments, wish.attachments);
  const [first, second] = decoder.decode((await readZip(bytes)).find((entry) => entry.name === 'budget/data/wishes.jsonl').data).trimEnd().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(Object.keys(first), ['id', 'pot', 'what', 'estimate', 'status', 'note', 'area', 'dates', 'attachments']);
  assert.deepEqual(Object.keys(second), ['id', 'pot', 'what', 'estimate', 'status', 'note']);

  // A receipt that no entry refers to any longer is not written.
  wish.attachments = [];
  const without = await readCassette(await writeCassette(doc, attachments));
  assert.equal(without.attachments.size, 1, 'nur der Beleg der Waschmaschine');
  // A receipt that is missing is reported, whichever table refers to it.
  doc.plan[0].attachments = [{ sha256: 'b'.repeat(64), ext: 'png', name: 'fehlt.png' }];
  await assert.rejects(writeCassette(doc, attachments), /Anhang b+\.png fehlt/);
  // A date that is not a date is refused.
  doc.plan[0].attachments = [];
  doc.plan[0].dates = [{ label: 'x', date: '3.5.2026' }];
  assert.match(validateDoc(doc).join(), /plan\.jsonl Zeile 1.*dates/);
});

test('Werkzeug: Kassette aus JSON mit Texten, Bereich, Daten und Beleg an einem Wunsch', async () => {
  const { buildCassette } = await import('../tools/make-cassette.mjs');
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const dir = await mkdtemp(path.join(tmpdir(), 'budget-test-'));
  try {
    await writeFile(path.join(dir, 'offerte.pdf'), 'PDF-Platzhalter');
    const input = {
      id: '01BEISP1ELTEXTE00000000000',
      pots: [{ id: 'topf-a', name: 'Topf A' }],
      texts: [{ title: 'Regel', text: 'Zuerst sparen.' }, { pot: 'topf-a', kind: 'quote', text: 'Wenig, aber regelmässig.', source: 'erfunden' }],
      plan: [{ pot: 'topf-a', month: '2027-01', what: 'Sessel', out: '450.00', area: 'Möbel', dates: [{ label: 'Lieferung', date: '2027-01-20' }] }],
      wishes: [{ pot: 'topf-a', what: 'Lampe', attachments: [{ path: 'offerte.pdf' }] }],
    };
    const bytes = await buildCassette(input, dir);
    const { doc, attachments, problems } = await readCassette(bytes);
    assert.deepEqual(problems, []);
    assert.deepEqual(doc.texts.map((entry) => [entry.pot, entry.kind]), [['', 'note'], ['topf-a', 'quote']]);
    assert.deepEqual([doc.plan[0].out, doc.plan[0].area], [45000, 'Möbel']);
    assert.equal(doc.wishes[0].attachments[0].name, 'offerte.pdf');
    assert.equal(attachments.size, 1);
    assert.deepEqual(await buildCassette(input, dir), bytes, 'gleiche Eingabe, gleiche Bytes');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
