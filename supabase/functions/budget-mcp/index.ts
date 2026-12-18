import { chat } from '../../../server/chat.js';
import { base, identity, db, storage, chatSession } from '../_shared/backend.ts';

const project = Deno.env.get('BUDGET_MCP_PROJECT');
const resource = base+'/functions/v1/budget-mcp';
const origin = 'https://finanzen.kurmann.swiss';
Deno.serve(async (req: Request) => {
  const res = req.method==='OPTIONS' ? new Response(null,{status:204})
    : await chat(req,{project,resource,identity,db,storage,session:chatSession});
  if (req.headers.get('origin')===origin) {
    res.headers.set('Access-Control-Allow-Origin',origin);
    res.headers.set('Access-Control-Allow-Headers','authorization,content-type,apikey');
    res.headers.set('Access-Control-Allow-Methods','POST,GET,OPTIONS');
  }
  return res;
});
