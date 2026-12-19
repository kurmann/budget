import {credentialFor, ORIGIN} from './js/core/passkeys.js';
const $=s=>document.querySelector(s);
const base=$('meta[name=endpoint]').content;
const key=$('meta[name=publishable]').content;
const resource=ORIGIN+'/mcp';
const p=new URLSearchParams(location.search);
const client=p.get('client_id'),redirect=p.get('redirect_uri'),state=p.get('state'),challenge=p.get('code_challenge');
const isLocal=client==='finanzwerkstatt-desktop' && /^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}\/callback$/.test(redirect);
const isChat=client==='finanzwerkstatt-chatgpt' && redirect==='https://chatgpt.com/connector_platform_oauth_redirect';
const scope=(p.get('scope')||'pots.read plans.read').split(' ');
const extraInputs=[...document.querySelectorAll('input[value]')];
const valid=(isChat||isLocal) && state && p.get('response_type')==='code' && p.get('code_challenge_method')==='S256'
  && /^[\w-]{43}$/.test(challenge??'') && p.get('resource')===resource
  && ['pots.read','plans.read'].every(s=>scope.includes(s)) && scope.every(s=>['pots.read','plans.read','plans.create',...extraInputs.map(el=>el.value)].includes(s));
const status=$('[role=status]');
if (location.origin!==ORIGIN) {
  $('#target').textContent='Bitte verwende finanzen.kurmann.swiss.';
} else if (!p.size) {
  $('#target').textContent='Widerrufe die bestehenden Freigaben für dein Konto. Deine App bleibt angemeldet.';
  $('#chatOnly').hidden=$('#localOnly').hidden=$('#revoke').hidden=false;
} else if (!valid) {
  $('#target').textContent='Ungültige Anfrage. Bitte starte die Verbindung im Chat erneut.';
} else {
  $('#target').textContent=isLocal?'Lokales Programm auf diesem Computer verbinden?':'ChatGPT mit deinem Haushalt verbinden?';
  $('section').hidden=false;
  $('label').hidden=!scope.includes('plans.create');
  const parent=el=>extraInputs.find(i=>i.value===(
    el.value.startsWith('series.')?'series.read':el.value.startsWith('budget.')?'budget.read':el.value.startsWith('statements.')?'statements.read':'expenses.read'));
  for (const el of extraInputs) {
    const read=parent(el);
    el.closest('label').hidden=!scope.includes(el.value)||!scope.includes(read.value);
    el.onchange=()=>{
      if (el!==read && el.checked) read.checked=true;
      if (!read.checked) extraInputs.filter(input=>parent(input)===read).forEach(input=>input.checked=false);
    };
  }
}
function finish(fields) {
  const url=new URL(redirect);
  url.search=new URLSearchParams({...fields,state,iss:ORIGIN});
  location.replace(url.href);
}
async function post(path,body,token) {
  const res=await fetch((path.startsWith('/auth/')?base:ORIGIN)+path,{method:'POST',redirect:'error',cache:'no-store',
    headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(body)});
  if (!res.ok) throw new Error('Zugriff abgelehnt ('+res.status+').');
  return res.json();
}
async function confirm(revoke) {
  if (location.origin!==ORIGIN || (revoke ? p.size : !valid)) return;
  const write=scope.includes('plans.create') && $('input').checked;
  const extras=extraInputs.filter(el=>el.checked && scope.includes(el.value)).map(el=>el.value);
  const controls=document.querySelectorAll('button,input');
  controls.forEach(el=>el.disabled=true);
  try {
    status.textContent='Bitte bestätige deinen Passkey.';
    const {challenge_id,options}=await post('/auth/v1/passkeys/authentication/options',{});
    const credential=await credentialFor(options);
    const {access_token}=await post('/auth/v1/passkeys/authentication/verify',{challenge_id,credential});
    const {code}=await post('/mcp/'+(revoke?'revoke':'approve'),
      revoke?(revoke===true?{}:{client:revoke}):{client,redirect,challenge,write,resource,extras,renew:$('#renew').checked},access_token);
    if (revoke) status.textContent='Die gewählte Freigabe wurde widerrufen.';
    else { status.textContent='Freigegeben. Zurück zum Chat …';finish({code}); }
  } catch(err) { status.textContent=err.message;controls.forEach(el=>el.disabled=false); }
}
$('#allow').onclick=()=>confirm(false);
$('#revoke').onclick=()=>confirm(true);
$('#cancel').onclick=()=>{if(valid&&location.origin===ORIGIN)finish({error:'access_denied'});};

$('#chatOnly').onclick=()=>confirm('finanzwerkstatt-chatgpt');
$('#localOnly').onclick=()=>confirm('finanzwerkstatt-desktop');
