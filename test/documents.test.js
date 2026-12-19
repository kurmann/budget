import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExample } from '../js/core/example.js';
import { newId } from '../js/core/model.js';
import { readCassette, writeCassette, sha256Hex } from '../js/core/cassette.js';
import { documents, isPotFileRow, setPotFiles, splitNote, bookingNote } from '../js/core/documents.js';
import { period } from '../js/core/statements.js';
import { journalFromPlan } from '../js/core/pots.js';

test('Importarchiv, mehrere Verweise, Topfbeleg und letzte Zuordnung', async () => {
  const {doc,attachments} = await buildExample(sha256Hex);
  const row = doc.journal.find(r => r.attachments.length);
  const files = row.attachments;
  const other = doc.journal.find(r => r.pot === row.pot && r !== row);
  doc.texts.push({pot:row.pot,id:newId(),title:'Originale · Ordner',source:'Finanzwerkstatt/Ordner',
    kind:'note',text:'',attachments:files});
  other.attachments = files;
  setPotFiles(doc,row.pot,files,newId);
  assert.equal(documents(doc)[0].uses.length,3);
  assert.equal(period(doc,row.pot).files.length,1);
  assert.equal(period(doc,row.pot).files[0].uses.length,3);
  const saved = await readCassette(await writeCassette(doc,attachments));
  assert.deepEqual(saved.problems,[]);
  assert.equal(saved.attachments.size,1);
  assert.ok(saved.doc.texts.some(isPotFileRow));
  setPotFiles(doc,row.pot,[],newId);
  row.attachments = [];
  other.attachments = [];
  assert.equal(documents(doc)[0].uses.length,0);
  assert.equal(period(doc,row.pot).files.length,0);
  const archive = await readCassette(await writeCassette(doc,attachments));
  assert.equal(archive.attachments.size,1);
  assert.deepEqual(documents(archive.doc)[0].originals[0].file,files[0]);
});

test('Schätzung bleibt beim Buchen erhalten und lässt sich ohne Textverlust lösen', () => {
  for(const note of ['', 'Bar bezahlt, ohne Quittung']) {
    const marked = bookingNote({estimated:true,note});
    const row = journalFromPlan({note:marked,out:100,in:0},'2026-12-01');
    assert.deepEqual(splitNote(row.note),{estimated:true,note});
    assert.equal(bookingNote({...splitNote(row.note),estimated:false}),note);
    assert.deepEqual(splitNote(note),{estimated:false,note});
  }
});
