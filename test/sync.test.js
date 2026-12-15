import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyDoc } from '../js/core/model.js';
import { writeCassette } from '../js/core/cassette.js';
import { memoryBackend } from '../js/core/draft.js';
import {
  checkedCassette, createSyncStore, encodeCassette, exchangeCassette, MAX_UPLOAD, pendingCassette, remoteCassette,
} from '../js/core/sync.js';

test('Abgleich: offline speichern, nach Datenverlust der Antwort erneut senden, und öffnen', async () => {
  const bytes = await writeCassette(emptyDoc('Offline erfasst'));
  const backend = memoryBackend();
  await createSyncStore(backend).save(pendingCassette(bytes, 0));
  const reopened = createSyncStore(backend);
  const pending = await reopened.read();
  assert.deepEqual(pending.bytes, bytes);

  let remote;
  const cloud = {
    async write(record) {
      if (remote) {
        assert.equal(remote.operation, record.operation);
        assert.equal(remote.cassette, encodeCassette(record.bytes));
        return { status: 'saved', revision: 1 };
      }
      remote = { revision: 1, operation: record.operation, cassette: encodeCassette(record.bytes) };
      throw new Error('Verbindung unterbrochen');
    },
    async read() { return remote; },
  };
  await assert.rejects(exchangeCassette(pending, cloud), /Verbindung unterbrochen/);
  const outcome = await exchangeCassette(await reopened.read(), cloud);
  await reopened.save(outcome.record);
  assert.equal((await reopened.read()).operation, null);
  assert.equal((await remoteCassette(cloud)).opened.doc.title, 'Offline erfasst');
});

test('Abgleich: Konflikt lässt beide Fassungen als gültige Kassetten bestehen', async () => {
  const local = await writeCassette(emptyDoc('Lokal'));
  const remote = await writeCassette(emptyDoc('Im Büro'));
  const store = createSyncStore(memoryBackend());
  const record = pendingCassette(local, 1);
  await store.save(record);
  const cloud = {
    async write() { return { status: 'conflict', revision: 2 }; },
    async read() { return { revision: 2, cassette: encodeCassette(remote) }; },
  };
  assert.deepEqual(await exchangeCassette(await store.read(), cloud), { status: 'conflict' });
  const received = await remoteCassette(cloud);
  await store.backup(await store.read());
  await store.save({ bytes: received.bytes, revision: received.revision, operation: null });
  assert.equal((await checkedCassette((await store.read()).bytes)).doc.title, 'Im Büro');
  assert.equal((await checkedCassette((await store.backups())[0].bytes)).doc.title, 'Lokal');
  assert.throws(() => encodeCassette(new Uint8Array(MAX_UPLOAD + 1)), /4 MiB/);
});
