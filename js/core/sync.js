import { credentialFor, optionsFor } from './passkeys.js?v=0.10.0';
import { readCassette } from './cassette.js?v=0.10.0';

import { cassetteFiles, materialize, uploadRevision } from './file-revision.js?v=0.10.0';

export async function checkedCassette(bytes) {
  const opened = await readCassette(bytes);
  if (opened.problems.length) throw new Error('Die Kassette hat Prüfsummenfehler und wurde nicht übernommen.');
  return opened;
}

export function createSyncStore(backend) {
  return {
    async read() { return (await backend.get('working')) ?? null; },
    save: (record) => backend.put({ ...record, id: 'working' }),
    backup: (record) => backend.put({ ...record, id: `backup-${crypto.randomUUID()}`, savedAt: new Date().toISOString() }),
    async backups() { return (await backend.getAll()).filter(({ id }) => id.startsWith('backup-')); },
  };
}

// Every pending save has its own operation ID. Retries reuse the same bytes and ID.
export function pendingCassette(bytes, revision, operation = crypto.randomUUID()) {
  return { bytes, revision, operation };
}

export async function exchangeCassette(record, cloud, { pull = true } = {}) {
  if (record?.operation) {
    const result = await uploadRevision(record, cloud);
    if (result.status === 'conflict') {
      // Two clients may independently post exactly the same due occurrences.
      // Only converge when every content file (including attachments) matches.
      const local=await cassetteFiles(record.bytes);
      if (!local.opened.doc.pots.some(p=>p.series?.length)) return {status:'conflict'};
      const head=await cloud.read();
      const payload=d=>d.files.filter(f=>f.path.startsWith('data/'))
        .map(f=>[f.path,f.sha256,f.size]).sort((a,b)=>a[0].localeCompare(b[0]));
      if(!head.directory || JSON.stringify(payload(head.directory))!==JSON.stringify(payload(local.directory)))
        return {status:'conflict'};
      return {status:'sent',record:{bytes:record.bytes,revision:head.revision,operation:null}};
    }
    return { status: 'sent', record: { bytes: record.bytes, revision: result.revision, operation: null } };
  }
  if (!pull) return { status: 'unchanged' };
  const remote = await cloud.read();
  if (!remote.directory || remote.revision === record?.revision) return { status: 'unchanged' };
  const local = record?.bytes ? (await cassetteFiles(record.bytes)).blobs : new Map();
  const { bytes, opened } = await materialize(remote.directory, hash => local.get(hash) ?? cloud.get(hash));
  return { status: 'received', record: { bytes, revision: remote.revision, operation: null }, opened };
}

export async function remoteCassette(cloud) {
  const remote = await cloud.read();
  if (!remote.directory) throw new Error('In der Cloud liegt noch keine Kassette.');
  const { bytes, opened } = await materialize(remote.directory, cloud.get);
  return { bytes, revision: remote.revision, opened };
}

export function createCloud({ url, key, project, storage = localStorage, fetcher = fetch, promptCredential = credentialFor }) {
  const storageKey = `budget.sync.session.${url}`;
  const getSession = () => JSON.parse(storage.getItem(storageKey) ?? 'null');
  const saveSession = (session) => storage.setItem(storageKey, JSON.stringify({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in,
  }));
  async function post(path, data, token) {
    const headers = { apikey: key, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetcher(url + path, {
      method: 'POST', headers, body: JSON.stringify(data), cache: 'no-store', signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      const error = new Error(`Cloud-Anfrage fehlgeschlagen (HTTP ${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return response.status === 204 ? null : response.json();
  }
  async function sessionToken() {
    let session = getSession();
    if (!session) throw new Error('Melde dich für den Abgleich mit deinem Passkey an.');
    if (session.expires_at <= Date.now() / 1000 + 60) {
      try {
        saveSession(await post('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token }));
      } catch (error) {
        if ([400, 401, 403].includes(error.status)) storage.removeItem(storageKey);
        throw error;
      }
      session = getSession();
    }
    return session.access_token;
  }
  async function request(action, value = {}, binary) {
    const token = await sessionToken();
    const endpoint = new URL(url + '/functions/v1/budget-files');
    endpoint.searchParams.set('action', action);
    endpoint.searchParams.set('project', project);
    if (value.hash) endpoint.searchParams.set('hash', value.hash);
    const response = await fetcher(endpoint, {
      method: 'POST', headers: { apikey: key, Authorization: `Bearer ${token}`,
        'Content-Type': binary ? 'application/octet-stream' : 'application/json' },
      body: binary ?? JSON.stringify(value), cache: 'no-store', signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`Dateiabgleich fehlgeschlagen (HTTP ${response.status}).`);
    return action === 'get' ? new Uint8Array(await response.arrayBuffer()) : response.json();
  }
  let enrollment;
  const passkey = (path, data, token) => post('/auth/v1/passkeys/' + path, data, token);
  return {
    async passkeyLogin(bridge) {
      const { challenge_id, options } = await passkey('authentication/options', {});
      optionsFor(options, false);
      const credential = bridge
        ? await bridge.request('passkey', { challenge: options.challenge })
        : await promptCredential(options, false);
      const session = await passkey('authentication/verify', { challenge_id, credential });
      if (!session?.access_token || !session.refresh_token) throw new Error('Keine gültige Sitzung.');
      saveSession(session);
    },
    async beginEnrollment(email, password) {
      // Keep setup credentials out of the regular session and browser storage.
      enrollment = null;
      const session = await post('/auth/v1/token?grant_type=password', { email, password });
      const token = session.access_token;
      if (!token) throw new Error('Die Einrichtung ist nicht möglich.');
      const check = await fetcher(url + '/functions/v1/budget-files?action=head&project=' + encodeURIComponent(project),
        { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: '{}', cache: 'no-store', signal: AbortSignal.timeout(30_000) });
      if (!check.ok) throw new Error('Das Konto hat keine Haushaltsfreigabe.');
      enrollment = { token, options: await passkey('registration/options', {}, token) };
    },
    cancelEnrollment() { enrollment = null; },
    async finishEnrollment() {
      if (!enrollment) throw new Error('Bitte die Einrichtung erneut starten.');
      const { token, options } = enrollment;
      if (!enrollment.registered) {
        const credential = await promptCredential(options.options, true);
        await passkey('registration/verify', { challenge_id: options.challenge_id, credential }, token);
        enrollment.registered = true;
      }
      // Retire the bootstrap password after registration. Never retain its replacement.
      const password = 'Aa7!' + Array.from(crypto.getRandomValues(new Uint8Array(30)), b => b.toString(16).padStart(2, '0')).join('');
      const response = await fetcher(url + '/auth/v1/user', { method: 'PUT', cache: 'no-store',
        headers: { apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }), signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error('Passkey registriert, Startpasswort noch aktiv. Bitte erneut abschliessen.');
      enrollment = null;
      await post('/auth/v1/logout?scope=local', {}, token).catch(() => {});
    },
    async addPasskey() {
      const token = await sessionToken();
      const { challenge_id, options } = await passkey('registration/options', {}, token);
      const credential = await promptCredential(options, true);
      await passkey('registration/verify', { challenge_id, credential }, token);
    },
    signedIn: () => Boolean(getSession()),
    async userId() {
      const token = await sessionToken();
      const response = await fetcher(url + '/auth/v1/user', {
        headers: { apikey: key, Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error('Bitte erneut anmelden.');
      return (await response.json()).id;
    },
    async signOut() {
      const session = getSession();
      storage.removeItem(storageKey);
      if (session) await post('/auth/v1/logout?scope=local', {}, session.access_token);
    },
    read: () => request('head'),
    have: (hashes) => request('have', { hashes }),
    put: (hash, bytes) => request('put', { hash }, bytes),
    get: (hash) => request('get', { hash }),
    commit: (value) => request('commit', value),
    history: () => request('history'),
    revision: (operation) => request('revision', { operation }),
  };
}
