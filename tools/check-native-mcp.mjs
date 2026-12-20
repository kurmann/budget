// Smoke-test a packaged CLI with the same example and reader as the Mac GUI.
import {mkdir,mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {buildExample} from '../js/core/example.js';
import {sha256Hex,writeCassette} from '../js/core/cassette.js';
import {cassetteFiles,materialize} from '../js/core/file-revision.js';
import {potBalance} from '../js/core/pots.js';
const command=resolve(process.argv[2]||'build/native/Build/Products/Release/Finanzwerkstatt.app/Contents/Helpers/finanzwerkstatt');
const root=await mkdtemp(join(tmpdir(),'fw-mcp-'));
const {doc,attachments}=await buildExample(sha256Hex);
const args=['mcp','--workspace',root,'--household',doc.id];
const env={PATH:'/usr/bin:/bin'};
const clients=[];
async function connect(write){
  const c=new Client({name:'mac-smoke',version:'1.0.0'});
  clients.push(c);
  await c.connect(new StdioClientTransport({command,args:write?[...args,'--allow-write']:args,env}));
  return c;
}
const call=(client,name,input={})=>client.callTool({name,arguments:input});
function value(r){
  assert.ok(!r.isError,r.content[0].text);
  return JSON.parse(r.content[0].text);
}
const entry={amountMinor:1234,what:'Postkarte Zürich ☀️',pot:'Ferien',date:'20.12.2026'};
const prepare=(client,input=entry)=>call(client,'prepare_expense',input);
const confirm=(client,token)=>call(client,'confirm_expense',{token});
const pointer=join(root,'.finanzwerkstatt','working.json');
const generation=crypto.randomUUID();
const folder=g=>join(root,'Stände',g,'Haushalt.budget');
try{
  const {directory,blobs}=await cassetteFiles(await writeCassette(doc,attachments));
  for(const {path,sha256} of directory.files){
    const dest=join(folder(generation),path);
    await mkdir(resolve(dest,'..'),{recursive:true});
    await writeFile(dest,blobs.get(sha256));
  }
  await mkdir(join(root,'.finanzwerkstatt'));
  await writeFile(pointer,JSON.stringify({id:'working',generation,revision:9,operation:null,directory}));
  const household=spawnSync(command,['household-id',root],{env,encoding:'utf8'});
  assert.equal(household.stdout.trim(),doc.id);
  const wrong=spawnSync(command,[...args.slice(0,-1),'wrong'],{input:'',env});
  assert.notEqual(wrong.status,0);
  const init={jsonrpc:'2.0',id:'discover',method:'initialize',params:{protocolVersion:'2025-06-18'}};
  const repeated=spawnSync(command,args,{input:[init,init].map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',env});
  assert.equal(repeated.status,0,repeated.stderr);
  assert.equal(repeated.stdout.trim().split('\n').filter(s=>JSON.parse(s).result?.serverInfo).length,2);
  const r=await connect(false);
  assert.equal((await r.listTools()).tools.length,3);
  await assert.rejects(prepare(r));
  assert.ok(value(await call(r,'get_budget')).groups.length);
  const balance=async()=>value(await call(r,'list_pots')).pots.find(p=>p.name==='Ferien').balanceMinor;
  assert.equal(await balance(),50000);
  const a=await connect(true),b=await connect(true);
  const {tools}=await a.listTools();
  assert.deepEqual(tools.find(t=>t.name==='confirm_expense')._meta.ui.visibility,['app']);
  const uri=tools.find(t=>t.name==='prepare_expense')._meta.ui.resourceUri;
  const html=(await a.readResource({uri})).contents[0].text;
  for(const extra of [{pot:'Fer'},{date:'31.02.2026'},{amountMinor:0},{amountMinor:1.2},
    {file:{download_url:'http://127.0.0.1/x',file_id:'x'}},{file:{download_url:'https://files.openai.com.invalid/a',file_id:'x'}}]){
    assert.ok((await prepare(a,{...entry,...extra})).isError);
  }
  const first=await prepare(a),stale=await prepare(b);
  assert.equal(value(first).after,48766);
  const token=first._meta.token;
  assert.ok(token&&!JSON.stringify(first.content).includes(token));
  assert.equal(await balance(),50000);
  assert.ok((await confirm(b,token)).isError);
  const handlers={},messages=[],elements={};
  const ctx={parent:{postMessage:m=>messages.push(m)},document:{querySelector:k=>elements[k]??={}},
    window:{},addEventListener:(name,fn)=>handlers[name]=fn,ResizeObserver:class{observe(){}},setTimeout(){}};
  runInNewContext(html.split('<script>')[1].split('</script>')[0],ctx);
  const send=data=>handlers.message({source:ctx.parent,data:{jsonrpc:'2.0',...data}});
  send({method:'ui/notifications/tool-result',params:first});
  assert.equal(elements.h1.textContent,entry.what);
  await elements.button.onclick();await elements.button.onclick();
  assert.equal(messages.filter(m=>m.method==='tools/call').length,1);
  const saved=await a.callTool(messages.at(-1).params);
  send({id:2,result:saved});
  assert.match(elements.button.textContent,/Gespeichert/);
  assert.equal(value(saved).saved,true);
  assert.equal(value(await confirm(a,token)).entryID,value(saved).entryID);
  assert.ok((await confirm(b,stale._meta.token)).isError);
  assert.equal(await balance(),48766);
  const c=await connect(true);
  assert.ok((await prepare(c)).isError);
  const {expenses}=value(await call(c,'search_expenses',{query:'postkarte',month:'2026-12'}));
  assert.equal(expenses.length,1);
  const edit=await prepare(c,{...entry,id:expenses[0].id,kind:'booked',amountMinor:1000});
  assert.equal(value(edit).previous.amountMinor,1234);
  value(await confirm(c,edit._meta.token));
  assert.equal(await balance(),49000);
  assert.ok((await prepare(c)).isError);
  const plan=await prepare(c,{...entry,date:undefined,month:'2027-02'});
  value(await confirm(c,plan._meta.token));
  assert.equal(await balance(),49000);
  const record=JSON.parse(await readFile(pointer,'utf8'));
  assert.equal(record.revision,9);
  assert.ok(record.operation);
  const bag=folder(record.generation);
  const files=new Map(record.directory.files.map(f=>[f.sha256,f.path]));
  const {opened}=await materialize(record.directory,h=>readFile(join(bag,files.get(h))));
  assert.equal(potBalance(opened.doc,'pot-ferien'),49000);
  assert.equal(opened.attachments.size,attachments.size);
  assert.ok(opened.doc.plan.some(p=>p.what===entry.what));
  assert.equal(spawnSync(command,['check',bag],{env}).status,0);
  console.log('Mac MCP OK · stdio, isolation, budget, preview, click, concurrency, restart, edit, plan, BagIt');
}finally{
  for(const c of clients)await c.close();
  await rm(root,{recursive:true,force:true});
}
