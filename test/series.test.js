import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDoc} from '../js/core/model.js';
import {writeCassette,readCassette} from '../js/core/cassette.js';
import {bookDue,changeSeries,forecastDocument,occurrences,seriesToday,tick} from '../js/core/series.js';
import {potBalance,forecastRows} from '../js/core/pots.js';
import {exchangeCassette,pendingCassette,remoteCassette} from '../js/core/sync.js';
import {environment,alice,project} from '../tools/fixture-environment.js';
import {api} from '../js/server/api.js';
import {personal} from '../js/server/access.js';
import {proxy} from '../server/proxy.js';

const start='2027-01-04';
const create={action:'createSeries',pot:'home',direction:'in',amountMinor:39000,what:'Haushalt',unit:'week',every:1,start,mode:'review'};
const setup=()=>{
  const doc=emptyDoc();
  doc.pots.push({id:'home',name:'Haushalt',monthlyDeposit:0,goal:null,note:''});
  return doc;
};
const createIn=(doc,params={})=>changeSeries(doc,{...create,...params},'weekly',start);
const edit=(doc,action,on,extra={})=>changeSeries(doc,{pot:'home',id:'weekly',action,on,...extra},'other','2027-02-01');

test('390 CHF montags, vier und fünf Termine, Einzelbestätigung, Änderung ab Februar',async()=>{
  const doc=setup();
  createIn(doc);
  const projected=forecastDocument(doc,'2027-03-31');
  assert.deepEqual(['01','02','03'].map(m=>projected.plan.filter(p=>p.month==='2027-'+m).reduce((n,p)=>n+p.in,0)),[156000,156000,195000]);
  assert.equal(bookDue(doc,'2027-02-01'),0);
  edit(doc,'bookSeries',start);
  assert.throws(()=>edit(doc,'bookSeries',start));
  edit(doc,'updateSeries','2027-02-01',{scope:'following',amountMinor:41000,mode:'auto'});
  assert.equal(bookDue(doc,'2027-02-01'),1);
  assert.equal(bookDue(doc,'2027-02-01'),0);
  assert.equal(potBalance(doc,'home'),80000);
  const saved=await readCassette(await writeCassette(doc));
  assert.deepEqual(saved.problems,[]);
  assert.equal(bookDue(saved.doc,'2027-02-01'),0);
  assert.equal(forecastRows(forecastDocument(saved.doc,'2027-02-01'),'home').end,197000);
  changeSeries(doc,{action:'endSeries',pot:'home',id:'weekly',until:'2027-01-31'},'',start);
  assert.equal(bookDue(doc,'2027-06-01'),0);
  assert.deepEqual(doc.journal.map(r=>r.in),[39000,41000]);
});

test('Einzeltermin verschieben, auslassen, archivieren und rückwirkend buchen',()=>{
  const doc=setup();
  createIn(doc,{direction:'out',mode:'auto'});
  edit(doc,'updateSeries',start,{date:'2027-02-02',amountMinor:500});
  edit(doc,'skipSeries','2027-01-11');
  doc.pots[0].archived=true;
  assert.equal(bookDue(doc,'2027-02-02'),0);
  doc.pots[0].archived=false;
  assert.equal(bookDue(doc,'2027-02-02'),4);
  assert.equal(potBalance(doc,'home'),-117500);
  edit(doc,'updateSeries','2027-02-08',{scope:'all',amountMinor:600,mode:'review'});
  assert.equal(bookDue(doc,'2027-03-01'),0);
  assert.equal(potBalance(doc,'home'),-117500);
  doc.journal.pop();
  assert.equal(occurrences(doc.pots[0].series[0],'2027-02-02').length,0);
});

test('Monatsende, Schaltjahr, Schweizer Tageswechsel und benutzerdefinierte Abstände',()=>{
  const first={unit:'month',start:'2028-01-31',every:1};
  assert.equal(tick(first,1),'2028-02-29');
  assert.equal(tick(first,2),'2028-03-31');
  assert.equal(tick({...first,unit:'day',every:10},2),'2028-02-20');
  assert.equal(tick({...first,unit:'week',every:2},1),'2028-02-14');
  assert.equal(tick({...first,unit:'once'},1),null);
  assert.equal(seriesToday(new Date('2027-03-28T22:01Z')),'2027-03-29');
  for(const p of [{start:'2027-02-29'},{every:0},{amountMinor:-100},{mode:'now'},{until:'2027-01-01'}])
    assert.throws(()=>createIn(setup(),p));
});

test('Monatsvorschlag aus Altbestand nur einmal übernehmen, belegte Monate auslassen',()=>{
  const doc=setup();doc.pots[0].monthlyDeposit=39000;
  doc.plan.push({pot:'home',month:'2027-02',deposit:true});
  doc.journal.push({pot:'home',date:start,area:'Einzahlung'});
  const legacy={legacy:true,unit:'month'};
  assert.equal(createIn(doc,legacy).omitted,2);
  assert.throws(()=>createIn(doc,legacy));
  assert.deepEqual(occurrences(doc.pots[0].series[0],'2027-03-31').map(o=>o.date),['2027-03-04']);
});

test('Serien über Proxy, API, PostgreSQL und zwei Arbeitskopien mit derselben Fälligkeit',async t=>{
  const env=await environment();t.after(()=>env.sql.close());
  const client=env.client(alice);
  await exchangeCassette(pendingCassette(await writeCassette(setup()),0),client);
  const request=(data,key=crypto.randomUUID())=>proxy(new Request('https://finanzen.kurmann.swiss/api/v1/projects/'+project+'/series',
    {method:data?'POST':'GET',headers:{'Content-Type':'application/json','Idempotency-Key':key,'If-Match':'"1"',Authorization:'Bearer test'},body:data?JSON.stringify(data):undefined}),
    'https://finanzen.kurmann.swiss','https://example.supabase.co',(url,opts)=>api(new Request(url,{...opts,duplex:'half'}),
      {...env,authenticate:(req,id)=>personal(req,id,async()=>({actor:alice,client:null,audience:'authenticated',passkey:true}),env.db)}));
  const key=crypto.randomUUID(),data={...create,start:seriesToday(),currency:'CHF',mode:'auto',confirm:true};
  assert.equal((await request({...data,confirm:false})).status,422);
  const res=await request(data,key);
  assert.equal(res.status,201);
  assert.equal((await (await request(data,key)).json()).revision,2);
  assert.equal((await request(data)).status,409);
  assert.equal((await (await request()).json()).series[0].pending[0].amountMinor,39000);
  const copies=await Promise.all([remoteCassette(client),remoteCassette(client)]);
  for(const copy of copies){
    assert.equal(bookDue(copy.opened.doc,seriesToday()),1);
    const outcome=await exchangeCassette(pendingCassette(await writeCassette(copy.opened.doc),copy.revision),client);
    assert.equal(outcome.status,'sent');
  }
  assert.equal((await remoteCassette(client)).opened.doc.journal.length,1);
});
