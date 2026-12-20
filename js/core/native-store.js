import { cassetteFiles, materialize } from './file-revision.js?v=0.11.0';
const encode = bytes => bytes.toBase64 ? bytes.toBase64() : btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
const decode = text => Uint8Array.from(atob(text), b => b.charCodeAt(0));

// Only the signed Mac app installs this bridge. Browser builds keep IndexedDB.
export function nativeBackend(bridge) {
  let generation = null;
  async function unpack(record) {
    if (!record) return null;
    const { directory, contents, ...meta } = record;
    const { bytes } = await materialize(directory, async hash => decode(contents[hash]));
    return { ...meta, bytes };
  }
  return {
    async get(id) {
      const result = await bridge.request('get', { id });
      if (id === 'working' && result?.bagPath) bridge.workingPath = result.bagPath;
      if (id === 'working') generation = result?.generation ?? null;
      return unpack(result);
    },
    async getAll() { return Promise.all((await bridge.request('all', {})).map(unpack)); },
    async put(record) {
      const { directory, blobs } = await cassetteFiles(record.bytes);
      const { bytes, ...meta } = record;
      const result = await bridge.request('put', { ...meta, directory,
        contents: Object.fromEntries([...blobs].map(([hash, content]) => [hash, encode(content)])),
        previous: record.id === 'working' ? generation : null });
      if (record.id === 'working') generation = result.generation;
      if (record.id === 'working') bridge.workingPath = result.bagPath;
    },
  };
}
export async function nativeExport(bridge, bytes, name) {
  return bridge.request('export', { contents: encode(bytes), name });
}

export function openNativeAttachment(bridge, bytes, { name, ext }) {
  return bridge.request('openAttachment', { contents: encode(bytes), name: name || 'Beleg', ext });
}
