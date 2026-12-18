import { api } from '../../../js/server/api.js';
import { personal } from '../../../js/server/access.js';
import { identity, db, storage } from '../_shared/backend.ts';

Deno.serve((request: Request) => api(request, {
  authenticate: (req: Request, project: string) => personal(req, project, identity, db),
  db, storage,
}));
