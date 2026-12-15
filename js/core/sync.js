import { readCassette } from './cassette.js?v=0.4.0';

export const MAX_UPLOAD = 4 * 1024 * 1024;
export const encodeCassette = (bytes) => {
  if (bytes.byteLength > MAX_UPLOAD) throw new Error('Die Kassette überschreitet das Abgleichslimit von 4 MiB.');
  if (bytes.toBase64) return bytes.toBase64();
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
};
const decodeCassette = (value) => Uint8Array.fromBase64
  ? Uint8Array.fromBase64(value)
  : Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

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
    const result = await cloud.write(record);
    if (result.status === 'conflict') return { status: 'conflict' };
    return { status: 'sent', record: { bytes: record.bytes, revision: result.revision, operation: null } };
  }
  if (!pull) return { status: 'unchanged' };
  const remote = await cloud.read();
  if (!remote.cassette || remote.revision === record?.revision) return { status: 'unchanged' };
  const bytes = decodeCassette(remote.cassette);
  const opened = await checkedCassette(bytes);
  return { status: 'received', record: { bytes, revision: remote.revision, operation: null }, opened };
}

export async function remoteCassette(cloud) {
  const remote = await cloud.read();
  if (!remote.cassette) throw new Error('In der Cloud liegt noch keine Kassette.');
  const bytes = decodeCassette(remote.cassette);
  return { bytes, revision: remote.revision, opened: await checkedCassette(bytes) };
}

export function createCloud({ url, key, storage = localStorage, fetcher = fetch }) {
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
  async function rpc(name, params) {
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
    return post(`/rest/v1/rpc/${name}`, params, session.access_token);
  }
  return {
    signedIn: () => Boolean(getSession()),
    requestCode: (email) => post('/auth/v1/otp', { email, create_user: false }),
    async verifyCode(email, token) { saveSession(await post('/auth/v1/verify', { type: 'email', email, token })); },
    async signOut() {
      const session = getSession();
      storage.removeItem(storageKey);
      if (session) await post('/auth/v1/logout?scope=local', {}, session.access_token);
    },
    read: () => rpc('budget_cassette_read', {}),
    write: ({ revision, operation, bytes }) => rpc('budget_cassette_write', {
      expected: revision, operation_id: operation, contents: encodeCassette(bytes),
    }),
  };
}
