// Minimal ZIP writer and reader, no dependencies.
// Writer: every entry stored (no compression), fixed timestamps, UTF-8 flag, NFC names.
//   The same entries therefore always give the same bytes, in every browser.
// Reader: stored and deflated entries (deflate through the platform's DecompressionStream),
//   so that a cassette repacked with another tool can still be opened. No ZIP64, no encryption.

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const DOS_TIME = 0; // 00:00:00
const DOS_DATE = 0x0021; // 1980-01-01, the earliest date a ZIP can hold
const FLAG_UTF8 = 0x0800;
const LIMIT = 0xffffffff;

/** entries: [{ name, data: Uint8Array }] in the order in which they are to be written. */
export function writeZip(entries) {
  const prepared = entries.map(({ name, data }) => ({
    name: encoder.encode(name.normalize('NFC')),
    data,
    crc: crc32(data),
  }));
  const localSize = prepared.reduce((sum, entry) => sum + 30 + entry.name.length + entry.data.length, 0);
  const centralSize = prepared.reduce((sum, entry) => sum + 46 + entry.name.length, 0);
  if (localSize + centralSize + 22 > LIMIT || prepared.length > 0xffff) {
    throw new Error('Zu gross für eine Kassette als ZIP (über 4 GB oder mehr als 65535 Dateien).');
  }

  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  let offset = 0;
  const offsets = [];
  for (const entry of prepared) {
    offsets.push(offset);
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, FLAG_UTF8, true);
    view.setUint16(offset + 8, 0, true); // stored
    view.setUint16(offset + 10, DOS_TIME, true);
    view.setUint16(offset + 12, DOS_DATE, true);
    view.setUint32(offset + 14, entry.crc, true);
    view.setUint32(offset + 18, entry.data.length, true);
    view.setUint32(offset + 22, entry.data.length, true);
    view.setUint16(offset + 26, entry.name.length, true);
    view.setUint16(offset + 28, 0, true);
    out.set(entry.name, offset + 30);
    out.set(entry.data, offset + 30 + entry.name.length);
    offset += 30 + entry.name.length + entry.data.length;
  }
  const centralStart = offset;
  prepared.forEach((entry, index) => {
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true); // made by: 2.0, MS-DOS attributes
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, FLAG_UTF8, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, DOS_TIME, true);
    view.setUint16(offset + 14, DOS_DATE, true);
    view.setUint32(offset + 16, entry.crc, true);
    view.setUint32(offset + 20, entry.data.length, true);
    view.setUint32(offset + 24, entry.data.length, true);
    view.setUint16(offset + 28, entry.name.length, true);
    // extra, comment, disk, internal attributes, external attributes stay 0
    view.setUint32(offset + 42, offsets[index], true);
    out.set(entry.name, offset + 46);
    offset += 46 + entry.name.length;
  });
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralSize, true);
  view.setUint32(offset + 16, centralStart, true);
  return out;
}

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Returns [{ name, data, crcOk }] for every file (directories are skipped). Throws if it is not a readable ZIP. */
export async function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let pos = bytes.length - 22; pos >= Math.max(0, bytes.length - 22 - 0xffff); pos -= 1) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      end = pos;
      break;
    }
  }
  if (end < 0) throw new Error('Kein ZIP: Das Inhaltsverzeichnis am Dateiende fehlt.');
  const count = view.getUint16(end + 10, true);
  let pos = view.getUint32(end + 16, true);
  if (count === 0xffff || pos === LIMIT) throw new Error('ZIP64 wird nicht unterstützt.');

  const entries = [];
  for (let index = 0; index < count; index += 1) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error('ZIP beschädigt: Das Inhaltsverzeichnis ist nicht lesbar.');
    }
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const crc = view.getUint32(pos + 16, true);
    const packedSize = view.getUint32(pos + 20, true);
    const nameLength = view.getUint16(pos + 28, true);
    const extraLength = view.getUint16(pos + 30, true);
    const commentLength = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLength)).normalize('NFC');
    pos += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith('/')) continue;
    if (flags & 1) throw new Error('Verschlüsselte ZIP-Dateien werden nicht unterstützt.');
    if (packedSize === LIMIT || localOffset === LIMIT) throw new Error('ZIP64 wird nicht unterstützt.');
    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`ZIP beschädigt: «${name}» ist nicht lesbar.`);
    }
    const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    const packed = bytes.subarray(start, start + packedSize);
    let data;
    if (method === 0) data = packed.slice();
    else if (method === 8) {
      try {
        data = await inflateRaw(packed);
      } catch {
        throw new Error(`ZIP beschädigt: «${name}» lässt sich nicht entpacken.`);
      }
    } else throw new Error(`ZIP: Packverfahren ${method} bei «${name}» wird nicht unterstützt.`);
    entries.push({ name, data, crcOk: crc32(data) === crc });
  }
  return entries;
}
