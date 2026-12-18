import test from 'node:test';
import assert from 'node:assert/strict';
import { openAttachment } from '../js/core/attachment.js';

test('Web öffnet einen isolierten Tab direkt im Klick und gibt den lokalen Link später frei', () => {
  for (const [ext, type] of [['pdf','application/pdf'],['png','image/png'],['jpg','image/jpeg']]) {
    const events = [];
    let cleanup;
    const browser = {
      URL: {
        createObjectURL(blob) { assert.equal(blob.type, type); return 'blob:local'; },
        revokeObjectURL(url) { events.push(url); },
      },
      open(...args) { events.push(args); },
      setTimeout(fn, ms) { assert.ok(ms >= 10000); cleanup = fn; },
    };
    openAttachment({ ext }, new Uint8Array([1]), null, assert.fail, browser);
    assert.deepEqual(events, [['blob:local','_blank','noopener,noreferrer']]);
    cleanup();
    assert.equal(events[1], 'blob:local');
  }
});

test('Mac erhält eine Kopie der Bytes. Fremde Typen werden nur heruntergeladen', () => {
  const content = new Uint8Array([1,2,3]);
  const bridge = { request: (action, value) => [action,value] };
  assert.deepEqual(openAttachment({ name: 'Test.pdf', ext: 'pdf' }, content, bridge, assert.fail),
    ['openAttachment',{ contents: 'AQID', ext: 'pdf', name: 'Test.pdf' }]);
  for (const ext of ['html', 'svg', 'command', 'constructor']) {
    assert.equal(openAttachment({ name:'Test',ext },content,bridge,()=>'download'), 'download');
  }
});
