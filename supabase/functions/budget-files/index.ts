// No external runtime dependency. Deployed with the Budget domain modules.
import { fileService } from '../../../js/server/file-service.js';

const base = Deno.env.get('SUPABASE_URL')!;
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = { apikey: service, Authorization: `Bearer ${service}` };
const cors = { 'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store' };

async function checked(response: Response) {
  if (!response.ok) throw new Error(`Backend ${response.status}`);
  return response;
}
Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: cors });
  try {
    // verify_jwt=false permits modern publishable keys; we explicitly authenticate EACH call.
    const bearer = request.headers.get('Authorization');
    if (!bearer?.startsWith('Bearer ')) return new Response(null, { status: 401, headers: cors });
    const userResponse = await fetch(`${base}/auth/v1/user`, { headers: { apikey: service, Authorization: bearer } });
    if (!userResponse.ok) return new Response(null, { status: 401, headers: cors });
    const { id: actor } = await userResponse.json();
    const url = new URL(request.url);
    const action = url.searchParams.get('action');
    const project = url.searchParams.get('project');
    if (!actor || !/^[0-9a-f-]{36}$/i.test(project ?? '')) throw new Error('Invalid project');
    const db = { async call({ actor, project, action, value }: Record<string, unknown>) {
      const response = await checked(await fetch(`${base}/rest/v1/rpc/budget_file_api`, {
        method: 'POST', headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor, project, action, value }),
      }));
      return response.json();
    } };
    await db.call({ actor, project, action: 'authorize', value: {} });
    const objectURL = (project: string, hash: string) => `${base}/storage/v1/object/budget-files/${project}/${hash}`;
    const storage = {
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
    const value = action === 'put' || action === 'get'
      ? { hash: url.searchParams.get('hash') } : await request.json();
    const body = action === 'put' ? new Uint8Array(await request.arrayBuffer()) : undefined;
    const result = await fileService({ actor, project, action, value, body }, db, storage);
    return result instanceof Uint8Array
      ? new Response(new Uint8Array(result).buffer, { headers: { ...cors, 'Content-Type': 'application/octet-stream' } })
      : Response.json(result, { headers: cors });
  } catch {
    // No database details, paths or membership/existence leaks in client errors.
    return Response.json({ error: 'Zugriff oder geprüfte Verarbeitung nicht möglich.' }, { status: 403, headers: cors });
  }
});
