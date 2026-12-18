import test from 'node:test';
import assert from 'node:assert/strict';
import {environment,alice,bob,project,outsider} from '../tools/fixture-environment.js';
import {canonical} from '../js/core/model.js';
import {buildExample} from '../js/core/example.js';
import {sha256Hex,writeCassette} from '../js/core/cassette.js';
import {exchangeCassette,pendingCassette,remoteCassette} from '../js/core/sync.js';
import {api} from '../js/server/api.js';
import {personal} from '../js/server/access.js';
import {proxy} from '../server/proxy.js';
import {downloadReceipt} from '../server/receipts.js';
import {readFile} from 'node:fs/promises';

test('Ausgaben über Proxy und v1 bis in die Kassette, Belege, Saldo, Konflikt und Wiederholung',async t=>{
  const env=await environment();t.after(()=>env.sql.close());
  const example=await buildExample(sha256Hex);
  await exchangeCassette(pendingCassette(await writeCassette(example.doc,example.attachments),0),env.client(alice));
  const origin='https://example.invalid';
  const request=(path,options,actor=alice)=>proxy(new Request(origin+'/api/v1/projects/'+project+'/'+path,options),
    origin,'https://backend.invalid',(url,init)=>api(new Request(url,{...init,duplex:'half'}),{...env,
      authenticate:(req,p)=>personal(req,p,()=>({actor,client:null,passkey:true,audience:'authenticated'}),env.db)}));
  const post=async(input,n,receipt,key=crypto.randomUUID(),status=201)=>{
    const headers={'If-Match':'"'+n+'"','Idempotency-Key':key};
    let body=JSON.stringify({...input,currency:'CHF'});
    if(receipt){
      const form=new FormData();
      form.set('expense',body);
      form.set('receipt',new Blob([receipt.bytes]),receipt.name);
      body=form;
    } else headers['Content-Type']='application/json';
    const res=await request('expenses',{method:'POST',body,headers});
    const data=await res.json();
    assert.equal(res.status,status,JSON.stringify(data));
    return data;
  };
  const snapshot=async()=> (await remoteCassette(env.client(bob))).opened;
  const balance=async()=> (await (await request('pots')).json()).pots[0].balanceMinor;
  const before=await balance();
  assert.equal((await request('expenses',{},outsider)).status,403);
  const expense={pot:example.doc.pots[0].id,amountMinor:2050,what:'Testausgabe'};
  const pdf={name:'Offerte.pdf',bytes:new TextEncoder().encode('%PDF-1.6\n%%EOF')};
  const png={name:'Foto.png',bytes:await readFile(new URL('../icons/favicon.png',import.meta.url))};
  const plan={action:'plan',month:'2027-02',...expense};
  const key=crypto.randomUUID();
  const created=await post(plan,1,pdf,key);
  const target={kind:'planned',id:created.id};
  assert.equal(await balance(),before);
  await post({...target,action:'edit',amountMinor:2200},1,null,undefined,409);
  await post({...target,action:'edit',amountMinor:2200},2);
  await post({...target,action:'pay',date:'2027-02-29'},3,null,undefined,422);
  await post({...target,action:'attach'},3,{...png,bytes:pdf.bytes},undefined,422);
  const pay={...target,action:'pay',date:'2027-02-27',amountMinor:2100};
  const payKey=crypto.randomUUID();
  const paid=await post(pay,3,png,payKey);
  const journal={kind:'booked',id:paid.id};
  assert.equal(await balance(),before-2100);
  const opened=await snapshot();
  assert.equal(opened.doc.plan.some(p=>p.id===created.id),false);
  assert.equal(opened.doc.journal.find(p=>p.id===paid.id).attachments.length,2);
  assert.deepEqual(opened.problems,[]);
  const rows=(await (await request('expenses')).json()).expenses;
  const refs=rows.find(r=>r.id===paid.id).attachments;
  const detach={...journal,action:'detach',receiptHash:refs[0].sha256,confirm:true};
  await post(detach,4);
  assert.equal((await snapshot()).attachments.has(refs[0].sha256),false);
  await post({...journal,action:'attach',replaceHash:refs[1].sha256},5,pdf);
  await post({...journal,action:'edit',pot:example.doc.pots[1].id,note:'Test'},6);
  assert.equal(await balance(),before);
  const deletion={...journal,action:'delete',confirm:true};
  await post({...deletion,confirm:false},7,null,undefined,422);
  const delKey=crypto.randomUUID();
  const deleted=await post(deletion,7,null,delKey);
  assert.deepEqual(await post(deletion,7,null,delKey),deleted);
  assert.deepEqual(await post(plan,1,pdf,key),created);
  assert.deepEqual(await post(pay,3,png,payKey),paid);
  await post({...pay,amountMinor:999},3,png,payKey,409);
  const booked=await post({action:'record',date:'2027-02-05',...expense},8,pdf);
  assert.equal(await balance(),before-2050);
  await post({...deletion,id:booked.id},9);
  assert.equal(await balance(),before);
  const other=await post(plan,10,png);
  await post({...deletion,id:other.id,kind:'planned'},11);
  assert.deepEqual((await snapshot()).doc,canonical(example.doc));
});

test('Keine beliebigen Beleg-URLs oder Redirects',async()=>{
  for(const url of ['https://evil.invalid','https://files.openai.com@evil.invalid','http://files.openai.com','https://127.0.0.1'])
    await assert.rejects(downloadReceipt({file_id:'f',download_url:url},assert.fail),/invalid_file_origin/);
  const result=await downloadReceipt({file_id:'f',download_url:'https://files.oaiusercontent.com/test'},(_,init)=>{
    assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');return new Response('%PDF-1.6\n%%EOF');
  });
  assert.equal(result.name,'Beleg.pdf');
});
