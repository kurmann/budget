import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { buildExample } from '../js/core/example.js';
import { sha256Hex, writeCassette } from '../js/core/cassette.js';
import { cassetteFiles, materialize } from '../js/core/file-revision.js';
import { memoryBackend } from '../js/core/draft.js';
import { checkedCassette, createSyncStore, exchangeCassette, pendingCassette, remoteCassette } from '../js/core/sync.js';
import { fileService } from '../js/server/file-service.js';

const project = '11111111-1111-4111-8111-111111111111';
const alice = '22222222-2222-4222-8222-222222222222';
const bob = '33333333-3333-4333-8333-333333333333';
const outsider = '44444444-4444-4444-8444-444444444444';

async function environment() {
  const sql = new PGlite();
  await sql.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users (id uuid primary key);
    create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    insert into auth.users values ('${alice}'),('${bob}'),('${outsider}');`);
  await sql.exec(await readFile(new URL('../supabase/file-sync.sql', import.meta.url), 'utf8'));
  await sql.exec(`insert into budget_files.projects(id,title) values ('${project}','Erfundener Haushalt');
    insert into budget_files.members values ('${project}','${alice}'),('${project}','${bob}');`);
  const db = { async call({ actor, project, action, value }) {
    const result = await sql.query('select public.budget_file_api($1::uuid,$2::uuid,$3::text,$4::jsonb) as result', [actor, project, action, JSON.stringify(value)]);
    return result.rows[0].result;
  } };
  const objects = new Map(); const puts = [];
  const storage = {
    async put(p, hash, bytes) { const key = `${p}/${hash}`; if (!objects.has(key)) { objects.set(key, bytes.slice()); puts.push(hash); } },
    async get(p, hash) { const bytes = objects.get(`${p}/${hash}`); if (!bytes) throw new Error('Storage fehlt'); return bytes.slice(); },
  };
  const client = (actor, p = project) => {
    const request = (action, value = {}, body) => fileService({ actor, project: p, action, value, body }, db, storage);
    return { read: () => request('head'), have: hashes => request('have', { hashes }),
      get: hash => request('get', { hash }), put: (hash, bytes) => request('put', { hash }, bytes),
      commit: value => request('commit', value), history: () => request('history'),
      revision: operation => request('revision', { operation }) };
  };
  return { sql, client, puts, objects, storage };
}

// This runs the real PostgreSQL migration/function in WASM and the actual domain/service modules.
// It does not claim a deployed Supabase/Auth/Storage integration or multiple PostgreSQL connections.
test('Dateiabgleich: vollständiger Rundlauf mit echter SQL-Freigabe, Abbrüchen, zwei Konten und Export', async t => {
  const env = await environment(); t.after(() => env.sql.close());
  const a = env.client(alice), b = env.client(bob), denied = env.client(outsider);
  const example = await buildExample(sha256Hex);
  const base = await writeCassette(example.doc, example.attachments);
  const backend = memoryBackend();
  let store = createSyncStore(backend);
  await store.save(pendingCassette(base, 0));
  // Reopen storage abstraction; actual browser/native restart is tested separately.
  store = createSyncStore(backend);
  const pending = await store.read();
  assert.deepEqual(pending.bytes, base);

  await t.test('unvollständiger Upload wird nicht freigegeben; Wiederholung verwendet fertige Dateien', async () => {
    let count = 0;
    const interrupted = { ...a, async put(hash, bytes) { if (++count === 4) throw new Error('Netz weg'); return a.put(hash, bytes); } };
    await assert.rejects(exchangeCassette(pending, interrupted), /Netz weg/);
    assert.equal((await a.read()).revision, 0);
    const directory = (await cassetteFiles(base)).directory;
    await assert.rejects(a.commit({ directory, expected: 0, operation: pending.operation }), /unvollständig/);
    const outcome = await exchangeCassette(pending, a);
    await store.save(outcome.record);
    assert.equal(outcome.record.revision, 1);
    assert.equal(new Set(env.puts).size, env.puts.length);
  });
  await t.test('Journaländerung überträgt keine unveränderten Belege; verlorene Freigabeantwort ist idempotent', async () => {
    const oldAttachment = [...example.attachments.keys()][0];
    example.doc.journal[0].note = 'Offline nachgetragen';
    const changed = await writeCassette(example.doc, example.attachments);
    const record = pendingCassette(changed, 1);
    await store.save(record);
    const before = env.puts.length;
    const lost = { ...a, async commit(value) { await a.commit(value); throw new Error('Antwort weg'); } };
    await assert.rejects(exchangeCassette(record, lost), /Antwort weg/);
    assert.equal((await a.read()).revision, 2);
    assert(!env.puts.slice(before).includes(oldAttachment));
    const retried = await exchangeCassette(await store.read(), a);
    assert.equal(retried.record.revision, 2);
    assert.equal((await a.history()).length, 2);
    await store.save(retried.record);
  });
  await t.test('neuer Beleg >4 MiB einmal hochladen, inklusive vollständigem geprüftem Export', async () => {
    const bytes = new TextEncoder().encode('%PDF-1.4\n% ERFUNDENE PROBE\n' + 'x'.repeat(5 * 1024 * 1024));
    const hash = await sha256Hex(bytes);
    example.attachments.set(hash, bytes);
    example.doc.journal[0].attachments.push({ sha256: hash, ext: 'pdf', name: 'erfundener-beleg.pdf' });
    const record = pendingCassette(await writeCassette(example.doc, example.attachments), 2);
    const outcome = await exchangeCassette(record, a); await store.save(outcome.record);
    await exchangeCassette(record, a);
    assert.equal(env.puts.filter(value => value === hash).length, 1);
    const exported = await remoteCassette(b);
    assert.equal(exported.opened.attachments.get(hash).length, bytes.length);
    assert.deepEqual(exported.opened.problems, []);
    assert.deepEqual(await checkedCassette(exported.bytes), exported.opened);
  });
  await t.test('Versionskonflikt bewahrt beide serverseitigen Fassungen und lokale Sicherung', async () => {
    const before = await store.read();
    const remoteEdit = structuredClone(example.doc); remoteEdit.title = 'Im Büro geändert';
    const localEdit = structuredClone(example.doc); localEdit.title = 'Am Mac geändert';
    const remoteRecord = pendingCassette(await writeCassette(remoteEdit, example.attachments), before.revision);
    const localRecord = pendingCassette(await writeCassette(localEdit, example.attachments), before.revision);
    await exchangeCassette(remoteRecord, b);
    await store.save(localRecord);
    assert.deepEqual(await exchangeCassette(localRecord, a), { status: 'conflict' });
    const candidate = await a.revision(localRecord.operation);
    assert.equal(candidate.status, 'conflict');
    const preserved = await materialize(candidate.directory, a.get);
    assert.equal(preserved.opened.doc.title, localEdit.title);
    assert.equal((await remoteCassette(b)).opened.doc.title, remoteEdit.title);
    await store.backup(localRecord);
    assert.equal((await checkedCassette((await store.backups())[0].bytes)).doc.title, localEdit.title);
    // Lost reply can be recovered even after another writer advanced the head.
    assert.equal((await exchangeCassette(before, a)).status, 'received');
    const retryOld = await exchangeCassette(remoteRecord, b);
    assert.equal(retryOld.record.revision, 4);
  });
  await t.test('Berechtigungen gelten auch für bekannte Hashes, Revisionen und Uploads', async () => {
    const hash = env.puts[0];
    await assert.rejects(denied.read(), /Member required/);
    await assert.rejects(denied.get(hash), /Member required/);
    await assert.rejects(denied.have([hash]), /Member required/);
    await assert.rejects(denied.put(hash, env.objects.get(`${project}/${hash}`)), /Member required/);
    await assert.rejects(denied.revision(pending.operation), /Member required/);
    const other = '55555555-5555-4555-8555-555555555555';
    await env.sql.exec(`insert into budget_files.projects(id,title) values ('${other}','Privates Projekt');
      insert into budget_files.members values ('${other}','${alice}');`);
    await assert.rejects(env.client(bob, other).get(hash), /Member required/);
    await assert.rejects(env.client(alice, other).get(hash), /nicht registriert/);
    await env.sql.exec(`delete from budget_files.members where user_id = '${bob}'`);
    await assert.rejects(b.read(), /Member required/);
  });
  await t.test('Browserrollen dürfen weder Tabellen noch privilegierte Freigabefunktion aufrufen', async () => {
    await env.sql.exec('set role authenticated');
    await assert.rejects(env.sql.query('select * from budget_files.operations'), /permission denied/);
    await assert.rejects(env.sql.query(`select public.budget_file_api('${alice}','${project}','head','{}')`), /permission denied/);
    await env.sql.exec('reset role');
    assert.equal((await env.sql.query('select public from storage.buckets')).rows[0].public, false);
  });
});

test('Dateiverzeichnis: Integrität, unsichere Pfade, doppelte Einträge, geänderte Bytes und Vorgangskennung', async t => {
  const env = await environment(); t.after(() => env.sql.close()); const a = env.client(alice);
  const e = await buildExample(sha256Hex); const bytes = await writeCassette(e.doc,e.attachments);
  const { directory, blobs } = await cassetteFiles(bytes);
  await assert.rejects(materialize({ ...directory, form: 'unbekannt' }, hash => blobs.get(hash)), /Unbekannt/);
  await assert.rejects(materialize({ ...directory, files: [...directory.files, directory.files[0]] }, hash => blobs.get(hash)), /doppelte/);
  const unsafe = structuredClone(directory); unsafe.files[0].path = '../escape';
  await assert.rejects(materialize(unsafe, hash => blobs.get(hash)), /Ungültiger/);
  const [hash, content] = [...blobs][0];
  await assert.rejects(a.put(hash, new Uint8Array([9])), /ungültig/);
  await assert.rejects(materialize(directory, () => new Uint8Array([1])), /Prüfsumme/);
  const record = pendingCassette(bytes,0); await exchangeCassette(record,a);
  const changed = structuredClone(directory); changed.files[0].size++;
  await assert.rejects(a.commit({ expected:0, operation:record.operation, directory:changed }), /Dateigrösse/);
  // Direct trusted-API misuse is rejected too, not only by the domain service.
  await assert.rejects(env.sql.query('select public.budget_file_api($1,$2,$3,$4)', [alice,project,'commit',JSON.stringify({expected:1,operation:record.operation,directory})]), /Operation reused/);
});

test('Web-Haushalt öffnet nur nach Rechteprüfung und synchronisiert den Import mit dem Mac', async t => {
  const { openHousehold, importHousehold } = await import('../js/core/household.js');
  const env = await environment(); t.after(() => env.sql.close());
  const cloud = { ...env.client(alice), userId: async () => alice };
  const db = memoryBackend();
  const database = user => { assert.equal(user, alice); return db; };
  const start = await openHousehold(cloud, database);
  assert.equal(start.record, null);
  const example = await buildExample(sha256Hex);
  const bytes = await writeCassette(example.doc, example.attachments);
  const upload = await importHousehold(bytes, null, start.store, cloud);
  const saved = await db.get('working');
  assert.equal(saved.bytes, undefined);
  assert.ok(saved.blobs instanceof Map);
  const reopened = await openHousehold(cloud, database);
  assert.equal(reopened.record.operation, upload.record.operation);
  await assert.rejects(importHousehold(bytes, reopened.record, start.store, cloud), /zuerst abgleichen/);
  const sent = await exchangeCassette(reopened.record, cloud);
  await start.store.save(sent.record);
  const mac = await exchangeCassette(null, env.client(bob));
  assert.deepEqual(mac.opened.doc, example.doc);
  const previous = await openHousehold(cloud, database);
  assert.equal(previous.record.revision, 1);
  const other = await buildExample(sha256Hex);
  other.doc.id = '01J00000000000000000000000';
  await assert.rejects(importHousehold(await writeCassette(other.doc, other.attachments), previous.record, start.store, cloud), /anderen Haushalt/);
  const changed = await writeCassette({ ...example.doc, title: 'Vom Mac' }, example.attachments);
  await exchangeCassette(pendingCassette(changed, 1), env.client(bob));
  await assert.rejects(importHousehold(bytes, previous.record, start.store, cloud), /zuerst abgleichen/);
  assert.equal((await openHousehold(cloud, database)).opened.doc.title, 'Vom Mac');
  await assert.rejects(openHousehold({ ...env.client(outsider), userId: async () => outsider }, () => assert.fail('Kein Speicherzugriff')), /Member required/);
  await assert.rejects(openHousehold({ userId: async () => null }, database), /anmelden/);
});
