import {ORIGIN} from '../js/core/passkeys.js';
import {fileSchema,downloadReceipt} from './receipts.js';
import {permission} from '../js/server/expenses.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { finance, UUID, Problem } from '../js/server/finance.js';
import { bounded, response } from '../js/server/api.js';

const schema = (properties = {}) => ({ type:'object', properties, required:Object.keys(properties), additionalProperties:false });
const string = {type:'string'};
const positive = {type:'integer',minimum:1};
const tools = [
  ['series.read','list_series','Serien und offene Termine bis zwölf Monate im Voraus. on bezeichnet den ursprünglichen Termin, date die Fälligkeit.',schema()],
  ['budget.read','get_budget','Gesamtbudget und Einnahmen nach Rhythmus, mit Gruppen und Beträgen in Rappen.',schema()],
  ['statements.read','list_statements','Abrechnungen, Journalreferenzen, Sparlücken und Rückführungen in Rappen lesen.',schema()],
  ['pots.read','list_pots','Töpfe und gebuchte Salden in Rappen mit Projektrevision lesen.',schema()],
  ['plans.read','list_plans','Geplante Ausgaben mit Projektrevision lesen.',schema()],
  ['plans.create','plan_purchase','Kompatibilität mit plan_expense. Eine offene Ausgabe einplanen. Keine Buchung. Für Wiederholungen dieselbe UUID verwenden.',
    schema({pot:string, month:string, what:string, currency:{type:'string',enum:['CHF']}, amountMinor:positive,
      expectedRevision:positive, requestId:{type:'string',format:'uuid'}})],
].map(([permission,name,description,inputSchema])=>({permission,definition:{name,description,inputSchema,
  annotations:{readOnlyHint:permission!=='plans.create', destructiveHint:false, idempotentHint:true, openWorldHint:false}}}));

const fileFields={file:fileSchema};
const ids={kind:{type:'string',enum:['planned','booked']},id:string};
const amounts={pot:string,what:string,amountMinor:positive};
const details={area:string,note:string};
const dates={month:string,date:string};
const confirmation={confirm:{type:'boolean',const:true}};
const mutation=(action,name,description,required,optional={},destructive=false)=>{
  const common={expectedRevision:positive,requestId:{type:'string',format:'uuid'}};
  const inputSchema=schema({...required,...common});
  Object.assign(inputSchema.properties,optional);
  return {action,permission:permission(action),definition:{name,description:description+
    ' CHF in Rappen. Bei Wiederholung dieselbe requestId und Revision verwenden.',
    inputSchema,annotations:{readOnlyHint:false,destructiveHint:destructive,idempotentHint:true,openWorldHint:false},
    ...('file' in inputSchema.properties?{_meta:{'openai/fileParams':['file']}}:{})}};
};
const money={type:'integer',minimum:0};
const nullable={...money,type:['integer','null']};
const mode={type:'string',enum:['auto','review']};
const seriesKey={pot:string,id:string,...confirmation};
const occurrence={...seriesKey,on:string};
tools.push(
  mutation('createSeries','create_series','Serie nach Bestätigung anlegen. start und optional until JJJJ-MM-TT inklusive, every 1–365, week ab Startwochentag. auto bucht bei geöffneter App auch rückwirkend, review nach Bestätigung.',
    {...amounts,direction:{type:'string',enum:['in','out']},start:string,unit:{type:'string',enum:['once','day','week','month']},every:positive,mode,...confirmation},{until:string},true),
  mutation('updateSeries','update_series','Originaltermin on angeben. Einzeltermin mit date und Betrag ändern. Für alle offenen (all) oder ab Termin (following) scope, mode und Betrag angeben, date weglassen. Vorher bestätigen.',
    {...occurrence,amountMinor:positive},{date:string,scope:{type:'string',enum:['all','following']},mode},true),
  mutation('skipSeries','skip_series_occurrence','Offenen Originaltermin on nach Bestätigung auslassen.',occurrence,{},true),
  mutation('bookSeries','book_series_occurrence','Fälligen Termin on nach Bestätigung ins Journal buchen.',occurrence,{},true),
  mutation('endSeries','end_series','Serie nach Bestätigung bis einschliesslich until führen. Spätere offene Termine entfallen. Gebuchte bleiben bestehen.',{...seriesKey,until:string},{},true),
  mutation('budgetItem','save_budget_item','Budgetposten anlegen oder mit id ersetzen und gruppieren. Nur nach Bestätigung.',
    {name:string,group:string,amountMinor:money,rhythm:{type:'string',enum:['week','month','year']},...confirmation},{id:string},true),
  mutation('archive','set_pot_archived','Topf archivieren oder reaktivieren. Zuvor Saldo und offene Planungen nennen und bestätigen lassen.',
    {id:string,archived:{type:'boolean'},...confirmation},{},true),
  mutation('statement','save_statement','Abrechnung anlegen oder mit id aktualisieren. entries ersetzt direkte Journal-IDs. Optional parent (null löst), plans und documents ersetzen direkte Zuordnungen. Nur nach Bestätigung. returned null bei unklarer Rückführung.',
    {title:string,pot:string,entries:{type:'array',items:string},target:nullable,saved:money,advanced:money,returned:nullable,
      closed:{type:'boolean'},hidden:{type:'boolean'},...confirmation},{id:string,parent:{type:['string','null']},plans:{type:'array',items:string},documents:{type:'array',items:string}},true),
  mutation('copyStatement','copy_statement_to_plan','Ausgewählte Ausgaben als offene Planung mit Unterabrechnungen kopieren. selected enthält journal/ID oder plan/ID. Ohne Belege. Monat JJJJ-MM. Vorher bestätigen.',
    {id:string,title:string,month:string,selected:{type:'array',items:string},...confirmation}),
  {permission:'expenses.read',definition:{name:'list_expenses',description:'Geplante und gebuchte Ausgaben aller Töpfe mit IDs und Revision lesen. Belegverweise nur mit Belegrecht.',
    inputSchema:schema(),annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}}},
  mutation('plan','plan_expense','Ausgabe im Monat JJJJ-MM einplanen, ohne Saldoänderung.',
    {...amounts,month:string,currency:{type:'string',enum:['CHF']}},{...details,open:{type:'boolean'},...fileFields}),
  mutation('record','record_expense','Bereits bezahlte Ausgabe zum Datum JJJJ-MM-TT im Journal erfassen. Bei vorhandener Planung pay_expense verwenden.',
    {...amounts,date:string},{...details,...fileFields}),
  mutation('edit','edit_expense','Eine Ausgabe ändern. Nur Änderungen angeben. month und open für Planung, date für Buchung.',
    ids,{...amounts,...details,...dates,open:{type:'boolean'},...fileFields},true),
  mutation('pay','pay_expense','Planung einmalig mitsamt Belegen ins Journal übernehmen. Datum JJJJ-MM-TT.',
    {id:string,date:string},{amountMinor:positive,...fileFields}),
  mutation('delete','delete_expense','Ausgabe nach ausdrücklicher Bestätigung löschen. Bei Buchungen ändert sich der Saldo.',
    {...ids,...confirmation},{},true),
  mutation('attach','attach_receipt','PDF, PNG oder JPEG bis 8 MiB anhängen. Mit replaceHash einen Beleg ersetzen.',
    {...ids,...fileFields},{replaceHash:string},true),
  mutation('detach','remove_receipt','Nach Bestätigung einen Beleg anhand sha256 von einer Ausgabe lösen.',
    {...ids,receiptHash:string,...confirmation},{},true)
);

// Keep discovery stable across grants. Only the authenticated invocation may access data.
const baseScopes=['pots.read','plans.read'];
function requiredScopes(tool,file=false) {
  const scopes=new Set([tool.permission]);
  if (tool.permission.endsWith('.write')) scopes.add(tool.permission.replace('.write','.read'));
  if (tool.permission==='expenses.delete') scopes.add('expenses.read');
  if (tool.action==='copyStatement') {
    scopes.add('expenses.read');
    scopes.add('plans.create');
  }
  if (file) scopes.add('receipts.manage');
  if (scopes.has('receipts.manage')) scopes.add('expenses.read');
  return [...scopes];
}

const catalog=tools.map(tool=>{
  const scopes=[...new Set([...baseScopes,...requiredScopes(tool)])];
  const securitySchemes=[{type:'oauth2',scopes}];
  return {...tool.definition,securitySchemes,_meta:{...tool.definition._meta,securitySchemes}};
});

function requestConsent(permissions,required) {
  // Approval replaces this client's grant. Offer the existing rights again for explicit selection.
  const scopes=[...new Set([...baseScopes,...permissions,...required])].join(' ');
  const challenge=`Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp", error="insufficient_scope", error_description="Additional permission required", scope="${scopes}"`;
  return {isError:true,content:[{type:'text',text:'Bitte benötigte Rechte und bisher gewünschte Freigaben mit Passkey bestätigen. Es wurde nichts ausgeführt.'}],
    _meta:{'mcp/www_authenticate':[challenge]}};
}

function reply(value, isError=false) {
  return {content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value,isError};
}

// Stateless. Project and audience are supplied exclusively by the host.
export async function mcp(request,{identity,grants,db,storage,project,resource,fetchFile}) {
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
    const app=finance({actor,client:'oauth:'+client,project,permissions},db,storage);
    const server=new Server({name:'finanzwerkstatt',version:'0.6.0'},{capabilities:{tools:{}}});
    server.setRequestHandler(ListToolsRequestSchema,()=>({tools:catalog}));
    server.setRequestHandler(CallToolRequestSchema,async ({params})=>{
      const tool=tools.find(t=>t.definition.name===params.name);
      if (!tool) return reply({error:'forbidden'},true);
      const args=params.arguments??{};
      const fields=tool.definition.inputSchema.required;
      if (Object.keys(args).some(k=>!Object.hasOwn(tool.definition.inputSchema.properties,k)) || fields.some(k=>!Object.hasOwn(args,k)))
        return reply({error:'invalid_input'},true);
      const required=requiredScopes(tool,Object.hasOwn(args,'file'));
      if (!required.every(scope=>permissions.includes(scope))) return requestConsent(permissions,required);
      try {
        if (params.name==='list_series') return reply(await app.series());
        if (params.name==='get_budget') return reply(await app.budget());
        if (params.name==='list_statements') return reply(await app.statements());
        if (params.name==='list_pots') return reply(await app.pots());
        if (params.name==='list_plans') return reply(await app.plans());
        if (params.name==='list_expenses') return reply(await app.expenses());
        const {requestId:key,expectedRevision:expected,file,...plan}=args;
        if (tool.action) {
          if (Object.hasOwn(args,"file") && !file) return reply({error:"invalid_file"},true);
          const receipt=file?await downloadReceipt(file,fetchFile):undefined;
          const result=await app.expense({...plan,action:tool.action,currency:plan.currency??'CHF',
            ...(tool.action==='pay'?{kind:'planned'}:{})},{key,expected,receipt});
          return reply(result,result.status!=='saved');
        }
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
