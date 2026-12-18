import {extraScopes} from './expenses.js';
import { Problem, UUID } from './finance.js';

// Supabase Auth validates the *same* bearer first. Only then inspect the signed
// payload, never user_metadata or a caller-supplied project role.
export async function verifyUser(request, base, service, fetcher = fetch) {
  const bearer = request.headers.get('authorization');
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(bearer ?? '')) return null;
  const result = await fetcher(base + '/auth/v1/user', {
    headers: { apikey: service, Authorization: bearer }, redirect: 'error', cache: 'no-store',
  });
  if (!result.ok) return null;
  const { id } = await result.json();
  try {
    const payload = bearer.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload), c => c.charCodeAt(0))));
    if (!UUID.test(id) || claims.sub !== id || claims.iss !== base + '/auth/v1'
        || claims.role !== 'authenticated' || claims.is_anonymous === true
        || !Number.isFinite(claims.exp) || claims.exp <= Date.now()/1000) return null;
    if ('client_id' in claims && (typeof claims.client_id !== 'string' || !claims.client_id)) return null;
    return { actor: id, client: claims.client_id ?? null, audience: claims.aud,
      passkey: Array.isArray(claims.amr) && claims.amr.some(item => item.method === 'passkey') };
  } catch { return null; }
}

export async function personal(request, project, identity, db) {
  const user = await identity(request);
  if (!user) throw new Problem(401, 'unauthorized');
  if (user.client !== null || user.audience !== 'authenticated' || !user.passkey) throw new Problem(403, 'forbidden');
  const actor = user.actor;
  try { await db.call({ actor, project, action: 'authorize', value: {} }); }
  catch { throw new Problem(403, 'forbidden'); }
  return { actor, client: 'personal', project, permissions: ['pots.read','plans.read','plans.create','receipts.add',...extraScopes] };
}
