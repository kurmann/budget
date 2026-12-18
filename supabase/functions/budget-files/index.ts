// No external runtime dependency. Deployed with the Budget domain modules.
import { fileService } from '../../../js/server/file-service.js';

import { personal } from '../../../js/server/access.js';
import { Problem, UUID } from '../../../js/server/finance.js';
import { identity, db, storage } from '../_shared/backend.ts';
const cors = { 'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store' };

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: cors });
  try {
    const url = new URL(request.url);
    const action = url.searchParams.get('action');
    const project = url.searchParams.get('project');
    if (!project || !UUID.test(project)) throw new Error('Invalid project');
    const { actor } = await personal(request, project, identity, db);
    const value = action === 'put' || action === 'get'
      ? { hash: url.searchParams.get('hash') } : await request.json();
    const body = action === 'put' ? new Uint8Array(await request.arrayBuffer()) : undefined;
    const result = await fileService({ actor, project, action, value, body }, db, storage);
    return result instanceof Uint8Array
      ? new Response(new Uint8Array(result).buffer, { headers: { ...cors, 'Content-Type': 'application/octet-stream' } })
      : Response.json(result, { headers: cors });
  } catch (error) {
    if (error instanceof Problem && error.status === 401) return new Response(null, { status: 401, headers: cors });
    // No database details, paths or membership/existence leaks in client errors.
    return Response.json({ error: 'Zugriff oder geprüfte Verarbeitung nicht möglich.' }, { status: 403, headers: cors });
  }
});
