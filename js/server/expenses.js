import {sha256Hex, writeCassette} from '../core/cassette.js';
import {copyAsPlan,family,owner} from '../core/statements.js';
import {canonical} from '../core/model.js';
import {journalFromPlan,RECONCILE_AREA,DEPOSIT_AREA} from '../core/pots.js';
import {materialize,uploadRevision} from '../core/file-revision.js';
import {checkAccess,requireThat,Problem,UUID,pdfLimit} from './validation.js';

import {changeSeries,seriesToday} from '../core/series.js';
const seriesActions=['createSeries','updateSeries','skipSeries','bookSeries','endSeries'];
export const extraScopes=['expenses.read','expenses.write','expenses.delete','receipts.manage','budget.read','budget.write','statements.read','statements.write','series.read','series.write'];
const hash=value=>sha256Hex(new TextEncoder().encode(JSON.stringify(value)));
const text=(s,max)=>typeof s==='string' && s.length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
const day=s=>typeof s==='string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const expense=p=>p.in===0 && p.out>0 && !p.deposit && p.area!==RECONCILE_AREA && p.area!==DEPOSIT_AREA;
const table=kind=>kind==='planned'?'plan':'journal';
const fields=['pot','what','amountMinor','area','note'];
const actions={
  plan:[...fields,'month','open'], record:[...fields,'date'],
  edit:[...fields,'month','date','open'], pay:['date','amountMinor'],
  delete:['confirm'], attach:['replaceHash'], detach:['receiptHash','confirm']
};
export function permission(action) {
  if(seriesActions.includes(action)) return 'series.write';
  if(action==='budgetItem') return 'budget.write';
  if(action==='copyStatement'||action==='statement'||action==='archive') return 'statements.write';
  requireThat(Object.hasOwn(actions,action));
  if (action==='plan') return 'plans.create';
  if (action==='delete') return 'expenses.delete';
  if (action==='attach'||action==='detach') return 'receipts.manage';
  return 'expenses.write';
}

export async function receiptRef({name,bytes}) {
  requireThat(bytes instanceof Uint8Array && bytes.length<=pdfLimit,'receipt_too_large',413);
  requireThat(text(name,180) && !/[\/\\\r\n]/.test(name) && /.+\.(pdf|png|jpe?g)$/i.test(name),'invalid_filename');
  const ext=name.split('.').pop().toLowerCase();
  const starts=prefix=>prefix.every((v,i)=>bytes[i]===v);
  if (ext==='pdf') requireThat(starts([37,80,68,70,45]) &&
    new TextDecoder().decode(bytes.slice(-1024)).includes('%%EOF'),'invalid_pdf');
  else if (ext==='png') requireThat(starts([137,80,78,71,13,10,26,10]) && bytes.length>32 &&
    new TextDecoder().decode(bytes.slice(-8,-4))==='IEND','invalid_png');
  else requireThat(starts([255,216,255]) && bytes.at(-2)===255 && bytes.at(-1)===217,'invalid_jpeg');
  return {sha256:await sha256Hex(bytes),name:name.normalize('NFC'),ext};
}

export function listExpenses(doc,permissions) {
  return ['planned','booked'].flatMap(kind=>doc[table(kind)].filter(expense).map(p=>({
    kind,id:p.id,statement:p.statement??null,pot:p.pot,what:p.what,amountMinor:p.out,area:p.area??'',note:p.note,
    ...(kind==='planned'?{month:p.month,open:p.open}:{date:p.date}),
    receipts:p.attachments?.length??0,
    ...(permissions.includes('receipts.manage')?{attachments:p.attachments??[]}:{}),
  })));
}

export function apply(doc,input,ref,newId) {
  const {action,id}=input;
  if(seriesActions.includes(action)) {
    requireThat(!ref && input.currency==='CHF' && doc.currency==='CHF' && input.confirm===true);
    try { return changeSeries(doc,input,newId,seriesToday()); }
    catch { throw new Problem(422,'invalid_series_or_occurrence'); }
  }
  if (['budgetItem','statement','copyStatement','archive'].includes(action)) {
    requireThat(!ref && input.currency==='CHF' && doc.currency==='CHF' && input.confirm===true);
    const allowed=(...keys)=>requireThat(Object.keys(input).every(k=>['action','id','currency','confirm',...keys].includes(k)));
    const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000000;
    if(action==='budgetItem') {
      allowed('name','group','amountMinor','rhythm');
      requireThat(text(input.name,160)&&input.name.trim()&&text(input.group,100)&&money(input.amountMinor)
        && ['week','month','year'].includes(input.rhythm));
      const item=doc.items.find(i=>i.id===id);
      requireThat(id===undefined||item,'item_not_found',404);
      const row=item??{id:newId,note:''};
      Object.assign(row,{name:input.name.trim(),group:input.group.trim(),amount:input.amountMinor,rhythm:input.rhythm});
      if(!item) doc.items.push(row);
      return {id:row.id};
    }
    if(action==='archive') {
      allowed('archived');
      const pot=doc.pots.find(p=>p.id===id);
      requireThat(pot && typeof input.archived==='boolean');
      pot.archived=input.archived;
      return {id,archived:pot.archived};
    }
    if(action==='copyStatement') {
      allowed('title','month','selected');
      const src=doc.texts.find(t=>t.funding && t.id===id);
      requireThat(src && doc.pots.some(p=>p.id===src.pot&&!p.archived) && text(input.title,160)
        && Array.isArray(input.selected) && typeof input.month==='string');
      let n=0;
      try {return {id:copyAsPlan(doc,id,input.title,input.month,input.selected,()=>newId+'-'+(++n))};}
      catch {requireThat(false);}
    }
    allowed('parent','plans','documents','title','pot','target','saved','advanced','returned','closed','hidden','entries');
    const {title,pot,target,saved,advanced,returned,closed,hidden,entries}=input;
    const item=doc.texts.find(t=>t.id===id && t.funding && t.pot===pot);
    requireThat((id===undefined||item) && doc.pots.some(p=>p.id===pot&&!p.archived));
    requireThat(text(title,160)&&title.trim()&&(target===null||money(target))&&money(saved)&&money(advanced)
      && (returned===null||money(returned)&&returned<=advanced) && typeof closed==='boolean' && typeof hidden==='boolean');
    requireThat(Array.isArray(entries)&&new Set(entries).size===entries.length
      && entries.every(key=>doc.journal.some(r=>r.id===key&&r.pot===pot&&(!r.statement||r.statement===id))));
    const row=item??{id:newId,kind:'note',text:'',source:'',pot};
    if(input.parent!==undefined) {
      if(input.parent===null) delete row.statement;
      else {
        requireThat(doc.texts.some(t=>t.id===input.parent&&t.pot===pot&&t.funding)
          && !family(doc,row.id).has(input.parent));
        row.statement=input.parent;
      }
    }
    for(const [keys,table] of [[input.plans,'plan'],[input.documents,'texts']]) {
      if(keys===undefined) continue;
      requireThat(Array.isArray(keys)&&new Set(keys).size===keys.length);
      const choices=doc[table].filter(r=>r.pot===pot&&!r.funding&&!r.deposit);
      const link=r=>table==='texts'?owner(doc,r):r.statement;
      requireThat(keys.every(k=>choices.some(r=>r.id===k&&(!link(r)||link(r)===row.id))));
      for(const r of choices) {
        if(keys.includes(r.id)) r.statement=row.id;
        else if(link(r)===row.id) {
          if(table==='texts') r.statement=null;
          else delete r.statement;
        }
      }
    }
    row.title=title.trim();
    row.funding={target,saved,advanced,returned,closed,hidden};
    if(!item) doc.texts.push(row);
    for(const r of doc.journal) {
      if(r.statement===row.id) delete r.statement;
      if(entries.includes(r.id)) r.statement=row.id;
    }
    return {id:row.id};
  }
  const creating=action==='plan'||action==='record';
  const kind=creating?(action==='plan'?'planned':'booked'):input.kind;
  requireThat(['planned','booked'].includes(kind) && doc.currency==='CHF');
  const allowed=['action','currency',...actions[action],...(creating?[]:['kind','id'])];
  requireThat(input.currency==='CHF' && Object.keys(input).every(k=>allowed.includes(k)));
  const rows=doc[table(kind)];
  let row;
  if (creating) {
    row={id:newId,in:0,area:'',note:'',attachments:[],...(kind==='planned'?{open:true,deposit:false}:{})};
    rows.push(row);
  } else {
    row=rows.find(p=>p.id===id && expense(p));
    requireThat(row,'expense_not_found',404);
    requireThat(!doc.pots.some(p=>p.id===row.pot&&p.archived),'archived_pot');
  }
  if (action==='delete'||action==='detach') requireThat(input.confirm===true,'confirmation_required');
  if (action==='delete') {
    requireThat(!ref);
    rows.splice(rows.indexOf(row),1);
    return {kind,id,deleted:true};
  }
  if (action==='pay') {
    requireThat(kind==='planned' && day(input.date));
    rows.splice(rows.indexOf(row),1);
    row={id:newId,...journalFromPlan(row,input.date)};
    doc.journal.push(row);
  }
  const planned=kind==='planned' && action!=='pay';
  if (action==='edit'||creating) {
    requireThat(planned?input.date===undefined:input.month===undefined && input.open===undefined);
    requireThat(creating || ref || actions.edit.some(key=>Object.hasOwn(input,key)));
    for (const key of ['pot','what','month','date','area','note','open'])
      if (Object.hasOwn(input,key)) row[key]=input[key];
    if (row.area===undefined) row.area="";
    requireThat(text(row.what,200) && row.what.trim() && text(row.area,100) && text(row.note,1000));
    row.what=row.what.trim();
    row.area=row.area.trim();
  }
  if (Object.hasOwn(input,'amountMinor')) row.out=input.amountMinor;
  requireThat(Number.isSafeInteger(row.out) && expense(row));
  requireThat(!row.statement || doc.texts.some(t=>t.id===row.statement && t.pot===row.pot && t.funding),'linked_statement');
  requireThat(doc.pots.some(p=>p.id===row.pot&&!p.archived),'invalid_pot_or_currency');
  requireThat(planned?typeof row.month==='string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(row.month)
    && typeof row.open==='boolean':day(row.date));
  const refs = row.attachments ??= [];
  if (action==='attach') requireThat(ref,'missing_receipt');
  if (action==='detach') requireThat(!ref);
  if (action==='detach'||input.replaceHash!==undefined) {
    const index=refs.findIndex(a=>a.sha256===(input.receiptHash??input.replaceHash));
    requireThat(index>=0,'receipt_not_found',404);
    refs.splice(index,1);
  }
  if (ref) {
    requireThat(!refs.some(a=>a.sha256===ref.sha256),'duplicate_receipt',409);
    refs.push(ref);
  }
  return {kind:planned?'planned':'booked',id:row.id,receipts:refs.length};
}

export async function mutate({ctx,files,call,read},input,{expected,key,receipt}) {
  requireThat(input && typeof input.action==='string');
  const scope=permission(input.action);
  checkAccess(ctx,scope);
  if(input.action==='copyStatement') {
    checkAccess(ctx,'expenses.read');
    checkAccess(ctx,'plans.create');
  }
  if(scope==='series.write') checkAccess(ctx,'series.read');
  else if(scope==='budget.write') checkAccess(ctx,'budget.read');
  else if(scope==='statements.write') checkAccess(ctx,'statements.read');
  else if (scope!=='plans.create') checkAccess(ctx,'expenses.read');
  if (receipt) checkAccess(ctx,'receipts.manage');
  requireThat(typeof key==='string' && UUID.test(key) && Number.isSafeInteger(expected) && expected>0,
    'revision_and_key_required',400);
  const ref=receipt?await receiptRef(receipt):null;
  const h=await hash(['expense/v1',ctx.project,ctx.actor,ctx.client,key]);
  const operation=[h.slice(0,8),h.slice(8,12),'4'+h.slice(13,16),'8'+h.slice(17,20),h.slice(20,32)].join('-');
  const newId='expense-'+operation;
  const result=({status,revision},entry)=>({status,revision,operation,...entry});
  // Reapply to the original base so updates and deletions are replayable after later revisions.
  async function replay() {
    const history=await call('history');
    const prior=history.find(o=>o.operation===operation);
    if (!prior) return null;
    const base=history.find(o=>o.revision===expected && o.status==='saved');
    requireThat(base && prior.expected===expected,'key_reused',409);
    const snapshot=async operation=>(await materialize((await call('revision',{operation})).directory,files.get)).opened.doc;
    const before=await snapshot(base.operation);
    const entry=apply(before,input,ref,newId);
    requireThat(await hash(canonical(before))===await hash(canonical(await snapshot(operation))),'key_reused',409);
    return result(prior,entry);
  }
  const {revision,doc,attachments}=await read(scope);
  const previous=await replay();
  if (previous) return previous;
  if (revision!==expected) throw new Problem(409,'revision_changed');
  const entry=apply(doc,input,ref,newId);
  if (ref) attachments.set(ref.sha256,receipt.bytes);
  const bytes=await writeCassette(doc,attachments);
  try { return result(await uploadRevision({bytes,revision,operation},files),entry); }
  catch (error) {
    const retry=await replay();
    if (retry) return retry;
    throw error;
  }
}
