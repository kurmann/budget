import { mcp } from '../server/mcp.js';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { environment, project, alice, bob, outsider } from '../tools/fixture-environment.js';
import { api } from '../js/server/api.js';
import { personal, verifyUser } from '../js/server/access.js';
import { buildExample } from '../js/core/example.js';
import { writeCassette, sha256Hex } from '../js/core/cassette.js';
import { exchangeCassette, pendingCassette, remoteCassette } from '../js/core/sync.js';

const origin = 'https://example.invalid';
const plan = { pot: 'pot-anschaffungen', what: 'Ofenrohr – Test', month: '2027-01', currency: 'CHF', amountMinor: 1850 };
const pdf = new TextEncoder().encode('%PDF-1.7\nTest\n%%EOF');
const json = obj => JSON.stringify(obj);

test('Supabase bestimmt den Akteur. Fremde und delegierte Tokens erhalten keinen persönlichen Zugang', async () => {
  const verify = async (extra, ok=true) => {
    const claims = { sub: alice, iss: origin+'/auth/v1', aud: 'authenticated', role: 'authenticated',
      exp: Date.now()/1000+1000, amr:[{method:'passkey'}], ...extra };
    const bearer = 'Bearer test.'+Buffer.from(json(claims)).toString('base64url')+'.test';
    return verifyUser(new Request(origin, {headers:{Authorization:bearer}}),origin,'test', async (_,opts)=>{
      assert.equal(opts.headers.Authorization, bearer);
      return Response.json({id:alice},{status:ok?200:401});
    });
  };
  assert.equal(await verify({},false),null);
  for (const claim of [{sub:bob},{iss:'other'},{exp:1},{client_id:''}]) assert.equal(await verify(claim),null);
  const member = await personal(null,project,()=>verify({}),{call:async args=>{
    assert.deepEqual(args,{actor:alice,project,action:'authorize',value:{}});
  }});
  assert.equal(member.actor,alice);
  const alternate = ['password','otp','magiclink','recovery'].map(method=>({
    amr:[{method}], user_metadata:{amr:[{method:'passkey'}]}
  }));
  for (const claim of [...alternate,{client_id:'other'},{amr:[]},{amr:undefined},{aud:'mcp'}]) {
    await assert.rejects(personal(null,project,()=>verify(claim),{call:assert.fail}),/forbidden/);
  }
});

test('HTTP → Fachlogik → PostgreSQL → vollständige Mac-Kassette', async t => {
  const env = await environment(); t.after(()=>env.sql.close());
  const who = actor => async () => actor && ({actor,client:null,audience:'authenticated',passkey:true});
  const request = (path,opts={},actor=alice,p=project) => api(new Request(origin+'/budget-api/v1/projects/'+p+'/'+path,opts),
    {...env, authenticate:(req,id)=>personal(req,id,who(actor),env.db)});
  const post = (input,key,revision=1,actor=alice) => request('plans',{method:'POST',
    headers:{'Idempotency-Key':key,'If-Match':'"'+revision+'"',...(input instanceof FormData?{}:{'Content-Type':'application/json'})},
    body:input instanceof FormData?input:json(input)},actor);
  const form = (bytes=pdf) => {
    const data = new FormData();
    data.append('plan',json(plan));data.append('receipt',new Blob([bytes],{type:'application/pdf'}),'Offerte.pdf');
    return data;
  };
  assert.equal((await request('pots',{},null)).status,401);
  assert.equal((await request('pots',{},outsider)).status,403);
  assert.equal((await request('pots',{},alice,bob)).status,403);
  assert.equal((await request('pots')).status,409);
  const example = await buildExample(sha256Hex);
  await exchangeCassette(pendingCassette(await writeCassette(example.doc,example.attachments),0),env.client(alice));
  const pots = await request('pots');
  assert.equal(pots.headers.get('etag'),'"1"');
  const before = await pots.json();
  assert.equal(before.pots[0].name,'Anschaffungen');
  assert.equal((await request('plans',{method:'POST'})).status,428);
  const key = crypto.randomUUID();
  for(const input of [{...plan,what:''},{...plan,month:'2027-13'},{...plan,pot:'other'},
    {...plan,amountMinor:1.5},{...plan,actor:bob},{...plan,currency:'EUR'},form('html')]) {
    assert.equal((await post(input,key)).status,422);
  }
  // Commit succeeded, but the HTTP connection to the database broke before its reply.
  const original = env.db.call;
  let lost = false;
  env.db.call = async args => {
    const result = await original(args);
    if (args.action === 'commit' && !lost) { lost = true; throw new Error('connection lost'); }
    return result;
  };
  const receipt = await post(form(),key);
  assert.equal(lost,true);
  assert.equal(receipt.status,201);
  const saved = await receipt.json();
  assert.equal(saved.revision,2);
  const count = env.puts.length;
  assert.deepEqual(await (await post(form(),key)).json(),saved);
  assert.equal(env.puts.length,count);
  assert.equal((await post(plan,key)).status,409);
  assert.equal((await post(plan,crypto.randomUUID())).status,409);
  const second = await post({...plan,what:'Gartenstuhl – Test'},crypto.randomUUID(),2,bob);
  assert.equal(second.status,201);
  assert.deepEqual(await (await post(form(),key)).json(),saved);
  const after = await (await request('pots')).json();
  assert.equal(after.revision,3);
  assert.deepEqual(after.pots,before.pots);
  const listed = await (await request('plans')).json();
  assert.equal(listed.plans.filter(p=>p.id===saved.id).length,1);
  const {opened} = await remoteCassette(env.client(bob));
  assert.deepEqual(opened.problems,[]);
  assert.deepEqual(opened.attachments.get(await sha256Hex(pdf)),pdf);
  assert.equal(opened.doc.plan.find(p=>p.id===saved.id).open,true);
  assert.deepEqual(opened.doc.journal,example.doc.journal);
  assert.equal(opened.doc.plan.length,example.doc.plan.length+2);
});


test('MCP über HTTP: Freigaben pro Person, Projekt, Client und Aktion, Entzug ohne Abmeldung', async t=>{
  const env=await environment(); t.after(()=>env.sql.close());
  const {sql}=env;
  await sql.exec(await readFile(new URL('../supabase/finance-grants.sql',import.meta.url),'utf8'));
  for (const role of ['anon','authenticated']) {
    await sql.exec('set role '+role);
    await assert.rejects(sql.query('select public.budget_grants($1,$2,$3)',[alice,project,'test']),/permission denied/);
    await sql.exec('reset role');
  }
  const example=await buildExample(sha256Hex);
  await exchangeCassette(pendingCassette(await writeCassette(example.doc,example.attachments),0),env.client(alice));
  const resource=origin+'/mcp';
  const grants=async (...params)=>(await sql.query('select public.budget_grants($1,$2,$3) as allowed',params)).rows[0].allowed;
  const invoke=(name,args={},claims={},p=project)=>mcp(new Request(resource,{method:'POST',
    headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
    body:json({jsonrpc:'2.0',id:1,method:name?'tools/call':'tools/list',params:name?{name,arguments:args}:{}})}),
    {...env,project:p,resource,grants,identity:async()=>({actor:alice,client:'test',audience:resource,...claims})});
  const call=async (...args)=>(await (await invoke(...args)).json()).result;
  const allow=(actor,action,days=1)=>sql.query("insert into budget_files.client_grants values ($1,$2,'test',$3,now()+$4*interval '1 day')",[project,actor,action,days]);
  await allow(alice,'pots.read');
  await allow(alice,'plans.read',-1);
  await allow(bob,'plans.read');
  for(const claims of [{client:null},{audience:'authenticated'}]) assert.equal((await invoke(null,{},claims)).status,401);
  for(const claims of [{actor:outsider},{client:'other'}]) assert.equal((await invoke(null,{},claims)).status,403);
  assert.equal((await invoke(null,{},{},bob)).status,403);
  const catalog=(await call()).tools;
  const descriptor=catalog.find(t=>t.name==='list_series');
  assert.deepEqual(descriptor.securitySchemes,descriptor._meta.securitySchemes);
  assert.deepEqual(descriptor.securitySchemes,[{type:'oauth2',scopes:['pots.read','plans.read','series.read']}]);
  assert.equal((await call('unknown'))._meta,undefined);
  const args={...plan,requestId:crypto.randomUUID(),expectedRevision:1};
  assert.equal((await call('plan_purchase',args)).isError,true);
  assert.equal((await call('list_pots')).structuredContent.revision,1);
  await allow(alice,'plans.create');
  assert.equal((await call('plan_purchase',{...args,actor:bob})).isError,true);
  const saved=await call('plan_purchase',args);
  assert.equal(saved.structuredContent.revision,2);
  assert.deepEqual(await call('plan_purchase',args),saved);
  await sql.query('delete from budget_files.client_grants where user_id=$1',[alice]);
  assert.equal((await invoke('list_pots')).status,403);
  assert.equal((await env.client(alice).read()).revision,2);
  assert.equal((await call('list_plans',{},{actor:bob})).structuredContent.plans.find(p=>p.id===saved.structuredContent.id).what,plan.what);
  await sql.query('delete from budget_files.members where user_id=$1',[bob]);
  assert.deepEqual(await grants(bob,project,'test'),[]);
});
