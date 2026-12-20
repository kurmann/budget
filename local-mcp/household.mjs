import {spawnSync} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {nativeBackend} from '../js/core/native-store.js';
import {checkedCassette, pendingCassette} from '../js/core/sync.js';
import {buildExample} from '../js/core/example.js';
import {sha256Hex, writeCassette} from '../js/core/cassette.js';
import {potBalance} from '../js/core/pots.js';
import {summarize} from '../js/core/budget.js';
import {apply, listExpenses} from '../js/server/expenses.js';

const title = 'Familientest · Nur Beispieldaten';
const id = '01BEISP1ELBUDGET0000000000';
export const lifetime = 10 * 60_000;

export class PreviewError extends Error {}

function resolvePot(pots, value) {
  const key = value.trim().normalize('NFC').toLowerCase();
  const active = pots.filter(p=>!p.archived);
  const matches = active.filter(p=>[p.id,p.name].some(v=>v.trim().normalize('NFC').toLowerCase()===key));
  if (matches.length !== 1) throw new PreviewError('Topf unbekannt oder mehrdeutig. Mit demo_pots die genaue ID ermitteln.');
  return matches[0].id;
}

function bookingDate(value) {
  const iso = value.trim().replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/,
    (_,day,month,year)=>[year,month.padStart(2,'0'),day.padStart(2,'0')].join('-'));
  if (!/^[1-9]\d{3}-\d\d-\d\d$/.test(iso) || !Number.isFinite(Date.parse(iso)) ||
      new Date(iso).toISOString().slice(0,10)!==iso)
    throw new PreviewError('Ungültiges Buchungsdatum. Bitte JJJJ-MM-TT verwenden.');
  return iso;
}

export function household(helper, cwd, now = Date.now) {
  // One backend per read/modify/write. Its private generation is the compare-and-swap key.
  function backend() {
    return nativeBackend({
      request(method, value) {
        const read = method === 'get';
        const result = spawnSync(helper, [read ? 'demo-read' : 'demo-save'], {
          cwd, env:{}, encoding:'utf8', maxBuffer:16*1024*1024,
          input:read ? '' : JSON.stringify(value)
        });
        if (result.status !== 0) throw new Error('Speicherfehler oder parallele Änderung. Stand neu prüfen.');
        const data = JSON.parse(result.stdout);
        return read && !data.id ? null : data;
      }
    });
  }
  async function init() {
    const root = join(cwd,'Familientest');
    await mkdir(root,{mode:0o700});
    await writeFile(join(root,'.demo'),'FW-LOKAL-20261220',{flag:'wx',mode:0o600});
    const {doc,attachments} = await buildExample(sha256Hex);
    doc.title = title;
    await backend().put({id:'working',...pendingCassette(await writeCassette(doc,attachments),0)});
  }

  const drafts = new Map();
  async function run(name, args = {}) {
    const store = backend();
    const record = await store.get('working');
    if (!record || record.revision !== 0) throw new Error('Keine lokale Testkassette.');
    const {doc,attachments} = await checkedCassette(record.bytes);
    if (doc.id !== id || doc.title !== title) throw new Error('Fremde Kassette gesperrt.');
    const base = {test:true, currency:'CHF', unit:'Rappen'};
    const balance = pot => potBalance(doc,pot);
    switch (name) {
      case 'demo_pots':
        return {...base,pots:doc.pots.filter(p=>!p.archived).map(({id,name})=>({id,name,balance:balance(id)}))};
      case 'demo_budget':
        return {...base,...summarize(doc)};
      case 'demo_expenses':
        return {...base,expenses:listExpenses(doc,[])};
      case 'demo_prepare': {
        const {what,amountMinor,month} = args;
        const pot = resolvePot(doc.pots,args.pot);
        if (typeof what !== 'string' || !what.trim() || what.length>200)
          throw new PreviewError('Bitte einen Buchungstext mit 1 bis 200 Zeichen angeben.');
        if (month!==undefined && !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month))
          throw new PreviewError('Ungültiger Planmonat. Bitte JJJJ-MM verwenden.');
        const input = {pot,what,amountMinor,currency:'CHF',...(month ? {action:'plan',month} : {action:'record',date:bookingDate(args.date)})};
        const before = balance(pot);
        const entry = apply(doc,input,null,'expense-'+crypto.randomUUID());
        const preview = {...base,...input,what:what.trim(),potName:doc.pots.find(p=>p.id===pot).name,
          before,after:balance(pot),saved:false};
        for (const [key,d] of drafts) if (d.until <= now()) drafts.delete(key);
        if (drafts.size >= 100) throw new Error('Zu viele offene Vorschläge.');
        const token = crypto.randomUUID();
        drafts.set(token,{generation:record.generation,until:now()+lifetime,input,entry,preview});
        return {preview,token};
      }
      case 'demo_confirm': {
        const draft = drafts.get(args.token);
        if (!draft || draft.until <= now()) throw new Error('Vorschlag abgelaufen. Bitte neu erstellen.');
        const {generation,input,entry,preview} = draft;
        if (draft.saved) return draft.saved;
        if (record.generation !== generation) throw new Error('Stand geändert. Vorschlag neu erstellen.');
        apply(doc,input,null,entry.id);
        const bytes = await writeCassette(doc,attachments);
        await store.put({id:'working',...pendingCassette(bytes,0)});
        draft.saved = {...preview,saved:true,id:entry.id};
        return draft.saved;
      }
      default: throw new Error('Unbekanntes Werkzeug.');
    }
  }
  return {init,run};
}
