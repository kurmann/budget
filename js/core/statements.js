// Statements link journal rows. Financing figures never enter the journal.
export function statement(doc, item) {
  const rows = doc.journal.filter(row => row.statement === item.id && row.pot === item.pot);
  const cost = rows.reduce((sum, row) => sum + row.out - row.in, 0);
  const {target, saved, advanced, returned} = item.funding;
  return {id:item.id, pot:item.pot, title:item.title, closed:item.funding.closed,
    hidden:item.funding.hidden, entries:rows.map(row => row.id), cost, target, saved, advanced, returned,
    gap: Math.max(0, (target ?? cost) - saved),
    outstanding: advanced === 0 ? 0 : returned === null ? null : advanced - returned};
}

export function period(doc, scope, from='', until='') {
  const includes = pot => scope === 'all' || (scope === 'budget' ? !pot : pot === scope);
  const inside = date => (!from || date >= from) && (!until || date <= until);
  const journal = doc.journal.filter(row => includes(row.pot) && inside(row.date));
  const plan = doc.plan.filter(row => includes(row.pot) &&
    (!from || row.month >= from.slice(0,7)) && (!until || row.month <= until.slice(0,7)));
  const texts = doc.texts.filter(row => includes(row.pot));
  const files = new Map();
  for (const row of [...journal, ...plan, ...texts, ...doc.wishes.filter(w => includes(w.pot))]) {
    for (const file of row.attachments ?? []) {
      if (!files.has(file.sha256)) files.set(file.sha256,{...file, number:files.size+1, uses:[]});
      files.get(file.sha256).uses.push([row.date || row.month, row.what || row.title || row.source || row.id].filter(Boolean).join(' · '));
    }
  }
  return {journal, plan, texts, files:[...files.values()]};
}
