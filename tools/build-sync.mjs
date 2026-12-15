// Prepare a static, optionally sync-enabled build without changing the offline source page.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
const endpoint = process.env.BUDGET_SUPABASE_URL;
const key = process.env.BUDGET_SUPABASE_PUBLIC_KEY;

if (Boolean(endpoint) !== Boolean(key)) throw new Error('Setze beide Supabase-Variablen.');
let html = await readFile(new URL('index.html', root), 'utf8');
if (endpoint) {
  const url = new URL(endpoint);
  if (!['https:', 'http:'].includes(url.protocol) || (url.protocol !== 'https:' && url.hostname !== 'localhost')
    || url.origin !== endpoint || !/^https?:\/\/[a-z0-9.:-]+$/i.test(endpoint)) {
    throw new Error('Erwartet wird der Supabase-Ursprung ohne abschliessenden Schrägstrich.');
  }
  if (!/^[\w.-]+$/.test(key)) throw new Error('Erwartet wird der öffentliche Supabase-Schlüssel.');
  if (!key.startsWith('sb_publishable_')) {
    const claims = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString());
    if (claims.role !== 'anon') throw new Error('Verwende den Publishable Key oder anon-Key.');
  }
  html = html.replace("base-uri 'none';", `base-uri 'none'; connect-src ${url.origin};`)
    .replace('<meta name="color-scheme"', `<meta name="budget-sync-url" content="${url.origin}">
  <meta name="budget-sync-key" content="${key}">
  <meta name="color-scheme"`);
}

await mkdir(output, { recursive: true });
for (const folder of ['css', 'js']) {
  await cp(new URL(`${folder}/`, root), new URL(`${folder}/`, output), { recursive: true });
}
await writeFile(new URL('index.html', output), html);
