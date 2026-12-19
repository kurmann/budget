import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyDoc,validateDoc} from '../js/core/model.js';
import {statement,period} from '../js/core/statements.js';
import {writeCassette,readCassette,sha256Hex} from '../js/core/cassette.js';
import {discussion} from '../js/core/report.js';
import {layout} from '../js/core/annex.js';

test('Archiv, Teilperiode und Rückführung bleiben unabhängig, doppelt verwendete Originale einmal drucken',async()=>{
  const doc=emptyDoc();
  const bytes=new Uint8Array([1,2,3]);
  const sha256=await sha256Hex(bytes);
  const attachments=[{sha256,name:'Test <A>.png',ext:'png'}];
  doc.pots.push({id:'pot',name:'Test',monthlyDeposit:0,goal:null,note:'',archived:true});
  const item={id:'case',pot:'pot',title:'Reise',text:'',source:'',kind:'note',attachments,
    funding:{target:null,saved:100,advanced:50,returned:null,closed:true,hidden:true}};
  doc.texts.push(item);
  for(const [id,date,out] of [['aa','2026-01-01',100],['bb','2026-02-01',50]])
    doc.journal.push({id,what:id,pot:'pot',in:0,out,date,area:'',note:'',statement:'case',attachments});
  const copy=await readCassette(await writeCassette(doc,new Map([[sha256,bytes]])));
  assert.equal(copy.attachments.size,1);
  assert.equal(copy.doc.pots[0].archived,true);
  assert.equal(statement(copy.doc,item).outstanding,null);
  assert.equal(statement(copy.doc,item).gap,50);
  const view=period(copy.doc,'pot','2026-02-01');
  assert.equal(view.journal.length,1);
  assert.equal(view.files.length,1);
  assert.equal(view.files[0].uses.length,2);
  const html=discussion(copy.doc,{scope:'pot',from:'2026-02-01',date:'2026-03-01',mode:'index'});
  assert.match(html,/Teilbetrag/);
  assert.match(html,/&lt;A&gt;/);
  item.funding.returned=51;
  assert.ok(validateDoc(doc).length);
  item.funding.returned=50;
  assert.equal(statement(doc,item).outstanding,0);
  doc.texts=[];
  assert.ok(validateDoc(doc).length);
});
test('Originalseiten trennen die Paare kleiner Belege',()=>{
  const small={small:true};
  assert.deepEqual(layout([small,small,{},small,{},{}]).map(s=>s.length),[2,1,1,1,1]);
});

test('Dateidienst akzeptiert die neue Abrechnung und prüft jedes Original',async()=>{
  const {fileService}=await import('../js/server/file-service.js');
  const {cassetteFiles}=await import('../js/core/file-revision.js');
  const doc=emptyDoc();
  const content=new Uint8Array([4,2]);
  const hash=await sha256Hex(content);
  doc.pots.push({id:'pp',name:'Archiv',note:'',monthlyDeposit:0,goal:null,archived:true});
  doc.texts.push({id:'tt',pot:'pp',kind:'note',text:'',title:'Test',source:'',
    funding:{target:null,saved:0,advanced:0,returned:null,hidden:true,closed:true},
    attachments:[{name:'Test.pdf',sha256:hash,ext:'pdf'}]});
  const {directory,blobs}=await cassetteFiles(await writeCassette(doc,new Map([[hash,content]])));
  const commit=()=>fileService({action:'commit',value:{operation:crypto.randomUUID(),expected:1,directory}},
    {call:async ({action,value})=>action==='have'?value.hashes:value.document_id},
    {get:async (_,key)=>blobs.get(key)});
  assert.equal(await commit(),doc.id);
  blobs.set(hash,new Uint8Array([4,3]));
  await assert.rejects(commit(),/Prüfsumme/);
});
