export class Problem extends Error {
  constructor(status, code) { super(code); this.status = status; }
}
export const requireThat = (ok, code = 'invalid_input', status = 422) => {
  if (!ok) throw new Problem(status, code);
};
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function checkAccess(ctx, permission) {
  requireThat(ctx && UUID.test(ctx.actor) && UUID.test(ctx.project)
    && ctx.permissions.includes(permission), 'forbidden', 403);
}

export const pdfLimit = 8 * 1024 * 1024;
