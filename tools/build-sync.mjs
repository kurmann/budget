// Prepare a static, optionally sync-enabled build without changing the offline source page.
import { cp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';

import { VERSION } from '../js/core/version.js';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
const endpoint = process.env.BUDGET_SUPABASE_URL;
const key = process.env.BUDGET_SUPABASE_PUBLIC_KEY;
const project = process.env.BUDGET_PROJECT_ID;

if (Boolean(endpoint) !== Boolean(key)) throw new Error('Setze beide Supabase-Variablen.');
let html = await readFile(new URL('index.html', root), 'utf8');
if (endpoint) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(project ?? '')) throw new Error('BUDGET_PROJECT_ID muss die UUID des freigegebenen Projekts sein.');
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
  // Keep the original controls out of the first paint, also when JavaScript fails.
  html = html.replace('<header class="bar no-print">', '<header hidden class="bar no-print">')
    .replace('<footer class="foot no-print">', '<footer hidden class="foot no-print">')
    .replace('Budget und Töpfe im Browser. Die Daten bleiben als Datei auf dem eigenen Rechner.',
      'Gemeinsamen Haushalt und Töpfe nach der Anmeldung bearbeiten.')
    .replace('Sie lädt nichts nach und schickt nichts weg.', 'Bitte aktiviere JavaScript für die Anmeldung.')
    .replace('<title>Budget</title>', '<title>Finanzwerkstatt</title>');
  html = html.replace("base-uri 'none';", `base-uri 'none'; connect-src ${url.origin};`)
    .replace('<meta name="color-scheme"', `<meta name="budget-sync-url" content="${url.origin}">
  <meta name="budget-sync-key" content="${key}">
  <meta name="budget-sync-project" content="${project}">
  <meta name="color-scheme"`);
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const folder of ['css', 'js', 'icons']) {
  await cp(new URL(`${folder}/`, root), new URL(`${folder}/`, output), { recursive: true });
}
html = html.replace("base-uri 'none';", "base-uri 'none'; worker-src 'self';")
  .replace('<meta name="color-scheme"', '<meta name="budget-offline-shell" content="on"><meta name="color-scheme"');
await writeFile(new URL('index.html', output), html);

if (endpoint) {
  for(const name of ['aktuell.html','aktuell.js']) await cp(new URL('server/'+name,root),new URL(name,output));
  const {authorizationServer}=await import('../server/metadata.js');
  const {ORIGIN}=await import('../js/core/passkeys.js');
  const metadata=authorizationServer(ORIGIN+'/mcp');
  await cp(new URL("server/components.json",root),new URL("components.json",output));
  const worker=await readFile(new URL('server/proxy.js',root),'utf8');
  await writeFile(new URL('_worker.js',output),worker.replace('export async function proxy','async function proxy').replace('__APP_ORIGIN__',ORIGIN).replace('__BACKEND_ORIGIN__',endpoint));
  const include=['/api','/mcp','/.well-known/oauth-protected-resource'].flatMap(path=>[path,path+'/*']);
  await writeFile(new URL('_routes.json',output),JSON.stringify({version:1,include,exclude:[]}));
  await mkdir(new URL('.well-known/',output));
  await writeFile(new URL('.well-known/oauth-authorization-server',output),JSON.stringify(metadata));
  const page=await readFile(new URL('server/connect.html',root),'utf8');
  await writeFile(new URL('connect.html',output),page.replaceAll('ENDPOINT',endpoint).replace('PUBLIC_KEY',key));
  for (const file of ['connect.js','connect.css']) await cp(new URL('server/'+file,root),new URL(file,output));
}
await writeFile(new URL('_headers', output), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Cache-Control: no-cache
/.well-known/oauth-authorization-server
  Content-Type: application/json
  Access-Control-Allow-Origin: *
/connect
  Cache-Control: no-store
`);

await cp(new URL('favicon.ico',root),new URL('favicon.ico',output));
const assets = ['index.html','favicon.ico'];
async function walk(folder) {
  for (const entry of await readdir(new URL(folder, output), { withFileTypes: true })) {
    const path = `${folder}${entry.name}`;
    if (entry.isDirectory()) await walk(path + '/');
    else assets.push(path);
  }
}
await walk('js/'); await walk('css/'); await walk('icons/');
const digest = createHash('sha256');
for (const path of assets.sort()) digest.update(await readFile(new URL(path, output)));
const cache = `budget-shell-root-${digest.digest('hex').slice(0, 20)}`;
await writeFile(new URL('sw.js', output), `const CACHE = ${JSON.stringify(cache)};
const ASSETS = ${JSON.stringify(assets)};
const VERSION = ${JSON.stringify(VERSION)};
// Pages redirects /index.html to /. A redirected response cannot satisfy a navigation.
const urls = ASSETS.map(path => new URL(path === 'index.html' ? './' : path, self.registration.scope).href);
self.addEventListener('install', event => event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async()=>{
  await self.clients.claim();
  const keys=await caches.keys();
  await Promise.all(keys.filter(k=>k.startsWith('budget-shell-root-') && k!==CACHE).map(k=>caches.delete(k)));
})()));
self.addEventListener('message', event=>{
  if(event.data==='shell-version') event.source?.postMessage({shellVersion:VERSION});
});
self.addEventListener('fetch', event => {
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==location.origin) return;
  const scope=self.registration.scope;
  const path=url.origin+url.pathname;
  const navigation=request.mode==='navigate';
  if(navigation && path!==scope && path!==new URL('index.html',scope).href) return;
  const target=navigation?scope:path;
  if(!urls.includes(target)) return;
  // Never answer another release's module request with this build's bytes.
  if(url.searchParams.has('v') && url.searchParams.get('v')!==VERSION) return;
  event.respondWith((async()=>{
    const cached=async()=> (await caches.open(CACHE)).match(target);
    if(!navigation) return (await cached()) || fetch(request);
    try { return await fetch(request,{cache:'no-store'}); }
    catch(error) {
      const fallback=await cached();
      if(fallback) return fallback;
      throw error;
    }
  })());
});
`);
