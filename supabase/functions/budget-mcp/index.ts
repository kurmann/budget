// Not enabled by default. Requires resource-bound OAuth and finance-grants.sql.
import { mcp } from '../../../server/mcp.js';
import { identity, db, storage, grants } from '../_shared/backend.ts';

const project = Deno.env.get('BUDGET_MCP_PROJECT');
const resource = Deno.env.get('BUDGET_MCP_RESOURCE');
Deno.serve((request: Request) => mcp(request, {identity, grants, db, storage, project, resource}));
