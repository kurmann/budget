import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';

test('Pages offline: Startseite direkt ohne umgeleitete index.html zwischenspeichern', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'budget-build-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const path of ['tools/build-sync.mjs','server','js','css','icons','favicon.ico','index.html']) await cp(new URL('../'+path, import.meta.url),join(dir,path),{recursive:true});
  execFileSync(process.execPath,['tools/build-sync.mjs'],{cwd:dir,env:{
    BUDGET_SUPABASE_URL:'https://example.supabase.co',BUDGET_SUPABASE_PUBLIC_KEY:'sb_publishable_demo',
    BUDGET_PROJECT_ID:'11111111-1111-4111-8111-111111111111',
  }});
  const scope='https://example.pages.dev/';
  const events={};
  const cache=new Set();
  runInNewContext(await readFile(join(dir,'dist/sw.js'),'utf8'),{
    URL, location:new URL(scope), self:{registration:{scope}, location:new URL(scope),addEventListener:(name,fn)=>{events[name]=fn;}},
    caches:{open:async()=>({addAll:urls=>urls.forEach(url=>cache.add(url)),match:url=>cache.has(url)?url:null})},
  });
  const meta=JSON.parse(await readFile(join(dir,'dist/.well-known/oauth-authorization-server'),'utf8'));
  assert.equal(meta.issuer,'https://finanzen.kurmann.swiss');
  assert.equal(meta.token_endpoint,'https://finanzen.kurmann.swiss/mcp/token');
  const routes=JSON.parse(await readFile(join(dir,'dist/_routes.json'),'utf8'));
  assert.ok(routes.include.includes('/mcp') && routes.include.includes('/api/*'));
  const worker=await readFile(join(dir,'dist/_worker.js'),'utf8');
  assert.ok(worker.includes(meta.issuer) && worker.includes('https://example.supabase.co'));
  for (const path of ['connect','mcp','api/v1/projects/x/pots','.well-known/oauth-protected-resource/mcp'])
    for (const mode of ['navigate','cors'])
      events.fetch({request:{method:'GET',mode,url:scope+path},respondWith:()=>assert.fail()});
  let task;
  events.install({waitUntil:p=>{task=p;}});
  await task;
  assert.ok(cache.has(scope)); assert.ok(cache.has(scope+'icons/favicon.png'));
  assert.ok(!cache.has(scope+'index.html'));
  events.fetch({request:{method:'GET',mode:'navigate',url:scope},respondWith:p=>{task=p;}});
  assert.equal(await task,scope);
  events.fetch({request:{method:'GET',url:'https://example.supabase.co/auth/v1/user'},respondWith:()=>assert.fail()});
});

test('Komponenten halten veröffentlichte Versionsverträge ein', async () => {
  const load = path => readFile(new URL('../'+path,import.meta.url),'utf8');
  const versions = JSON.parse(await load('server/components.json'));
  assert.ok((await load('server/mcp.js')).includes("version:'"+versions.mcp+"'"));
  assert.ok((await load('js/core/file-revision.js')).includes("'"+versions.sync+"'"));
  assert.equal(versions.api.split('.')[0], '1');
  assert.match(versions.web,/^\d+\.\d+\.\d+$/);
});
