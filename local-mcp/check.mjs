import {strict as assert} from 'node:assert';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {runInNewContext} from 'node:vm';
import {household,lifetime} from './household.mjs';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

const root=await mkdtemp(join(resolve('.local'),'fw-demo-'));
try {
  let now=0;
  const helper=resolve('.build/debug/finanzwerkstatt');
  const h=household(helper,root,()=>now);
  await h.init();
  await assert.rejects(h.init());
  const args={date:'2026-12-20',what:'Test <Foto>',amountMinor:1234,pot:'pot-ferien'};
  const balance=async()=> (await h.run('demo_pots')).pots.find(p=>p.id===args.pot).balance;
  const before=await balance();
  for(const invalid of [{pot:'x'},{amountMinor:-1},{date:'2026-02-30'}])
    await assert.rejects(h.run('demo_prepare',{...args,...invalid}));
  const p=await h.run('demo_prepare',args);
  const stale=await h.run('demo_prepare',args);
  assert.equal(await balance(),before);
  await assert.rejects(h.run('demo_confirm',{token:'unknown'}));
  const confirm=()=>h.run('demo_confirm',{token:p.token});
  const first=await confirm();
  assert.equal(first.saved,true);
  assert.deepEqual(await confirm(),first);
  assert.equal(await balance(),before-1234);
  await assert.rejects(h.run('demo_confirm',stale),/geändert/);
  const plan=await h.run('demo_prepare',{...args,date:undefined,month:'2027-02'});
  await h.run('demo_confirm',plan);
  assert.equal(await balance(),before-1234);
  const reopened=household(helper,root);
  const rows=(await reopened.run('demo_expenses')).expenses.filter(r=>r.what===args.what);
  assert.deepEqual(rows.map(r=>r.kind),['planned','booked']);
  const expired=await h.run('demo_prepare',args);
  now+=lifetime;
  await assert.rejects(h.run('demo_confirm',expired),/abgelaufen/);
  console.log('Isolierte Kassette, Vorschau, Buchung, Planung, Neustart, Doppelklick, Konflikt und Ablauf OK');

  const client=new Client({name:'smoke',version:'1.0.0'});
  await client.connect(new StdioClientTransport({command:resolve('local-mcp/server')}));
  try {
    const {tools}=await client.listTools();
    assert.equal(tools.length,5);
    assert.deepEqual(tools.find(t=>t.name==='demo_confirm')._meta.ui.visibility,['app']);
    for(const t of ['demo_budget','demo_expenses','demo_pots']){
      const result=await client.callTool({name:t,arguments:{}});
      assert.equal(JSON.parse(result.content[0].text).test,true);
    }
    const prep=arguments_=>client.callTool({name:'demo_prepare',arguments:arguments_});
    assert.ok((await prep({...args,month:'2027-01'})).isError);
    const bad=await prep({...args,pot:'Fer'});
    assert.ok(bad.isError);
    assert.match(bad.content[0].text,/demo_pots/);
    assert.match((await prep({...args,date:'31.02.2026'})).content[0].text,/Buchungsdatum/);
    const result=await prep({...args,pot:' Ferien ',date:'20.12.2026'});
    assert.deepEqual(result._meta.preview,(await prep(args))._meta.preview);
    assert.ok(result._meta.token && !JSON.stringify(result.content).includes(result._meta.token));
    const {resources}=await client.listResources();
    const {contents}=await client.readResource({uri:resources[0].uri});
    const script=contents[0].text.split('<script>')[1].split('</script>')[0];
    const handlers={},messages=[],elements={};
    const ctx={parent:{postMessage:m=>messages.push(m)},document:{querySelector:k=>elements[k]??={}},
      window:{},addEventListener:(name,fn)=>handlers[name]=fn,ResizeObserver:class{observe(){}},setTimeout(){}};
    runInNewContext(script,ctx);
    const send=data=>handlers.message({source:ctx.parent,data:{jsonrpc:'2.0',...data}});
    send({method:'ui/notifications/tool-result',params:bad});
    assert.equal(elements.button.hidden,true);
    assert.match(elements['#status'].textContent,/demo_pots/);
    send({method:'ui/notifications/tool-result',params:result});
    assert.equal(elements.button.hidden,false);
    assert.equal(elements.h1.textContent,args.what);
    await elements.button.onclick();
    await elements.button.onclick();
    assert.equal(messages.filter(m=>m.method==='tools/call').length,1);
    assert.equal(messages.at(-1).params.arguments.token,result._meta.token);
    send({id:2,result:{content:[{text:JSON.stringify(first)}]}});
    assert.match(elements.button.textContent,/Gespeichert/);
    console.log('SDK, Ressourcen, Vorschautoken und simulierte Karteninteraktion OK');
  } finally {await client.close()}
} finally {await rm(root,{recursive:true,force:true})}
