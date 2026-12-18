export const base = Deno.env.get('SUPABASE_URL')!;
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = { apikey: service, Authorization: `Bearer ${service}` };
async function checked(response: Response) {
  if (!response.ok) throw new Error(`Backend ${response.status}`);
  return response;
}
export const db = { async call({ actor, project, action, value }: Record<string, unknown>) {
  const response = await checked(await fetch(`${base}/rest/v1/rpc/budget_file_api`, {
    method: 'POST', headers: { ...admin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ actor, project, action, value }),
  }));
  return response.json();
} };
const objectURL = (project: string, hash: string) => `${base}/storage/v1/object/budget-files/${project}/${hash}`;
export const storage = {
  async get(project: string, hash: string) {
    return new Uint8Array(await (await checked(await fetch(objectURL(project, hash), { headers: admin }))).arrayBuffer());
  },
  async put(project: string, hash: string, bytes: Uint8Array) {
    const response = await fetch(objectURL(project, hash), { method: 'POST',
      headers: { ...admin, 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' }, body: new Uint8Array(bytes).buffer });
    // Storage returns 400 ResourceAlreadyExists or 409; read-back verifies the pre-existing contents.
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (response.status !== 409 && error.error !== 'Duplicate' && error.code !== 'Duplicate'
        && error.statusCode !== '409') throw new Error('Storage upload failed');
    }
  },
};

import { verifyUser } from '../../../js/server/access.js';
export const identity = (request: Request) => verifyUser(request, base, service);

export async function grants(actor: string, project: string, client: string) {
  const response = await checked(await fetch(`${base}/rest/v1/rpc/budget_grants`, {
    method: 'POST', headers: { ...admin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ actor, project, client }),
  }));
  return await response.json() as string[];
}

export async function chatSession(op: string,args: Record<string, unknown>) {
  const response = await checked(await fetch(base+'/rest/v1/rpc/budget_chat', {
    method:'POST',headers:{...admin,'Content-Type':'application/json'},body:JSON.stringify({op,args}),
  }));
  return response.json();
}
