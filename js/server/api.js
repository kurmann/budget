import { finance, Problem, requireThat, checkAccess, pdfLimit, UUID } from './finance.js';

export const response = (data, status = 200) => Response.json(data, { status, headers: {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  ...(status === 401 ? { 'WWW-Authenticate': 'Bearer' } : {}),
} });

export async function bounded(request, limit) {
  requireThat(Number(request.headers.get('content-length') ?? 0) <= limit, 'too_large', 413);
  const reader = request.body?.getReader();
  requireThat(reader, 'missing_body', 400);
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.byteLength) > limit) {
      await reader.cancel();
      throw new Problem(413, 'too_large');
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

async function parse(request,field) {
  const type = request.headers.get('content-type') ?? '';
  const multipart = /^multipart\/form-data;/i.test(type);
  requireThat(multipart || /^application\/json(?:;|$)/i.test(type), 'unsupported_type', 415);
  const bytes = await bounded(request, multipart ? pdfLimit + 32768 : 16384);
  try {
    if (!multipart) return { input: JSON.parse(new TextDecoder().decode(bytes)) };
    const form = await new Response(bytes, { headers: { 'content-type': type } }).formData();
    const pdf = form.get('receipt');
    requireThat([...form.keys()].length === 2 && pdf instanceof Blob && (field==='expense' || pdf.type === 'application/pdf')
      && typeof form.get(field) === 'string' && form.get(field).length <= 16384);
    return { input: JSON.parse(form.get(field)), receipt: { name: pdf.name, bytes: new Uint8Array(await pdf.arrayBuffer()) } };
  } catch { throw new Problem(400, 'malformed_body'); }
}

export async function api(request, { authenticate, db, storage }) {
  try {
    const path = new URL(request.url).pathname;
    const match = /^\/(?:functions\/v1\/)?(?:budget-api|api)\/v1\/projects\/([^/]+)\/(pots|plans|expenses|budget|statements|series)$/.exec(path);
    requireThat(match && UUID.test(match[1]), 'not_found', 404);
    const [, project, resource] = match;
    const ctx = await authenticate(request, project);
    requireThat(ctx?.project === project, 'unauthorized', 401);
    const service = finance(ctx, db, storage);
    if (request.method === 'GET') {
      const result = await service[resource]();
      const res = response(result);
      res.headers.set('ETag', '"'+result.revision+'"');
      return res;
    }
    requireThat(request.method === 'POST' && resource !== 'pots', 'method_not_allowed', 405);
    if (resource==='plans') checkAccess(ctx, 'plans.create');
    const condition = /^"([1-9]\d*)"$/.exec(request.headers.get('if-match') ?? '');
    requireThat(condition, 'if_match_required', 428);
    const { input, receipt } = await parse(request,resource==='plans'?'plan':'expense');
    if(resource!=='plans') {
      const target=typeof input?.action==='string' && input.action.endsWith('Series')?'series':input?.action==='budgetItem'?'budget':['statement','copyStatement','archive'].includes(input?.action)?'statements':'expenses';
      requireThat(resource===target,'wrong_resource');
    }
    const result = await service[resource==='plans'?'plan':'expense'](input, { expected: Number(condition[1]),
      key: request.headers.get('idempotency-key'), receipt });
    return response(result, result.status === 'saved' ? 201 : 409);
  } catch (error) {
    if (error instanceof Problem) return response({ error: error.message }, error.status);
    return response({ error: 'processing_failed' }, 500);
  }
}
