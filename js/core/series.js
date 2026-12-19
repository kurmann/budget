// Civil dates in the household calendar. Never add local hours across DST.
const DAY = 86400000;
const check = (ok, message='Bitte Serie, Betrag und Datum prüfen.') => {
  if (!ok) throw new Error(message);
};
const iso = ms => new Date(ms).toISOString().slice(0,10);
const valid = d => typeof d==='string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(d)
  && Number.isFinite(Date.parse(d)) && iso(Date.parse(d))===d;
const money = n => Number.isSafeInteger(n) && n>0 && n<=100000000000;
const modes = ['auto','review'];
export function seriesToday(now=new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zurich'}).format(now);
}
export function tick(rule,n) {
  const {start,unit,every}=rule;
  if (!n) return start;
  if (unit==='once') return null;
  let ms;
  if(unit==='month') {
    const y=Number(start.slice(0,4)), m=Number(start.slice(5,7))-1+n*every;
    // Every month uses the original anchor, even after 28 February.
    ms=Math.min(Date.UTC(y,m,Number(start.slice(8))),Date.UTC(y,m+1,0));
  } else ms=Date.parse(start)+DAY*n*every*(unit==='week'?7:1);
  return ms<=Date.UTC(9999,11,31)?iso(ms):null;
}
export function horizon(today) {
  return tick({start:today,unit:'month',every:12},1) || '9999-12-31';
}
function ruleValid(r) {
  check(valid(r.start) && (r.until==='' || valid(r.until) && r.until>=r.start));
  check(typeof r.what==='string' && r.what.trim() && r.what.length<=160 && !/[\x00-\x1f]/.test(r.what));
  check(money(r.amountMinor) && ['in','out'].includes(r.direction) && modes.includes(r.mode));
  check(['day','week','month','once'].includes(r.unit) && Number.isInteger(r.every) && r.every>=1 && r.every<=365);
  check(Array.isArray(r.changes) && Array.isArray(r.exceptions));
  for(const c of r.changes) check(valid(c.on) && modes.includes(c.mode) && money(c.amountMinor));
  for(const e of r.exceptions) check(valid(e.on) && ['skip','book','edit'].includes(e.type) &&
    (e.type!=='edit'||valid(e.date) && money(e.amountMinor)));
}
export function validateSeries(doc) {
  const ids=new Set();
  for(const p of doc.pots) for(const rule of p.series??[]) {
    ruleValid(rule);
    check(rule.id.length<=53);
    check(!ids.has(rule.id),'Doppelte Serienkennung.');
    ids.add(rule.id);
  }
}

function *dates(rule,through) {
  for(let i=0;;i++) {
    const on=tick(rule,i);
    if(!on || on>through || rule.until && on>rule.until) break;
    yield on;
  }
}

// Key by the original scheduled day. Moving a payment never creates another occurrence.
export function occurrences(rule,through) {
  ruleValid(rule);
  check(valid(through));
  const overrides=new Map(rule.exceptions.map(e=>[e.on,e]));
  const steps=[...rule.changes].sort((a,b)=>a.on.localeCompare(b.on));
  const result=[];
  let current=rule,index=0;
  const end=rule.exceptions.reduce((last,e)=>e.type==='edit' && e.date<=through && e.on>last?e.on:last,through);
  // Only scan the requested calendar window. Moved occurrences outside
  // the window are handled by their original day, never by a new identifier.
  for(const on of dates(rule,end)) {
    while(index<steps.length && steps[index].on<=on) current=steps[index++];
    const e=overrides.get(on);
    if(e && e.type!=='edit') continue;
    const date=e?.date??on;
    if(date<=through && (!rule.until || date<=rule.until)) result.push({on,date,amountMinor:e?.amountMinor??current.amountMinor,mode:current.mode});
  }
  return result.sort((a,b)=>a.date.localeCompare(b.date));
}

export function forecastDocument(doc,through) {
  const plan=[...doc.plan];
  for(const pot of doc.pots) if(!pot.archived) for(const r of pot.series??[]) {
    for(const o of occurrences(r,through)) plan.push({
      id:r.id+'-'+o.on, seriesId:r.id, on:o.on, date:o.date, month:o.date.slice(0,7), pot:pot.id,
      what:r.what, area:r.direction==='in'?'Einzahlung':'', in:0,out:0,[r.direction]:o.amountMinor,
      deposit:r.direction==='in',open:o.mode==='review',note:o.mode==='auto'?'Serie · automatisch':'Serie · bestätigen',
      attachments:[],dates:[{label:'Fällig',date:o.date}]
    });
  }
  return {...doc,plan:plan.sort((a,b)=>(a.date||a.month).localeCompare(b.date||b.month))};
}

function book(doc,pot,r,o,origins=new Set(doc.journal.map(j=>j.origin))) {
  const origin='series/'+r.id+'/'+o.on;
  if(!origins.has(origin)) {
    origins.add(origin);
    doc.journal.push({id:r.id+'-'+o.on,origin,pot:pot.id,date:o.date,
      what:r.what,area:r.direction==='in'?'Einzahlung':'',in:0,out:0,[r.direction]:o.amountMinor,
      note:'Serienbuchung',attachments:[]});
  }
  r.exceptions.push({on:o.on,type:'book'});
}
export function bookDue(doc,today) {
  let count=0;
  const origins=new Set(doc.journal.map(j=>j.origin));
  for(const pot of doc.pots) if(!pot.archived) for(const r of pot.series??[]) {
    for(const o of occurrences(r,today)) if(o.mode==='auto') {
      book(doc,pot,r,o,origins);
      count++;
    }
  }
  return count;
}

export function changeSeries(doc,input,id,today) {
  const {action,pot:potId,on,amountMinor,mode}=input;
  const pot=doc.pots.find(p=>p.id===potId && !p.archived);
  check(pot && valid(today),'Aktiven Topf und Datum prüfen.');
  const only=(...keys)=>check(Object.keys(input).every(k=>['action','pot','confirm','currency',...keys].includes(k)));
  if(action==='createSeries') {
    only('start','until','unit','every','direction','what','amountMinor','mode','legacy');
    const {start,until='',unit,every,direction,what}=input;
    const r={id,start,until,unit,every,direction,what,amountMinor,mode,changes:[],exceptions:[]};
    ruleValid(r);
    check(start>=tick({start:today,unit:'month',every:120},-1),'Beginn höchstens zehn Jahre zurück.');
    check(!pot.series?.some(s=>s.start===start && s.unit===unit && s.every===every &&
      s.what===what && s.direction===direction && s.amountMinor===amountMinor),'Diese Serie besteht bereits.');
    if(input.legacy!==undefined) check(typeof input.legacy==='boolean');
    if(input.legacy) {
      check(input.legacy===true && pot.monthlyDeposit===amountMinor && unit==='month' && every===1 && direction==='in');
      const months=new Set([...doc.plan.filter(p=>p.pot===potId && p.deposit).map(p=>p.month),
        ...doc.journal.filter(j=>j.pot===potId && j.area==='Einzahlung').map(j=>j.date.slice(0,7))]);
      for(const month of months) {
        const n=(Number(month.slice(0,4))-Number(start.slice(0,4)))*12+Number(month.slice(5))-Number(start.slice(5,7));
        if(n>=0) r.exceptions.push({on:tick(r,n),type:'skip'});
      }
      pot.monthlyDeposit=0;
    }
    (pot.series??=[]).push(r);
    return {id,omitted:r.exceptions.length};
  }
  const r=pot.series?.find(s=>s.id===input.id);
  check(r,'Serie fehlt.');
  if(action==='endSeries') {
    only('id','until');
    check(valid(input.until) && (!r.until || input.until<=r.until));
    if(input.until<r.start) pot.series.splice(pot.series.indexOf(r),1);
    else {
      r.until=input.until;
      // Keep moved exceptions so their original days never reappear.
    }
    return {id:r.id,until:input.until};
  }
  if(action==='updateSeries') only('id','on','scope','amountMinor','mode','date');
  else only('id','on');
  check(valid(on));
  const e=r.exceptions.find(x=>x.on===on);
  check(on<=horizon(today) || on===r.start || e?.date<=horizon(today),'Termin ausserhalb der Vorschau.');
  const o=occurrences(r,e?.date>on?e.date:on).find(x=>x.on===on);
  check(o,'Dieser Termin ist bereits erledigt oder fehlt.');
  if(action==='updateSeries' && ['all','following'].includes(input.scope)) {
    check(money(amountMinor) && modes.includes(mode) && !input.date);
    const from=input.scope==='all'?r.start:on;
    r.changes=r.changes.filter(c=>c.on<from);
    r.changes.push({on:from,amountMinor,mode});
    for(const x of r.exceptions) if(x.type==='edit' && x.on>=from) x.amountMinor=amountMinor;
  } else {
    check(!input.mode && !input.scope && ['skipSeries','updateSeries','bookSeries'].includes(action));
    if(action==='updateSeries') check(money(amountMinor) && valid(input.date) && (!r.until||input.date<=r.until));
    if(action==='bookSeries') check(o.date<=today,'Termin liegt in der Zukunft. Zuerst das Datum ändern.');
    if(e) r.exceptions.splice(r.exceptions.indexOf(e),1);
    if(action==='bookSeries') book(doc,pot,r,o);
    else r.exceptions.push(action==='skipSeries'?{on,type:'skip'}:{on,type:'edit',amountMinor,date:input.date});
  }
  return {id:r.id,on};
}
