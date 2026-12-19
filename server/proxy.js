// Standalone Pages Worker. Both origins are fixed at build time.
const app = '__APP_ORIGIN__';
const backend = '__BACKEND_ORIGIN__';
const discovery = '/.well-known/oauth-protected-resource';
const privateHeaders = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const fail = (status,error,headers={}) => Response.json({error},{status,headers:{...privateHeaders,...headers}});

function select(headers, names) {
  const result = new Headers();
  for (const name of names) if (headers.has(name)) result.set(name,headers.get(name));
  return result;
}

async function oauthBody(request, path, resource, upstream) {
  const type = request.headers.get('content-type')?.split(';')[0];
  const token = path === '/mcp/token';
  if (type !== (token ? 'application/x-www-form-urlencoded' : 'application/json'))
    return fail(400,'invalid_request');
  const reader = request.body?.getReader();
  if (!reader) return fail(400,'invalid_request');
  const buffer = new Uint8Array(8192);
  let offset = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    if (offset + value.length > buffer.length) {
      await reader.cancel();
      return fail(413,'too_large');
    }
    buffer.set(value,offset);
    offset += value.length;
  }
  const text = new TextDecoder().decode(buffer.subarray(0,offset));
  if (token) {
    const form = new URLSearchParams(text);
    if (form.has('resource') && (form.getAll('resource').length !== 1 || form.get('resource') !== resource))
      return fail(400,'invalid_target');
    form.set('resource',upstream);
    return form.toString();
  }
  const data = JSON.parse(text);
  if (data?.resource !== resource) return fail(400,'invalid_target');
  return JSON.stringify({...data,resource:upstream});
}

export async function proxy(request, origin, base, send=fetch) {
  const url = new URL(request.url);
  if (url.origin !== origin) return fail(403,'forbidden');
  const path = url.pathname;
  const resource = origin+'/mcp';
  const root = base+'/functions/v1/budget-mcp';
  const metadata = [discovery,discovery+'/mcp','/mcp/metadata'].includes(path);
  const mcp = path === '/mcp' || path === '/mcp/';
  const api = /^\/api\/v1\/projects\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/(pots|plans|expenses|budget|statements|series)$/i.exec(path);
  if (!metadata && !mcp && !api && !['/mcp/register','/mcp/token','/mcp/approve','/mcp/revoke'].includes(path))
    return fail(404,'not_found');
  const caller = request.headers.get('origin');
  if (!metadata && caller !== null && caller !== origin) return fail(403,'forbidden');
  const methods = metadata ? ['GET'] : !api ? ['POST'] : api[1]!=='pots' ? ['GET','POST'] : ['GET'];
  if (!methods.includes(request.method)) return fail(405,'method_not_allowed',{Allow:methods.join(', ')});
  const target = api ? base+'/functions/v1/budget-api'+path.slice(4) :
    root+(metadata ? '/metadata' : mcp ? '' : path.slice(4));
  const headers = metadata ? new Headers() : select(request.headers,[
    'authorization','origin','accept','content-type','if-match','idempotency-key',
    'mcp-protocol-version','mcp-session-id','last-event-id'
  ]);
  let body = request.body;
  if (path === '/mcp/token' || path === '/mcp/approve') {
    try { body = await oauthBody(request,path,resource,root); }
    catch { return fail(400,'invalid_request'); }
    if (body instanceof Response) return body;
  }
  try {
    const res = await send(target,{method:request.method,headers,body,redirect:'manual',cache:'no-store'});
    if (res.status >= 300 && res.status < 400) return fail(502,'unexpected_redirect');
    if (metadata) {
      if (!res.ok) return fail(502,'discovery_failed');
      const info = await res.json();
      if (info.resource !== root || !info.authorization_servers?.includes(origin)) return fail(502,'invalid_metadata');
      return Response.json({...info,resource,authorization_servers:[origin]},
        {headers:{...privateHeaders,'Access-Control-Allow-Origin':'*'}});
    }
    const out = select(res.headers,['content-type','etag','allow','retry-after','www-authenticate',
      'mcp-session-id','mcp-protocol-version']);
    for (const [name,value] of Object.entries(privateHeaders)) out.set(name,value);
    if (mcp && res.status === 401)
      out.set('WWW-Authenticate','Bearer resource_metadata="'+origin+discovery+'/mcp"');
    return new Response(res.body,{status:res.status,headers:out});
  } catch { return fail(502,'upstream_unavailable'); }
}

export default {
  fetch(request,env) {
    if (!/^\/(api|mcp|\.well-known\/oauth-protected-resource)(\/|$)/.test(new URL(request.url).pathname))
      return env.ASSETS.fetch(request);
    return proxy(request,app,backend);
  }
};
