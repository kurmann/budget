import test from 'node:test';
import assert from 'node:assert/strict';

import { sha256Hex } from '../js/core/cassette.js';
import { createDraftStore, idbBackend, makeDraft, memoryBackend, openDraft } from '../js/core/draft.js';
import { buildExample } from '../js/core/example.js';

test('Entwurf: die Kassette geht hinein und kommt gleich wieder heraus', async () => {
  const { doc, attachments } = await buildExample(sha256Hex);
  doc.journal.push({ id: 'j-neu', pot: 'pot-ferien', date: '2026-12-04', what: 'Ungespeichert', area: '', in: 0, out: 1250, note: '', attachments: [] });
  const record = await makeDraft(doc, attachments, { fileName: 'Familie.budget', dirtySince: '2026-12-04T14:32:00.000Z' });
  assert.equal(record.id, doc.id);
  assert.equal(record.title, 'Beispielhaushalt');
  assert.ok(record.bytes instanceof Uint8Array);

  const back = await openDraft(record);
  assert.deepEqual(back.problems, []);
  assert.equal(back.fileName, 'Familie.budget');
  assert.equal(back.dirtySince, '2026-12-04T14:32:00.000Z');
  assert.ok(back.doc.journal.some((entry) => entry.id === 'j-neu'), 'die ungespeicherte Buchung ist da');
  assert.equal(back.attachments.size, 1, 'auch der Beleg');
});

test('Entwurf: eine Kassette, ein Entwurf; neueste zuerst; entfernen und leeren', async () => {
  const store = createDraftStore(memoryBackend());
  const { doc, attachments } = await buildExample(sha256Hex);
  const other = structuredClone(doc);
  other.id = '01ANDERE0KASSETTE000000000';
  other.title = 'Andere';

  await store.save(await makeDraft(doc, attachments, { dirtySince: '2026-12-04T10:00:00.000Z' }));
  await store.save(await makeDraft(other, attachments, { dirtySince: '2026-12-04T12:00:00.000Z' }));
  assert.deepEqual((await store.list()).map((record) => record.title), ['Andere', 'Beispielhaushalt']);

  // Saving again replaces the draft of the same cassette instead of adding one.
  doc.title = 'Beispielhaushalt 2';
  await store.save(await makeDraft(doc, attachments, { dirtySince: '2026-12-04T10:00:00.000Z' }));
  assert.deepEqual((await store.list()).map((record) => record.title), ['Andere', 'Beispielhaushalt 2']);

  await store.remove(doc.id);
  assert.deepEqual((await store.list()).map((record) => record.title), ['Andere']);
  await store.remove('gibt-es-nicht');
  await store.clear();
  assert.deepEqual(await store.list(), []);
});

test('Entwurf: was keine Entwurf-Zeile ist, wird übergangen; ein beschädigter Entwurf lässt sich nicht öffnen', async () => {
  const backend = memoryBackend();
  await backend.put({ id: 'kaputt', dirtySince: 'x' });
  await backend.put({ id: 'ohne-zeit', bytes: new Uint8Array(1) });
  assert.deepEqual(await createDraftStore(backend).list(), []);
  await assert.rejects(openDraft({ id: 'x', dirtySince: '2026-12-04T10:00:00.000Z', bytes: new Uint8Array([1, 2, 3]) }), /keine Budgetkassette/);
});

test('Entwurf: ohne IndexedDB meldet der Speicher es, statt still zu scheitern', async () => {
  await assert.rejects(idbBackend(undefined).getAll(), /keinen Speicher für Entwürfe/);
});
