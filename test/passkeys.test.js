import test from 'node:test';
import assert from 'node:assert/strict';
import { RP, optionsFor } from '../js/core/passkeys.js';
import { createCloud } from '../js/core/sync.js';

const options = { rpId: RP, challenge: 'AQID', rp: { id: RP }, user: { id: 'BAU' } };
function setup(status = 200, rotation = 200) {
  const calls = [];
  const storage = new Map();
  const cloud = createCloud({ url: 'https://example.invalid', key: 'public', project: 'home',
    storage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) },
    promptCredential: async () => ({ id: 'test' }),
    fetcher: async (path, init) => {
      calls.push([path, JSON.parse(init.body)]);
      if (path.includes('options')) return Response.json({ challenge_id: 'id', options });
      if (path.includes('head')) return Response.json({}, { status });
      if (init.method === 'PUT') return Response.json({}, { status: rotation });
      return Response.json({ access_token: 'access', refresh_token: 'refresh', expires_in: 600 });
    } });
  return { cloud, calls };
}

test('Feste Domain, Binärwerte und lokale Benutzerprüfung', () => {
  assert.throws(() => optionsFor({ ...options, rpId: 'pages.dev' }, false));
  assert.throws(() => optionsFor({ ...options, rp: {} }, true));
  assert.equal(optionsFor(options, false).userVerification, 'required');
  assert.deepEqual([...optionsFor(options, true).user.id], [4,5]);
});

test('Ersteinrichtung mit Freigabe und Passwortwechsel speichert keine Sitzung', async () => {
  const { cloud, calls } = setup();
  await cloud.beginEnrollment('a@example.invalid', 'temporary');
  await cloud.finishEnrollment();
  assert.equal(cloud.signedIn(), false);
  assert.match(calls[4][1].password, /^Aa7![0-9a-f]{60}$/);
  await cloud.passkeyLogin();
  assert.equal(cloud.signedIn(), true);
  assert.equal(calls.some(([path]) => path.includes('otp')), false);
});

test('Ohne Mitgliedschaft keine Registrierung, bei fehlgeschlagenem Wechsel kein stiller Erfolg', async () => {
  const { cloud, calls } = setup(403);
  await assert.rejects(cloud.beginEnrollment('a@example.invalid','temporary'));
  assert.equal(calls.length, 2);
  const second = setup(200, 400);
  await second.cloud.beginEnrollment('a@example.invalid','temporary');
  await assert.rejects(second.cloud.finishEnrollment(), /Startpasswort/);
  await assert.rejects(second.cloud.finishEnrollment(), /Startpasswort/);
  assert.equal(second.calls.filter(([p]) => p.includes('registration/verify')).length, 1);
});

test('Mac erhält nur die Challenge und speichert erst nach Verifikation', async () => {
  const { cloud, calls } = setup();
  await cloud.passkeyLogin({ request: async (method, value) => {
    assert.equal(method, 'passkey');
    assert.deepEqual(value, { challenge: options.challenge });
    assert.equal(cloud.signedIn(), false);
    return { id: 'signed' };
  } });
  assert.deepEqual(calls[1][1], { challenge_id: 'id', credential: { id: 'signed' } });
  assert.equal(cloud.signedIn(), true);
});
