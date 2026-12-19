import { HASH, checkDirectory, overview, verifiedBlob } from '../core/file-revision.js';
import { sha256Hex } from '../core/cassette.js';

// Authenticated transport shared by the deployed Edge Function and integration tests.
export async function fileService({ actor, project, action, value = {}, body }, db, storage) {
  const call = (action, value = {}) => db.call({ actor, project, action, value });
  await call('authorize'); // Also before existence checks; hashes do not confer access.
  if (['head', 'history', 'revision', 'have'].includes(action)) return call(action, value);
  if (action === 'get') {
    if (!HASH.test(value.hash)) throw new Error('Ungültige Prüfsumme.');
    if (!(await call('have', { hashes: [value.hash] })).includes(value.hash)) throw new Error('Datei nicht registriert.');
    return storage.get(project, value.hash);
  }
  if (action === 'put') {
    if (!HASH.test(value.hash) || !(body instanceof Uint8Array) || body.length > 50 * 1024 * 1024
      || await sha256Hex(body) !== value.hash) throw new Error('Datei oder Prüfsumme ungültig (maximal 50 MiB je Datei).');
    if (!(await call('have', { hashes: [value.hash] })).includes(value.hash)) {
      await storage.put(project, value.hash, body); // immutable; retries may see a pre-existing object
      const stored = await storage.get(project, value.hash);
      if (stored.length !== body.length || await sha256Hex(stored) !== value.hash) throw new Error('Upload-Rückleseprüfung fehlgeschlagen.');
      await call('register', { hash: value.hash, size: body.length });
    }
    return { status: 'stored' };
  }
  if (action === 'commit') {
    checkDirectory(value.directory);
    if (!Number.isSafeInteger(value.expected) || value.expected < 0
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.operation)) throw new Error('Ungültige Revision oder Vorgangskennung.');
    const hashes = [...new Set(value.directory.files.map(f => f.sha256))];
    if ((await call('have', { hashes })).length !== hashes.length) throw new Error('Upload noch unvollständig.');
    // Validate manifest and model, then verify one original at a time.
    // A commit does not need to rebuild a ZIP or hold every receipt in memory.
    const get = hash => storage.get(project,hash);
    const opened = await overview(value.directory,get);
    for (const file of value.directory.files) {
      if (file.path.startsWith('data/attachments/')) await verifiedBlob(file.sha256,get,file.size);
    }
    return call('commit', { ...value, document_id: opened.doc.id });
  }
  throw new Error('Unbekannte Aktion.');
}
