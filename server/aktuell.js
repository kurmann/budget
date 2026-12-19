// Recovery entry point outside the old cache-first shell. No account data is touched.
async function start(){
  if(!navigator.serviceWorker?.controller) return location.replace('/');
  const workers=navigator.serviceWorker;
  function ask(){ workers.controller?.postMessage('shell-version'); }
  workers.addEventListener('controllerchange',ask);
  workers.addEventListener('message',event=>{
    if(event.source===workers.controller && event.data?.shellVersion) location.replace('/');
  });
  const registration=await workers.getRegistration();
  await registration.update();
  ask();
}
function retry(){
  document.querySelector('p').textContent='Die Aktualisierung ist noch nicht bestätigt. Bitte die Verbindung prüfen und diese Seite erneut laden.';
}
setTimeout(retry,20000);
start().catch(retry);
