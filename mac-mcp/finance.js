import {pack,unpack} from './platform.js';
import {apply,listExpenses,receiptRef} from '../js/server/expenses.js';
import {summarize} from '../js/core/budget.js';
import {potBalance} from '../js/core/pots.js';
import {materialize,cassetteFiles} from '../js/core/file-revision.js';
import {sha256Hex,writeCassette} from '../js/core/cassette.js';

const fail=message=>{throw new InputError(message)};
class InputError extends Error {}
const key=s=>s.trim().normalize('NFC').toLowerCase().replace(/\s+/g,' ');
const text=s=>typeof s==='string' && s.trim() && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s);
function resolvePot(doc,value){
  if(!text(value)) fail('Topf fehlt.');
  const matches=doc.pots.filter(p=>[p.id,p.name].some(v=>key(v)===key(value)));
  if(matches.length!==1) fail('Topf unbekannt oder mehrdeutig. ID aus list_pots verwenden.');
  return matches[0].id;
}
function date(value){
  if(!text(value)) fail('Buchungsdatum fehlt.');
  const iso=value.trim().replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/,
    (_,d,m,y)=>[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-'));
  if(!/^[1-9]\d{3}-\d\d-\d\d$/.test(iso)||!Number.isFinite(Date.parse(iso))||
    new Date(iso).toISOString().slice(0,10)!==iso) fail('Ungültiges Buchungsdatum.');
  return iso;
}
function find(doc,a){
  const pot=a.pot===undefined?null:resolvePot(doc,a.pot);
  const {query='',offset=0,limit=25,month,kind}=a;
  if(typeof query!=='string'||!Number.isSafeInteger(offset)||offset<0||
     !Number.isInteger(limit)||limit<1||limit>50||
     (month!==undefined && !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month))||
     (kind!==undefined && !['planned','booked'].includes(kind))) fail('Suchfilter prüfen.');
  const rows=listExpenses(doc,[]).filter(r=>(!pot||pot===r.pot)&&(!kind||kind===r.kind)&&
    (!month||month===(r.month??r.date.slice(0,7)))&&key([r.what,r.note,r.area,r.id].join(' ')).includes(key(query)))
    .sort((x,y)=>(y.date??y.month).localeCompare(x.date??x.month));
  return {total:rows.length,expenses:rows.slice(offset,offset+limit)};
}

async function run({record,household,name,args:a,photo}){
  const {opened:{doc,attachments}}=await materialize(record.directory,async hash=>unpack(record.contents[hash]));
  if(doc.currency!=='CHF'||doc.id!==household) fail('Arbeitsbestand gewechselt oder kein CHF-Haushalt. Zugriff gesperrt.');
  const balance=id=>potBalance(doc,id);
  const read=data=>({result:{unit:'Rappen',currency:'CHF',...data}});
  if(name==='get_budget')return read(summarize(doc));
  if(name==='list_pots')return read({pots:doc.pots.map(({id,name,archived})=>({id,name,archived:!!archived,balanceMinor:balance(id)}))});
  if(name==='search_expenses')return read(find(doc,a));
  if(name!=='prepare_expense')fail('Werkzeug unbekannt.');
  const {what,amountMinor,month,id,kind}=a;
  if(!text(what)||what.length>200||!Number.isSafeInteger(amountMinor)||amountMinor<1||amountMinor>100000000000)
    fail('Buchungstext und positiven Betrag in ganzen Rappen angeben.');
  if((a.date===undefined)===(month===undefined))fail('Genau ein Datum oder einen Planmonat angeben.');
  const planned=month!==undefined;
  if(planned&&(!text(month)||!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)))fail('Planmonat als JJJJ-MM angeben.');
  const pot=resolvePot(doc,a.pot);
  const target=doc.pots.find(p=>p.id===pot);
  if(target.archived)fail('Archivierter Topf.');
  const input={pot,what:what.trim().normalize('NFC'),amountMinor,currency:'CHF',
    ...(planned?{month}:{date:date(a.date)})};
  const editing=id!==undefined||kind!==undefined;
  const all=listExpenses(doc,['receipts.manage']);
  let previous=null;
  if(editing){
    const row=all.find(r=>r.id===id&&r.kind===kind);
    if(!row||kind!==(planned?'planned':'booked')||row.pot!==pot||row.statement)
      fail('Für Korrekturen ID, Art und bisherigen Topf prüfen. Abrechnungen in der App bearbeiten.');
    previous={what:row.what,amountMinor:row.amountMinor,when:row.date??row.month};
    Object.assign(input,{action:'edit',id,kind});
  }else input.action=planned?'plan':'record';
  let ref=null;
  if(photo){
    const bytes=unpack(photo.base64);
    ref=await receiptRef({name:photo.name,bytes});
    if(all.some(r=>r.attachments.some(v=>v.sha256===ref.sha256)))fail('Dieser Beleg ist bereits zugeordnet. Ausgaben prüfen.');
    attachments.set(ref.sha256,bytes);
  }
  const same=all.some(r=>r.id!==id&&r.pot===pot&&r.amountMinor===amountMinor&&
    (r.date??r.month)===(input.date??month)&&key(r.what)===key(what));
  // Stable ID also recognises a retry after a correction or a process restart.
  const hash=await sha256Hex(new TextEncoder().encode(JSON.stringify([doc.id,pot,amountMinor,input.date??month,key(what)])));
  const newID='mcp-'+hash.slice(0,40);
  if(same||(!editing&&[...doc.journal,...doc.plan].some(r=>r.id===newID)))
    fail('Mögliche Doppelbuchung. Bitte zuerst die Ausgaben prüfen.');
  const before=balance(pot);
  const entry=apply(doc,input,ref,newID);
  const {directory,blobs}=await cassetteFiles(await writeCassette(doc,attachments));
  return {result:{...input,household:doc.title,previous,potName:target.name,before,after:balance(pot),
    receipt:ref?.name??null,saved:false,entryID:entry.id},update:{directory,
      contents:Object.fromEntries([...blobs].map(([h,b])=>[h,pack(b)]))}};
}

globalThis.finance=async json=>{
  try{globalThis.answer=JSON.stringify(await run(JSON.parse(json)))}
  catch(e){globalThis.answer=JSON.stringify({error:e instanceof InputError?e.message:
    'Kassette, Beleg oder Eingabe ungültig. Keine Änderung.'})}
};
