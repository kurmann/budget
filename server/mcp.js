import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { finance, UUID, Problem } from '../js/server/finance.js';
import { bounded, response } from '../js/server/api.js';

const schema = (properties = {}) => ({ type:'object', properties, required:Object.keys(properties), additionalProperties:false });
const string = {type:'string'};
const positive = {type:'integer',minimum:1};
const tools = [
  ['pots.read','list_pots','Töpfe und gebuchte Salden in Rappen mit Projektrevision lesen.',schema()],
  ['plans.read','list_plans','Geplante Ausgaben mit Projektrevision lesen.',schema()],
  ['plans.create','plan_purchase','Eine offene Anschaffung einplanen. Keine Buchung. Für Wiederholungen dieselbe UUID verwenden.',
    schema({pot:string, month:string, what:string, currency:{type:'string',enum:['CHF']}, amountMinor:positive,
      expectedRevision:positive, requestId:{type:'string',format:'uuid'}})],
].map(([permission,name,description,inputSchema])=>({permission,definition:{name,description,inputSchema,
  annotations:{readOnlyHint:permission!=='plans.create', destructiveHint:false, idempotentHint:true, openWorldHint:false}}}));

function reply(value, isError=false) {
  return {content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value,isError};
}

// Stateless. Project and audience are supplied exclusively by the host.
export async function mcp(request,{identity,grants,db,storage,project,resource}) {
  try {
    if (!UUID.test(project) || !resource || new URL(resource).protocol!=='https:') return response({},503);
    if (request.method!=='POST') return response({},405);
    const origin = request.headers.get('origin');
    if (origin && origin!==new URL(resource).origin && origin!=='https://finanzen.kurmann.swiss') return response({},403);
    const user = await identity(request);
    if (!user?.client || user.audience!==resource || !UUID.test(user.actor)) return response({},401);
    const {actor,client}=user;
    const permissions=await grants(actor,project,client);
    if (!permissions.length) return response({},403);
    const allowed=tools.filter(tool=>permissions.includes(tool.permission));
    const app=finance({actor,client:'oauth:'+client,project,permissions},db,storage);
    const server=new Server({name:'finanzwerkstatt',version:'0.1.0'},{capabilities:{tools:{}}});
    server.setRequestHandler(ListToolsRequestSchema,()=>({tools:allowed.map(t=>t.definition)}));
    server.setRequestHandler(CallToolRequestSchema,async ({params})=>{
      const tool=allowed.find(t=>t.definition.name===params.name);
      if (!tool) return reply({error:'forbidden'},true);
      const args=params.arguments??{};
      const fields=tool.definition.inputSchema.required;
      if (Object.keys(args).length!==fields.length || fields.some(k=>!Object.hasOwn(args,k)))
        return reply({error:'invalid_input'},true);
      try {
        if (params.name==='list_pots') return reply(await app.pots());
        if (params.name==='list_plans') return reply(await app.plans());
        const {requestId:key,expectedRevision:expected,...plan}=args;
        const result=await app.plan(plan,{key,expected});
        return reply(result,result.status!=='saved');
      } catch (err) {
        return reply({error:err instanceof Problem?err.message:'processing_failed'},true);
      }
    });
    const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
    await server.connect(transport);
    try {
      const body=await bounded(request,32768);
      const result=await transport.handleRequest(new Request(request.url,{method:'POST',headers:request.headers,body}));
      result.headers.set('Cache-Control','no-store');
      return result;
    } finally { await server.close(); }
  } catch (err) {
    return err instanceof Problem ? response({error:err.message},err.status) : response({},500);
  }
}
