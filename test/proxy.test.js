import test from 'node:test';
import assert from 'node:assert/strict';
import {proxy} from '../server/proxy.js';
import {ORIGIN} from '../js/core/passkeys.js';

const base='https://example.supabase.co';
const upstream=base+'/functions/v1/budget-mcp';
const resource=ORIGIN+'/mcp';
const path='/api/v1/projects/11111111-1111-4111-8111-111111111111/plans';
const run=(url,init,send)=>proxy(new Request(ORIGIN+url,init),ORIGIN,base,send);

test('Keine SPA, fremden Ursprünge oder freie Weiterleitung',async()=>{
  let calls=0;
  for (const [url,init,status] of [['/api/v1/',{},404],['/mcp',{},405],['/mcp/unknown',{},404],
    ['/mcp',{method:'POST',headers:{origin:'https://other.example'}},403],
    ['/mcp/token',{method:'POST',body:new URLSearchParams({resource:upstream})},400],
    ['/mcp/token',{method:'POST',body:new URLSearchParams([['resource',resource],['resource',resource]])},400],
    ['/mcp/approve',{method:'POST',headers:{'content-type':'application/json'},body:'x'.repeat(8193)},413]]) {
    const res=await run(url,init,()=>{calls++});
    assert.equal(res.status,status);
    assert.ok((await res.json()).error);
  }
  assert.equal(calls,0);
  assert.equal((await run(path,{},()=>Response.redirect('https://other.example'))).status,502);
});

test('Discovery, Challenge und beide OAuth-Schritte verwenden dieselbe öffentliche Ressource',async()=>{
  const res=await run('/mcp',{method:'POST'},()=>new Response(null,{status:401}));
  const discovery=ORIGIN+'/.well-known/oauth-protected-resource/mcp';
  assert.equal(res.headers.get('www-authenticate'),'Bearer resource_metadata="'+discovery+'"');
  const info=await run(discovery.slice(ORIGIN.length),{},url=>{
    assert.equal(url,upstream+'/metadata');
    return Response.json({resource:upstream,authorization_servers:[ORIGIN]});
  });
  assert.equal((await info.json()).resource,resource);
  for (const token of [true,false]) {
    const endpoint=token?'/token':'/approve';
    const result=await run('/mcp'+endpoint,{method:'POST',
      headers:{'content-type':token?'application/x-www-form-urlencoded':'application/json'},
      body:token?new URLSearchParams({resource}):JSON.stringify({resource})},(url,{body})=>{
      assert.equal(url,upstream+endpoint);
      assert.equal(token?new URLSearchParams(body).get('resource'):JSON.parse(body).resource,upstream);
      return Response.json({});
    });
    assert.ok(result.ok);
  }
});

test('Plan mit PDF, Versionsprüfung und Idempotenz, keine Cookies',async()=>{
  const body=new FormData();
  body.set('receipt',new Blob(['%PDF-test']),'test.pdf');
  const res=await run(path,{method:'POST',body,headers:{cookie:'secret',authorization:'Bearer test',
    'if-match':'"12"','idempotency-key':'key'}},async(url,init)=>{
    assert.equal(url,base+'/functions/v1/budget-api'+path.slice(4));
    assert.equal(init.redirect,'manual');
    assert.equal(init.headers.get('cookie'),null);
    assert.equal(init.headers.get('if-match'),'"12"');
    assert.equal(init.headers.get('authorization'),'Bearer test');
    assert.equal(init.headers.get('idempotency-key'),'key');
    const form=await new Request(url,{...init,duplex:'half'}).formData();
    assert.equal(await form.get('receipt').text(),'%PDF-test');
    return Response.json({},{headers:{etag:'"13"','set-cookie':'secret'}});
  });
  assert.equal(res.headers.get('etag'),'"13"');
  assert.equal(res.headers.get('set-cookie'),null);
  assert.equal(res.headers.get('cache-control'),'no-store');
});
