// Loaded inside the sandbox, before the experiment's own scripts.
(() => {
  const moduleId = document.currentScript.dataset.module;
  const send = window.workshopEmit = (type,payload={}) =>
    parent.postMessage({source:'workshop-module',moduleId,type,payload},'*');
  let failed=false;
  function fail() {failed=true;send('error');}
  addEventListener('error',fail,true);
  addEventListener('unhandledrejection',fail);
  addEventListener('message',async event=>{
    const msg=event.data;
    if(event.source!==parent||msg?.source!=='workshop-host'||msg.moduleId!==moduleId)return;
    const api=window.workshopModule||{};
    try{
      const p=msg.payload;
      if(msg.type==='init')await api.init?.(p.props,p.state);
      else if(msg.type==='slide-step')await api.applyStep?.(p);
      else if(msg.type==='setProps')await api.setProps?.(p);
      else if(msg.type==='reset')await api.reset?.();
      else if(msg.type==='snapshot')send('snapshot',await api.snapshot?.());
      else if(msg.type==='getState')send('state-changed',await api.getState?.());
      if(msg.type==='init')send('mounted');
    }catch{fail();}
  });
  addEventListener('pagehide',()=>window.workshopModule?.dispose?.());
  addEventListener('load',()=>{if(!failed)send('ready');});
  document.addEventListener('change',async ()=>{
    if(window.workshopModule?.getState)send('state-changed',await window.workshopModule.getState());
  });
})();
