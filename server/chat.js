import {extraScopes} from '../js/server/expenses.js';
import { personal } from '../js/server/access.js';
import { bounded,response } from '../js/server/api.js';
import { UUID, Problem, requireThat } from '../js/server/finance.js';
import { mcp } from './mcp.js';
import { ORIGIN } from '../js/core/passkeys.js';

const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const digest = async s => encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const valid = s => typeof s==='string' && /^[\w-]{43}$/.test(s);
const callback = 'https://chatgpt.com/connector_platform_oauth_redirect';
function clientFor(uri) {
  if (uri===callback) return 'finanzwerkstatt-chatgpt';
  if (typeof uri==='string' && /^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}\/callback$/.test(uri)
      && Number(uri.split(':')[2].split('/')[0])<=65535) return 'finanzwerkstatt-desktop';
  throw new Problem(400,'invalid_redirect_uri');
}
// The database stores SHA-256 of the entire opaque value including its scope prefix.
// Legacy 43-character codes and tokens always have zero additional permissions.
const maskOf = value => value.length===43 ? 0 : parseInt(value.split('.')[0],16);
const grantsFor = (write,mask=0) => ['pots.read','plans.read',...(write?['plans.create']:[]),...extraScopes.filter((_,i)=>mask&(1<<i))];
export async function chat(req,deps) {
  const {resource,project,identity,db,session}=deps;
  try {
    requireThat(UUID.test(project) && resource.startsWith('https://'),'not_configured',503);
    const route=new URL(req.url).pathname.replace(/^\/(functions\/v1\/)?budget-mcp(?=\/|$)/,'');
    if (route==='/metadata' && req.method==='GET')
      return response({resource,authorization_servers:[ORIGIN],scopes_supported:grantsFor(true,(1<<extraScopes.length)-1),
        bearer_methods_supported:['header']});
    const origin=req.headers.get('origin');
    if (origin && origin!==ORIGIN) return response({},403);
    if (!route || route==='/') {
      if (req.method!=='POST') return response({},405);
      const bearer=req.headers.get('authorization')?.match(/^Bearer fw_((?:[0-9a-f]{1,3}\.)?[\w-]{43})$/i);
      const s=bearer && await session('resolve',{token:await digest(bearer[1])});
      if (!s || s.project!==project) {
        const res=response({error:'unauthorized'},401);
        res.headers.set('WWW-Authenticate','Bearer resource_metadata="'+resource+'/metadata"');
        return res;
      }
      return await mcp(req,{...deps,identity:async()=>({...s,audience:resource}),
        grants:async()=>grantsFor(s.write,maskOf(bearer[1]))});
    }
    requireThat(req.method==='POST','not_found',404);
    const type=req.headers.get('content-type')?.split(';')[0];
    const body=new TextDecoder().decode(await bounded(req,8192));
    if (route==='/token') {
      requireThat(type==='application/x-www-form-urlencoded','invalid_request',400);
      const form=new URLSearchParams(body);
      const renewing=form.get('grant_type')==='refresh_token';
      const client=form.get('client_id'),redirect=form.get('redirect_uri');
      const verifier=form.get('code_verifier');
      requireThat(new Set(form.keys()).size===Array.from(form.keys()).length
        && (!form.has('resource') || form.get('resource')===resource),'invalid_grant',400);
      let code=form.get('code');
      if (renewing) {
        requireThat(!form.has('scope'),'invalid_scope',400);
        code=form.get('refresh_token')?.match(/^fr_([0-9a-f]{1,3}\.[\w-]{43})$/)?.[1];
      } else {
        requireThat(form.get('grant_type')==='authorization_code' && client===clientFor(redirect)
          && /^[a-zA-Z0-9._~-]{43,128}$/.test(verifier??''),'invalid_grant',400);
      }
      requireThat(/^(?:[0-9a-f]{1,3}\.)?[\w-]{43}$/.test(code??''),'invalid_grant',400);
      // The stored digest binds the permissions prefix to the original grant.
      const mask=maskOf(code),prefix=mask.toString(16)+'.';
      const token=prefix+random(),next=prefix+random();
      const common={project,client,token:await digest(token),next:await digest(next)};
      const s=renewing
        ? await session('refresh',{...common,refresh:await digest(code)})
        : await session('exchange',{...common,code:await digest(code),redirect,challenge:await digest(verifier)});
      requireThat(s?.project===project,'invalid_grant',400);
      return response({access_token:'fw_'+token,token_type:'Bearer',expires_in:900,
        ...(s.renew?{refresh_token:'fr_'+next}:{}),scope:grantsFor(s.write,mask).join(' ')});
    }
    requireThat(type==='application/json','invalid_request',400);
    const data=JSON.parse(body);
    if (route==='/register') {
      requireThat(Array.isArray(data.redirect_uris)&&data.redirect_uris.length===1
        && (!data.token_endpoint_auth_method||data.token_endpoint_auth_method==='none'),'invalid_client_metadata',400);
      const client_id=clientFor(data.redirect_uris[0]);
      return response({client_id,redirect_uris:data.redirect_uris,token_endpoint_auth_method:'none',
        grant_types:['authorization_code','refresh_token'],response_types:['code']},201);
    }
    requireThat(route==='/approve'||route==='/revoke','not_found',404);
    requireThat(origin===ORIGIN,'forbidden',403);
    const {actor}=await personal(req,project,identity,db);
    if (route==='/revoke') {
      requireThat(data.client===undefined || ['finanzwerkstatt-chatgpt','finanzwerkstatt-desktop'].includes(data.client),'invalid_client',400);
      await session('revoke',{actor,project,client:data.client});
      return response({revoked:true});
    }
    const {client,redirect,challenge,write}=data;
    requireThat(client===clientFor(redirect) && valid(challenge) && typeof write==='boolean'
      && data.resource===resource,'invalid_request',400);
    const extras=data.extras??[];
    requireThat(Array.isArray(extras) && extras.every(s=>extraScopes.includes(s))
      && extras.every(s=>!['expenses.write','expenses.delete','receipts.manage'].includes(s)||extras.includes('expenses.read'))
      && ['budget','statements','series'].every(s=>!extras.includes(s+'.write')||extras.includes(s+'.read')),'invalid_scope',400);
    const mask=extraScopes.reduce((bits,s,i)=>extras.includes(s)?bits|(1<<i):bits,0);
    const code=mask.toString(16)+'.'+random();
    await session('approve',{actor,project,client,redirect,challenge,write,renew:data.renew===true,code:await digest(code)});
    return response({code});
  } catch(err) {
    if (err instanceof Problem) return response({error:err.message},err.status);
    return err instanceof SyntaxError ? response({error:'invalid_request'},400) : response({error:'server_error'},500);
  }
}
