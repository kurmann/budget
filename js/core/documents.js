// Preserve the import inventory, including original paths and alternate filenames.
// An explicit assignment or a user-written explanation takes precedence.
export function isInventory(row) {
  return row.kind === 'note' && !row.funding && !row.statement && !row.text &&
    row.title?.startsWith('Originale · ') && row.source?.startsWith('Finanzwerkstatt/');
}

// Use a normal attachment-bearing record so existing cassette readers, sync and
// file validation retain pot files without any format or permission change.
const potSource = 'Finanzwerkstatt · Topfbelege';
export function isPotFileRow(row) {
  return !!row.pot && !row.statement && !row.funding && !row.text &&
    row.kind === 'note' && row.title === 'Topfbelege' && row.source === potSource;
}

export function setPotFiles(doc, pot, attachments, newId) {
  const existing = doc.texts.find(t => t.pot === pot && isPotFileRow(t));
  if (!attachments.length) {
    if (existing) doc.texts.splice(doc.texts.indexOf(existing), 1);
  } else if (existing) existing.attachments = attachments;
  else doc.texts.push({id:newId(), pot, kind:'note', title:'Topfbelege',
    source:potSource, text:'', statement:null, attachments});
}

export function documents(doc) {
  const files = new Map();
  for (const table of ['texts','journal','plan','wishes']) {
    for (const row of doc[table] ?? []) {
      for (const file of row.attachments ?? []) {
        if (!files.has(file.sha256)) files.set(file.sha256, {file, originals:[], uses:[]});
        const group = files.get(file.sha256);
        const target = table === 'texts' && isInventory(row) ? group.originals : group.uses;
        target.push({table,row,file});
      }
    }
  }
  return [...files.values()];
}

// Keep estimates readable in older clients, CSV and reports too.
const marker = '[Geschätzt]';
export function splitNote(note = '') {
  const estimated = note === marker || note.startsWith(marker + ' ');
  return {estimated, note: estimated ? note.slice(marker.length + 1) : note};
}
export function bookingNote({estimated, note}) {
  return estimated ? [marker, note].filter(Boolean).join(' ') : note;
}
