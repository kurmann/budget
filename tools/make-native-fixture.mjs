import { buildExample } from '../js/core/example.js';
import { sha256Hex, writeCassette } from '../js/core/cassette.js';
import { cassetteFiles } from '../js/core/file-revision.js';
const example = await buildExample(sha256Hex);
const { directory, blobs } = await cassetteFiles(await writeCassette(example.doc, example.attachments));
process.stdout.write(JSON.stringify({ id: 'working', revision: 0, operation: crypto.randomUUID(),
  directory, contents: Object.fromEntries([...blobs].map(([hash, bytes]) => [hash, Buffer.from(bytes).toString('base64')])) }));
