// Writes the version to every place that carries it:
//   node tools/set-version.mjs 0.3.0
// js/core/version.js, package.json, index.html (?v=) and every relative import in js/ (?v=).
// The marks on the imports matter: GitHub Pages lets browsers keep a module for ten minutes. Without them a
// browser can combine a new app.js with an old module after a release, and the app does not start.
// A test checks that all places agree.
import { readFile, readdir, writeFile } from 'node:fs/promises';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
  console.error('Aufruf: node tools/set-version.mjs MAJOR.MINOR.PATCH');
  process.exit(2);
}
const root = new URL('../', import.meta.url);
const edit = async (path, change) => {
  const url = new URL(path, root);
  const before = await readFile(url, 'utf8');
  const after = change(before);
  if (after !== before) await writeFile(url, after);
};

await edit('js/core/version.js', (text) => text.replace(/VERSION = '[^']+'/, `VERSION = '${version}'`));
await edit('package.json', (text) => text.replace(/"version": "[^"]+"/, `"version": "${version}"`));
await edit('index.html', (text) => text.replace(/\?v=[^"]+"/g, `?v=${version}"`));
const modules = ['js/app.js', ...(await readdir(new URL('js/core/', root))).filter((name) => name.endsWith('.js')).map((name) => `js/core/${name}`)];
for (const path of modules) {
  await edit(path, (text) => text.replace(/(from '\.{1,2}\/[^'?]+\.js)(\?v=[^']*)?'/g, `$1?v=${version}'`));
}
