import {Server} from '@modelcontextprotocol/sdk/server/index.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {ListToolsRequestSchema, CallToolRequestSchema, ListResourcesRequestSchema,
  ReadResourceRequestSchema, ListResourceTemplatesRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {household, PreviewError} from './household.mjs';

process.umask(0o077);
const demo = household(resolve('build/native/Build/Products/Debug/Finanzwerkstatt.app/Contents/Helpers/finanzwerkstatt'),
  resolve('.local'));
if (process.argv[2] === '--init') {
  await demo.init();
  process.exit(0);
}
await demo.run('demo_pots');
const server = new Server({name:'kurmann-finanztest',version:'0.1.0'},{capabilities:{resources:{},tools:{}}});
const uri = 'ui://finanztest/v1/vorschlag.html';
const resource = {uri,name:'Familientest',mimeType:'text/html;profile=mcp-app'};
const html = await readFile(new URL('./preview.html',import.meta.url),'utf8');
const schema = (properties={},required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const tool = (name,description,inputSchema=schema(),_meta={})=>({name,description,inputSchema,_meta,
  annotations:{readOnlyHint:name!=='demo_confirm',destructiveHint:false,idempotentHint:name!=='demo_prepare',openWorldHint:false}});
const tools = [
  tool('demo_pots','Familientest. Lokale Beispieltöpfe und Salden in Rappen lesen.'),
  tool('demo_budget','Familientest. Beispielbudget und Einnahmen pro Woche, Monat und Jahr in Rappen.'),
  tool('demo_expenses','Familientest. Gebuchte und geplante Beispielausgaben in Rappen lesen.'),
  tool('demo_prepare','Testausgabe als Karte vorschlagen. Noch nicht gespeichert. Datum für Buchung ODER Monat für Planung. Bei unklarem Topf nachfragen. Nur die Person kann auf der Karte bestätigen.',schema({
    pot:{type:'string',description:'ID aus demo_pots oder eindeutiger Topfname, etwa Ferien'},what:{type:'string',maxLength:200},amountMinor:{type:'integer',description:'CHF in Rappen, z. B. 1234 für CHF 12.34',minimum:1,maximum:100000000},
    date:{type:'string',description:'JJJJ-MM-TT'},month:{type:'string',description:'JJJJ-MM'}
  },['pot','what','amountMinor']),{ui:{resourceUri:uri},'openai/outputTemplate':uri}),
  tool('demo_confirm','Nur per Klick den unveränderten Testvorschlag speichern.',schema({token:{type:'string'}}),
    {ui:{visibility:['app']},'openai/visibility':'private','openai/widgetAccessible':true})
];
server.setRequestHandler(ListToolsRequestSchema,()=>({tools}));
server.setRequestHandler(ListResourcesRequestSchema,()=>({resources:[resource]}));
server.setRequestHandler(ListResourceTemplatesRequestSchema,()=>({resourceTemplates:[]}));
server.setRequestHandler(ReadResourceRequestSchema,({params})=>{
  if(params.uri!==uri) throw new Error('Unbekannte Karte.');
  return {contents:[{...resource,text:html}]};
});
const message = text=>({content:[{type:'text',text}]});
server.setRequestHandler(CallToolRequestSchema,async({params:{name,arguments:a={}}})=>{
  const spec = tools.find(t=>t.name===name)?.inputSchema;
  if(!spec || spec.required.some(k=>!Object.hasOwn(a,k)) || Object.keys(a).some(k=>!Object.hasOwn(spec.properties,k)) ||
    (name==='demo_prepare' && (('date' in a)===('month' in a) || typeof (a.date??a.month)!=='string' ||
      !Number.isSafeInteger(a.amountMinor) || a.amountMinor<1 || a.amountMinor>100000000 || typeof a.pot!=='string'))) {
    return {...message('Felder prüfen. Genau ein Buchungsdatum oder ein Planmonat ist erforderlich.'),isError:true};
  }
  try {
    const data = await demo.run(name,a);
    if(name==='demo_prepare') return {...message(JSON.stringify(data.preview)),_meta:data};
    return message(JSON.stringify(data));
  } catch(error) {
    const reason = error instanceof PreviewError || ['Stand geändert.', 'Vorschlag abgelaufen.', 'Speicherfehler'].some(s=>error.message.startsWith(s))
      ? error.message : 'Testkassette oder Eingabe ungültig. Keine Bestätigung möglich.';
    return {...message(reason),isError:true};
  }
});
await server.connect(new StdioServerTransport());
