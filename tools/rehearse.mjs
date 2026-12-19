// Local only. No network, no writes, no personal paths in console output.
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {readCassette,sha256Hex,writeCassette} from '../js/core/cassette.js';
import {cassetteFiles,materialize,overview} from '../js/core/file-revision.js';
import {newId,canonical} from '../js/core/model.js';
import {potBalance} from '../js/core/pots.js';

const [source,folder,template]=process.argv.slice(2);
if(!source||!folder) throw Error('node tools/rehearse.mjs <Kassette> <Altordner> [Abrechnung.json]');
const {doc,attachments,problems}=await readCassette(new Uint8Array(await readFile(source)));
assert.equal(problems.length,0);
const balances=doc.pots.map(p=>potBalance(doc,p.id));
const originals=new Set(attachments.keys());
let count=0, matches=0;
async function walk(directory=''){
  for(const entry of await readdir(join(folder,directory),{withFileTypes:true})){
    if(entry.name==='.DS_Store') continue;
    const path=join(directory,entry.name);
    if(entry.isDirectory()){await walk(path);continue;}
    if(!entry.isFile()) throw Error('Sonderdatei oder Verknüpfung prüfen');
    const bytes=new Uint8Array(await readFile(join(folder,path)));
    const sha256=await sha256Hex(bytes);
    count++;
    if(originals.has(sha256)) matches++;
    attachments.set(sha256,bytes);
    const name=entry.name.normalize('NFC');
    const ext=name.match(/\.([a-z0-9]{1,8})$/i)?.[1].toLowerCase()??'bin';
    doc.texts.push({id:newId(),pot:'',title:name,kind:'note',text:'',source:path.normalize('NFC'),attachments:[{sha256,name,ext}]});
  }
}
await walk();
if(template){
  const {name,exclude,title,funding,cost}=JSON.parse(await readFile(template,'utf8'));
  const pots=doc.pots.filter(p=>p.name===name);
  assert.equal(pots.length,1);
  const pot=pots[0].id,id=newId();
  doc.texts.push({id,pot,title,kind:'note',text:'',source:'',funding});
  const rows=doc.journal.filter(r=>r.pot===pot&&!exclude.includes(r.area));
  assert.equal(rows.reduce((a,r)=>a+r.out-r.in,0),cost);
  for(const r of rows){assert.ok(!r.statement);r.statement=id;}
}
const {directory,blobs}=await cassetteFiles(await writeCassette(doc,attachments));
const get=async hash=>blobs.get(hash);
const web=await overview(directory,get);
const {opened}=await materialize(directory,get);
for(const copy of [web,opened]){
  assert.ok(JSON.stringify(canonical(copy.doc))===JSON.stringify(canonical(doc)),'Abweichung in den Daten');
  assert.deepEqual(copy.doc.pots.map(p=>potBalance(copy.doc,p.id)),balances);
}
for(const hash of attachments.keys()) assert.equal(await sha256Hex(opened.attachments.get(hash)),hash);
console.log({count,matches,unique:attachments.size,balancesVerified:balances.length,linked:doc.journal.filter(r=>r.statement).length});
