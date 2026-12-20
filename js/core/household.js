// The web workspace persists a verified file index and binary contents, never an archive.
// ZIP bytes are transient adapters to the shared Budget validator and interchange code.
import { cassetteFiles, materialize, overview } from './file-revision.js?v=0.11.0';
import { checkedCassette, createSyncStore, exchangeCassette, pendingCassette } from './sync.js?v=0.11.0';

export function projectBackend(db) {
  async function unpack(record) {
    if (!record) return null;
    const { directory, blobs, ...meta } = record;
    const { bytes } = await materialize(directory, hash => blobs.get(hash));
    return { ...meta, bytes };
  }
  return {
    get: async id => unpack(await db.get(id)),
    getAll: async () => Promise.all((await db.getAll()).map(unpack)),
    async put({ bytes, ...meta }) {
      const { directory, blobs } = await cassetteFiles(bytes);
      await db.put({ ...meta, directory, blobs });
    },
  };
}

// Called under the project lock. No cached content is read before both checks succeed.
export async function openHousehold(cloud, database, lazy = false) {
  const user = await cloud.userId();
  if (!user) throw new Error('Bitte erneut anmelden.');
  const head = await cloud.read();
  const store = createSyncStore(projectBackend(database(user)));
  let record = await store.read();
  if (lazy && !record?.operation && head.directory && head.revision !== record?.revision) {
    const opened = await overview(head.directory, cloud.get);
    const view = { revision: head.revision, operation: null, documentId: opened.doc.id };
    // Keep the partial view in memory only. Detect a write from another tab.
    const previous = record?.revision;
    const read = store.read;
    store.read = async () => {
      const current = await read();
      return !current?.operation && current?.revision === previous ? view : current;
    };
    return { store, record: view, opened };
  }
  if (!record?.operation) {
    const result = await exchangeCassette(record, { read: async () => head, get: cloud.get });
    if (result.record) {
      record = result.record;
      await store.save(record);
    }
    if (head.revision !== (record?.revision ?? 0)) throw new Error('Haushalt konnte nicht vollständig geladen werden.');
  }
  return { store, record, opened: record && await checkedCassette(record.bytes) };
}

export async function importHousehold(bytes, current, store, cloud) {
  const opened = await checkedCassette(bytes);
  const working = await store.read();
  const head = await cloud.read();
  if (working?.operation || working?.revision !== current?.revision || head.revision !== (current?.revision ?? 0)) {
    throw new Error('Der Haushalt hat sich geändert. Bitte zuerst abgleichen.');
  }
  if (working && (working.documentId ?? (await checkedCassette(working.bytes)).doc.id) !== opened.doc.id) {
    throw new Error('Die Datei gehört zu einem anderen Haushalt. Der bestehende Haushalt bleibt unverändert.');
  }
  const record = pendingCassette(bytes, head.revision);
  await store.save(record);
  return { record, opened };
}
