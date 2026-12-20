// The draft ("Entwurf"): an optional safety net. While something is unsaved, the cassette (the very bytes that a
// save would write) is kept in this browser, so that a reload, a crash or a discarded tab does not lose the work.
// It is gone as soon as the cassette is saved. Off unless the user switches it on; nothing ever leaves the device.
//
// The logic does not know where the records go: it gets a backend (IndexedDB in the browser, memory in the tests).

import { readCassette, writeCassette } from './cassette.js?v=0.11.0';
import { VERSION } from './version.js?v=0.11.0';

export const DB_NAME = 'budget-entwurf';
const STORE = 'drafts';

/**
 * The record for a cassette that has unsaved changes. `id` is the id of the cassette: one draft per cassette.
 * @param {{fileName?: string|null, dirtySince?: string}} meta  file name it came from, ISO time of the first unsaved change
 */
export async function makeDraft(doc, attachments, { fileName = null, dirtySince = new Date().toISOString() } = {}) {
  return { id: doc.id, title: doc.title, fileName, dirtySince, app: VERSION, bytes: await writeCassette(doc, attachments) };
}

/** Reads a record back into what the app holds in memory. Throws like readCassette if the bytes do not hold. */
export async function openDraft(record) {
  const { doc, attachments, problems } = await readCassette(record.bytes);
  return { doc, attachments, problems, fileName: record.fileName ?? null, dirtySince: record.dirtySince };
}

const isDraft = (record) =>
  record && typeof record.id === 'string' && typeof record.dirtySince === 'string' && record.bytes instanceof Uint8Array;

/** The drafts, newest first; whatever does not look like a draft is left out. */
export function createDraftStore(backend) {
  return {
    save: (record) => backend.put(record),
    async list() {
      return (await backend.getAll()).filter(isDraft).sort((a, b) => (a.dirtySince < b.dirtySince ? 1 : a.dirtySince > b.dirtySince ? -1 : 0));
    },
    remove: (id) => backend.delete(id),
    clear: () => backend.clear(),
  };
}

/** A backend in memory, for tests. */
export function memoryBackend() {
  const records = new Map();
  return {
    async put(record) { records.set(record.id, structuredClone(record)); },
    async get(id) { return structuredClone(records.get(id)); },
    async getAll() { return [...records.values()].map((record) => structuredClone(record)); },
    async delete(id) { records.delete(id); },
    async clear() { records.clear(); },
  };
}

/** A backend in IndexedDB. Nothing is touched until a method is called. Rejects if the browser does not allow it. */
export function idbBackend(factory = globalThis.indexedDB, database = DB_NAME) {
  const open = () =>
    new Promise((resolve, reject) => {
      if (!factory) return reject(new Error('Dieser Browser bietet keinen Speicher für Entwürfe.'));
      const request = factory.open(database, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Der Speicher für Entwürfe liess sich nicht öffnen.'));
    });
  const run = async (mode, operation) => {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const request = operation(transaction.objectStore(STORE));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error ?? new Error('Der Entwurf liess sich nicht schreiben.'));
      });
    } finally {
      db.close();
    }
  };
  return {
    put: (record) => run('readwrite', (store) => store.put(record)),
    get: (id) => run('readonly', (store) => store.get(id)),
    getAll: () => run('readonly', (store) => store.getAll()),
    delete: (id) => run('readwrite', (store) => store.delete(id)),
    clear: () => run('readwrite', (store) => store.clear()),
  };
}
