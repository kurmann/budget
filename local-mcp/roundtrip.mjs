// Exercise the actual stdio service with a fresh throwaway household and the signed helper.
import {spawnSync} from 'node:child_process';
import {mkdtemp, mkdir, rm, symlink} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import {join,resolve} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
const cwd=await mkdtemp(resolve('.local','smoke-'));
const command=process.execPath, args=[resolve('local-mcp/server.mjs')];
async function connect(){
  const client=new Client({name:'roundtrip',version:'1.0.0'});
  await client.connect(new StdioClientTransport({command,args,cwd}));
  return client;
}
try {
  await mkdir(join(cwd,'.local'));
  await symlink(resolve('build'),join(cwd,'build'));
  assert.equal(spawnSync(command,[...args,'--init'],{cwd}).status,0);
  const init={jsonrpc:'2.0',id:'openai-mcp-discover',method:'initialize',params:{
    protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'test',version:'1.0'}}};
  const lines=[init,{jsonrpc:'2.0',method:'notifications/initialized'},init,
    {jsonrpc:'2.0',method:'tools/list',id:0}].map(x=>JSON.stringify(x)).join('\n')+'\n';
  const replay=spawnSync(command,args,{cwd,input:lines,encoding:'utf8'});
  const replies=replay.stdout.trim().split('\n').map(s=>JSON.parse(s));
  assert.equal(replies.filter(r=>r.result?.serverInfo).length,2);
  assert.ok(replies.some(r=>r.result?.tools?.length===5));
  let a=await connect(),b=await connect();
  try {
    const input={date:'2026-12-20',what:'Probe',amountMinor:1234,pot:'pot-ferien'};
    const draft=async c=>(await c.callTool({name:'demo_prepare',arguments:input}))._meta.token;
    const save=(c,token)=>c.callTool({name:'demo_confirm',arguments:{token}});
    const ta=await draft(a),tb=await draft(b);
    assert.ok((await save(b,ta)).isError);
    const results=await Promise.all([save(a,ta),save(b,tb)]);
    assert.equal(results.filter(r=>!r.isError).length,1);
    const [winner,token]=results[0].isError?[b,tb]:[a,ta];
    assert.ok(JSON.parse((await save(winner,token)).content[0].text).saved);
    await a.close();
    a=await connect();
    const result=await a.callTool({name:'demo_expenses',arguments:{}});
    assert.equal(JSON.parse(result.content[0].text).expenses.filter(e=>e.what==='Probe').length,1);
    console.log('Signierter Helfer, doppelte Initialisierung, zwei MCP-Prozesse, genau eine Buchung, Neustart OK');
  } finally {await a.close();await b.close()}
} finally {await rm(cwd,{recursive:true,force:true})}
