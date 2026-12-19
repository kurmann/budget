// Budget's transport contract. A revision describes the COMPLETE BagIt directory.
import { BASE_DIR, readOverview, readCassette, sha256Hex } from './cassette.js?v=0.10.0';
import { readZip, writeZip } from './zip.js?v=0.10.0';

export const DIRECTORY_FORM = 'budget-files/1';
export const HASH = /^[a-f0-9]{64}$/;
export function safePath(path) {
  return typeof path === 'string' && path === path.normalize('NFC') && path.length <= 512
    && !/[\\\x00-\x1f\x7f]/.test(path) && !path.includes(':')
    && path.split('/').every(part => part && part !== '.' && part !== '..')
    && (path.startsWith('data/') || ['bagit.txt', 'bag-info.txt', 'manifest-sha256.txt', 'tagmanifest-sha256.txt', 'README.md'].includes(path));
}
export function checkDirectory(directory) {
  if (directory?.form !== DIRECTORY_FORM || !Array.isArray(directory.files) || !directory.files.length
    || directory.files.length > 10000) throw new Error('Unbekanntes oder ungültiges Dateiverzeichnis.');
  const names = new Set();
  for (const { path, sha256, size } of directory.files) {
    if (!safePath(path) || names.has(path) || !HASH.test(sha256) || !Number.isSafeInteger(size) || size < 0) {
      throw new Error('Ungültiger Pfad, doppelte Datei, Grösse oder SHA-256.');
    }
    names.add(path);
  }
  for (const path of ['bagit.txt', 'bag-info.txt', 'manifest-sha256.txt', 'tagmanifest-sha256.txt', 'README.md', 'data/budget.json', 'data/budget.schema.json']) {
    if (!names.has(path)) throw new Error(`Pflichtdatei fehlt: ${path}`);
  }
  return directory;
}
export async function cassetteFiles(bytes) {
  const opened = await readCassette(bytes);
  if (opened.problems.length) throw new Error(`Kassette nicht integer: ${opened.problems.join('; ')}`);
  const entries = await readZip(bytes);
  const marker = entries.find(e => /(^|\/)bagit\.txt$/.test(e.name));
  const prefix = marker.name.slice(0, -'bagit.txt'.length);
  const blobs = new Map();
  const files = [];
  for (const entry of entries) {
    const path = entry.name.slice(prefix.length);
    if (!entry.name.startsWith(prefix) || !safePath(path)) throw new Error('Ungültiger Kassettenpfad.');
    const sha256 = await sha256Hex(entry.data);
    files.push({ path, sha256, size: entry.data.length });
    blobs.set(sha256, entry.data);
  }
  files.sort((a, b) => a.path < b.path ? -1 : 1);
  return { directory: checkDirectory({ form: DIRECTORY_FORM, files }), blobs, opened };
}
export async function materialize(directory, getBlob) {
  checkDirectory(directory);
  const entries = [];
  const cache = new Map();
  for (const file of directory.files) {
    let bytes = cache.get(file.sha256);
    if (!bytes) {
      bytes = await getBlob(file.sha256);
      if (!(bytes instanceof Uint8Array) || await sha256Hex(bytes) !== file.sha256) throw new Error('Datei fehlt oder hat eine falsche Prüfsumme.');
      cache.set(file.sha256, bytes);
    }
    if (bytes.length !== file.size) throw new Error('Dateigrösse stimmt nicht.');
    entries.push({ name: `${BASE_DIR}/${file.path}`, data: bytes });
  }
  const bytes = writeZip(entries);
  const { opened } = await cassetteFiles(bytes);
  return { bytes, opened };
}
export async function uploadRevision(record, cloud) {
  const { directory, blobs } = await cassetteFiles(record.bytes);
  const have = new Set(await cloud.have([...blobs.keys()]));
  let uploaded = 0;
  for (const [hash, bytes] of blobs) {
    if (!have.has(hash)) { await cloud.put(hash, bytes); uploaded += bytes.length; }
  }
  const result = await cloud.commit({ directory, expected: record.revision, operation: record.operation });
  return { ...result, uploaded };
}

export async function verifiedBlob(hash, get, size) {
  const bytes = await get(hash);
  if (bytes instanceof Uint8Array && size !== undefined && bytes.length !== size)
    throw new Error('Dateigrösse stimmt nicht.');
  if (!(bytes instanceof Uint8Array) || await sha256Hex(bytes) !== hash) throw new Error('Datei fehlt oder hat eine falsche Prüfsumme.');
  return bytes;
}

export async function overview(directory, get) {
  const files = new Map(), deferred = new Map();
  for (const file of checkDirectory(directory).files) {
    if (file.path.startsWith('data/attachments/')) {
      if (!file.path.startsWith('data/attachments/' + file.sha256 + '.')) throw new Error('Ungültiger Belegpfad.');
      deferred.set(file.path, file);
    } else files.set(file.path, await verifiedBlob(file.sha256, get, file.size));
  }
  return readOverview(files, deferred);
}
