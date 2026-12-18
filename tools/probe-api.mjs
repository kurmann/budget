// Local, ephemeral PostgreSQL and fake identity. No external services.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { environment, project, alice, bob } from './fixture-environment.js';
import { api } from '../js/server/api.js';
import { personal } from '../js/server/access.js';
import { buildExample } from '../js/core/example.js';
import { writeCassette, sha256Hex } from '../js/core/cassette.js';
import { exchangeCassette, pendingCassette, remoteCassette } from '../js/core/sync.js';

const pdf=new Uint8Array(await readFile(process.argv[2]));
const env=await environment();
const token='Bearer '+crypto.randomUUID();
const identity=async req=>req.headers.get('authorization')===token
  ? {actor:alice,client:null,audience:'authenticated',passkey:true}:null;
const server=createServer(async (req,res)=>{
  const request=new Request('http://localhost'+req.url,{method:req.method,headers:req.headers,
    body:req.method==='POST'?req:undefined,duplex:'half'});
  const out=await api(request,{...env,authenticate:(r,p)=>personal(r,p,identity,env.db)});
  res.writeHead(out.status,Object.fromEntries(out.headers));
  res.end(Buffer.from(await out.arrayBuffer()));
});
try {
  const example=await buildExample(sha256Hex);
  await exchangeCassette(pendingCassette(await writeCassette(example.doc,example.attachments),0),env.client(alice));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/budget-api/v1/projects/'+project;
  assert.equal((await fetch(base+'/pots')).status,401);
  const head=await fetch(base+'/pots',{headers:{Authorization:token}});
  assert.equal(head.status,200);
  const {pots}=await head.json();
  const body=new FormData();
  body.append('plan',JSON.stringify({pot:pots[0].id,what:'Testkauf',month:'2027-01',amountMinor:1850,currency:'CHF'}));
  body.append('receipt',new Blob([pdf],{type:'application/pdf'}),'Offerte.pdf');
  const headers={Authorization:token,'If-Match':head.headers.get('etag'),'Idempotency-Key':crypto.randomUUID()};
  const send=async()=>{
    const res=await fetch(base+'/plans',{method:'POST',headers,body});
    assert.equal(res.status,201);
    return res.json();
  };
  const first=await send();
  assert.deepEqual(await send(),first);
  const {opened}=await remoteCassette(env.client(bob));
  assert.deepEqual(opened.problems,[]);
  assert.equal(opened.doc.plan.filter(p=>p.id===first.id).length,1);
  assert.deepEqual(opened.doc.journal,example.doc.journal);
  assert.deepEqual(opened.attachments.get(await sha256Hex(pdf)),pdf);
  console.log('HTTP lokal: 401, 200, 201, Wiederholung, zweite Person, BagIt und PDF geprüft.',pdf.length,'Bytes');
} finally {
  server.close();
  await env.sql.close();
}
