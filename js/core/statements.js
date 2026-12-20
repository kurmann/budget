import { isInventory } from './documents.js?v=0.11.0';
// An explicit link always wins. null keeps a detached legacy note at pot level.
// For old imports only infer a unique, closed trip from its source and year.
export function owner(doc,row) {
  if (isInventory(row) || row.funding || row.statement !== undefined || !row.source) return row.statement;
  const words=s=>s.normalize('NFC').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
  const source=words(row.source);
  const matches=doc.texts.filter(t=>{
    if (!t.funding?.closed || t.pot!==row.pot || !/\s\d{4}$/.test(t.title)) return false;
    const name=words(t.title);
    const place=name.slice(0,-5);
    return (' '+source+' ').includes(' '+name+' ') || (source.startsWith('budget md abschnitt nachfinanzierung ')
      && source.endsWith(' '+place) && words(row.title).endsWith(' '+place));
  });
  return matches.length===1?matches[0].id:undefined;
}

export function family(doc,id) {
  const ids=new Set([id]);
  const children=doc.texts.filter(t=>t.funding && t.statement);
  for (const parent of ids) for (const t of children) if(t.statement===parent) ids.add(t.id);
  return ids;
}

export function rootOf(doc,id) {
  const seen=new Set();
  while(id && !seen.has(id)) {
    seen.add(id);
    const parent=doc.texts.find(t=>t.id===id && t.funding)?.statement;
    if(!parent) break;
    id=parent;
  }
  return id;
}

export function copyAsPlan(doc,source,title,month,selected,makeId) {
  const group=doc.texts.find(t=>t.id===source && t.funding);
  const ids=family(doc,source);
  const rows=['journal','plan'].flatMap(key=>doc[key].filter(r=>ids.has(r.statement)
    && !r.deposit && r.out>0 && !r.in && selected.includes(key+'/'+r.id)));
  if (!group || !rows.length || rows.length!==selected.length || !title.trim() ||
      !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) throw Error('Auswahl, Titel und Monat prüfen.');
  const copies=new Map();
  for (const row of rows) {
    for(let id=row.statement;id && !copies.has(id);) {
      copies.set(id,makeId());
      if(id===source) break;
      id=doc.texts.find(t=>t.id===id).statement;
    }
  }
  for(const [id,key] of copies) {
    const t=doc.texts.find(t=>t.id===id);
    doc.texts.push({id:key,kind:'note',pot:t.pot,title:id===source?title.trim():t.title,
      ...(id===source?{}:{statement:copies.get(t.statement)}),text:'',source:'',
      funding:{target:null,saved:0,advanced:0,returned:0,closed:false,hidden:false}});
  }
  for(const r of rows) doc.plan.push({id:makeId(),statement:copies.get(r.statement),pot:r.pot,
    what:r.what,area:r.area??'',month,in:0,out:r.out,note:'',open:true,deposit:false});
  return copies.get(source);
}

// Statements link journal rows. Financing figures never enter the journal.
export function statement(doc, item) {
  const ids=family(doc,item.id);
  const plans=doc.plan.filter(r=>ids.has(r.statement));
  const rows = doc.journal.filter(row => ids.has(row.statement) && row.pot === item.pot);
  const cost = rows.reduce((sum, row) => sum + row.out - row.in, 0);
  const {target, saved, advanced, returned} = item.funding;
  return {id:item.id, pot:item.pot, title:item.title, closed:item.funding.closed,
    hidden:item.funding.hidden, parent:item.statement??null,
    entries:rows.filter(r=>r.statement===item.id).map(row => row.id),
    plans:plans.filter(r=>r.statement===item.id).map(r=>r.id),
    documents:doc.texts.filter(t=>!t.funding && owner(doc,t)===item.id).map(t=>t.id),
    planned:plans.reduce((n,r)=>n+r.out-r.in,0), cost, target, saved, advanced, returned,
    gap: Math.max(0, (target ?? cost) - saved),
    outstanding: advanced === 0 ? 0 : returned === null ? null : advanced - returned};
}

export function period(doc, scope, from='', until='') {
  if(scope.startsWith('statement/')) {
    const ids=family(doc,scope.slice(10));
    doc={...doc,journal:doc.journal.filter(r=>ids.has(r.statement)),
      plan:doc.plan.filter(r=>ids.has(r.statement)),wishes:[],
      texts:doc.texts.filter(t=>t.funding?ids.has(t.id):ids.has(owner(doc,t)))};
    scope='all';
  }
  const includes = pot => scope === 'all' || (scope === 'budget' ? !pot : pot === scope);
  const inside = date => (!from || date >= from) && (!until || date <= until);
  const journal = doc.journal.filter(row => includes(row.pot) && inside(row.date));
  const plan = doc.plan.filter(row => includes(row.pot) && (!row.seriesId || inside(row.date)) &&
    (!from || row.month >= from.slice(0,7)) && (!until || row.month <= until.slice(0,7)));
  const texts = doc.texts.filter(row => includes(row.pot) && !isInventory(row));
  const files = new Map();
  for (const row of [...journal, ...plan, ...texts, ...doc.wishes.filter(w => includes(w.pot))]) {
    for (const file of row.attachments ?? []) {
      if (!files.has(file.sha256)) files.set(file.sha256,{...file, number:files.size+1, uses:[]});
      files.get(file.sha256).uses.push([row.date || row.month, row.what || row.title || row.source || row.id].filter(Boolean).join(' · '));
    }
  }
  return {journal, plan, texts, files:[...files.values()]};
}
