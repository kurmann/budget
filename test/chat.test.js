import {proxy} from '../server/proxy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {environment,project,alice,bob,outsider} from '../tools/fixture-environment.js';
import {buildExample} from '../js/core/example.js';
import {sha256Hex,writeCassette} from '../js/core/cassette.js';
import {exchangeCassette,pendingCassette,remoteCassette} from '../js/core/sync.js';
import {chat} from '../server/chat.js';
import {ORIGIN} from '../js/core/passkeys.js';

test('Passkey → PKCE → MCP SDK → zweite Person, Widerruf und Ablauf',async t=>{
  const env=await environment();t.after(()=>env.sql.close());
  const {sql}=env;
  await sql.exec(await readFile(new URL('../supabase/chat.sql',import.meta.url),'utf8'));
  const example=await buildExample(sha256Hex);
  await exchangeCassette(pendingCassette(await writeCassette(example.doc,example.attachments),0),env.client(alice));
  const resource='https://example.invalid/functions/v1/budget-mcp';
  const session=async(op,args)=>(await sql.query('select public.budget_chat($1,$2) as data',[op,JSON.stringify(args)])).rows[0].data;
  await sql.exec('set role authenticated');
  await assert.rejects(session('resolve',{}),/permission denied/);
  await sql.exec('reset role');
  const deps={...env,session,resource,project,identity:async req=>({
    actor:req.headers.get('actor')||alice,client:null,passkey:!req.headers.has('otp'),audience:'authenticated'})};
  const send=(path,body={},headers={})=>chat(new Request(resource+path,{method:'POST',headers:{
    origin:ORIGIN,'Content-Type':body instanceof URLSearchParams?'application/x-www-form-urlencoded':'application/json',...headers},
    body:body instanceof URLSearchParams?body:JSON.stringify(body)}),deps);
  const redirect='http://127.0.0.1:4141/callback';
  const {client_id:client}=await (await send('/register',{redirect_uris:[redirect]})).json();
  assert.equal(client,'finanzwerkstatt-desktop');
  assert.equal((await send('/register',{redirect_uris:['https://other.invalid']})).status,400);
  const verifier=randomBytes(32).toString('base64url');
  const challenge=createHash('sha256').update(verifier).digest('base64url');
  const params={client,redirect,challenge,resource,write:true};
  assert.equal((await send('/approve',params,{actor:outsider})).status,403);
  assert.equal((await send('/approve',params,{otp:'1'})).status,403);
  const approve=async(write=true)=>(await (await send('/approve',{...params,write})).json()).code;
  const exchange=(code,extra={})=>send('/token',new URLSearchParams({code,client_id:client,redirect_uri:redirect,
    grant_type:'authorization_code',code_verifier:verifier,resource,...extra}));
  const old=await approve();
  await sql.exec("update budget_files.chat_sessions set code_until=now()-interval '1 second'");
  assert.equal((await exchange(old)).status,400);
  const getToken=async write=>{
    const code=await approve(write);
    assert.equal((await exchange(code,{code_verifier:'a'.repeat(43)})).status,400);
    assert.equal((await exchange(code,{resource:'https://other.invalid'})).status,400);
    const token=(await (await exchange(code)).json()).access_token;
    assert.ok(token);
    assert.equal((await exchange(code)).status,400);
    return 'Bearer '+token;
  };
  const connect=async authorization=>{
    const sdk=new Client({name:'test',version:'1'});
    const transport=new StreamableHTTPClientTransport(new URL(ORIGIN+'/mcp'),{requestInit:{headers:{authorization}},
      fetch:async(url,opts)=>proxy(new Request(url,opts),ORIGIN,new URL(resource).origin,
        (target,init)=>chat(new Request(target,{...init,duplex:'half'}),deps))});
    await sdk.connect(transport);t.after(()=>sdk.close());
    return sdk;
  };
  const reader=await getToken(false);
  const first=await connect(reader);
  assert.deepEqual((await first.listTools()).tools.map(t=>t.name),['list_pots','list_plans']);
  const writer=await getToken(true);
  assert.equal((await send('',{},{authorization:reader})).status,401);
  const sdk=await connect(writer);
  const args={pot:'pot-anschaffungen',what:'Beispiel',amountMinor:1200,month:'2027-01',currency:'CHF',expectedRevision:1,requestId:crypto.randomUUID()};
  const result=await sdk.callTool({name:'plan_purchase',arguments:args});
  assert.equal(result.structuredContent.revision,2);
  assert.deepEqual((await sdk.callTool({name:'plan_purchase',arguments:args})).structuredContent,result.structuredContent);
  const {opened}=await remoteCassette(env.client(bob));
  assert.equal(opened.doc.plan.filter(x=>x.id===result.structuredContent.id).length,1);
  assert.deepEqual(opened.doc.journal,example.doc.journal);
  assert.equal((await send('/revoke')).status,200);
  assert.equal((await send('',{},{authorization:writer})).status,401);
  const expired=await getToken(true);
  await sql.exec("update budget_files.chat_sessions set valid_until=now()-interval '1 second'");
  assert.equal((await send('',{},{authorization:expired})).status,401);
});
