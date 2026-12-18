import { readCassette } from './cassette.js?v=0.4.0';

import { materialize, uploadRevision } from './file-revision.js?v=0.4.0';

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
    if (result.status === 'conflict') return { status: 'conflict' };
    return { status: 'sent', record: { bytes: record.bytes, revision: result.revision, operation: null } };
  }
  if (!pull) return { status: 'unchanged' };
  const remote = await cloud.read();
  if (!remote.directory || remote.revision === record?.revision) return { status: 'unchanged' };
  const { bytes, opened } = await materialize(remote.directory, cloud.get);
  return { status: 'received', record: { bytes, revision: remote.revision, operation: null }, opened };
}

export async function remoteCassette(cloud) {
  const remote = await cloud.read();
  if (!remote.directory) throw new Error('In der Cloud liegt noch keine Kassette.');
  const { bytes, opened } = await materialize(remote.directory, cloud.get);
  return { bytes, revision: remote.revision, opened };
}

export function createCloud({ url, key, project, storage = localStorage, fetcher = fetch }) {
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
    if (!session) throw new Error('Melde dich für den Abgleich mit deiner E-Mail-Adresse an.');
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
  return {
    signedIn: () => Boolean(getSession()),
    async userId() {
      const token = await sessionToken();
      const response = await fetcher(url + '/auth/v1/user', {
        headers: { apikey: key, Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error('Bitte erneut anmelden.');
      return (await response.json()).id;
    },
    requestCode: (email) => post('/auth/v1/otp', { email, create_user: false }),
    async verifyCode(email, token) { saveSession(await post('/auth/v1/verify', { type: 'email', email, token })); },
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
