(() => {
  const config=document.currentScript?.dataset;
  if(!config?.parent)return;
  let token=config.token;
  try{if(token)sessionStorage.setItem('workshop-inspector-token',token);else token=sessionStorage.getItem('workshop-inspector-token');}catch{}
  if(!token)return;
  const parentOrigin=config.parent;
  const entryPath=()=>location.pathname.slice((config.prefix||'/').length);
  const emit=(type,data={})=>parent.postMessage({channel:'workshop-inspector',token,type,...data},parentOrigin);
  let active=false,selected=null,hovered=null,editing=false,pendingEdit=null;
  const overlay=document.createElement('div');overlay.dataset.workshopInspector='true';
  const themed=document.documentElement.hasAttribute('data-workshop-classroom');
  Object.assign(overlay.style,{position:'fixed',pointerEvents:'none',zIndex:'2147483647',border:`2px solid ${themed?'#326cdb':'#177a43'}`,background:themed?'#c4d9ff30':'#c6f36b30',boxSizing:'border-box',display:'none'});
  const label=document.createElement('div');Object.assign(label.style,{position:'absolute',left:'-2px',top:'0',transform:'translateY(-100%)',background:themed?'#326cdb':'#177a43',color:'#fff',font:'12px/1.5 sans-serif',padding:'3px 7px',whiteSpace:'nowrap',maxWidth:'90vw',overflow:'hidden'});overlay.append(label);
  function ready(){
    document.documentElement.append(overlay);emit('ready',{entry:entryPath(),hash:location.hash});
    // The presentation changes its hash with replaceState, which does not fire hashchange.
    const position=document.getElementById('slide-position');
    if(position){
      const notify=()=>emit('slide',{page:Number(document.getElementById('slide-select')?.value)});
      new MutationObserver(notify).observe(position,{childList:true,characterData:true,subtree:true});
      notify();
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
  function selector(element){
    const parts=[];let n=element;
    for(let i=0;n&&n.nodeType===1&&i<12;i++,n=n.parentElement){
      if(n.id){parts.unshift('#'+CSS.escape(n.id));break;}
      const siblings=n.parentElement?[...n.parentElement.children].filter(s=>s.tagName===n.tagName):[n];
      parts.unshift(n.localName+(siblings.length>1?`:nth-of-type(${siblings.indexOf(n)+1})`:''));
    }
    return parts.join(' > ');
  }
  function position(){
    const el=selected||hovered;
    if(!active||!el?.isConnected){overlay.style.display='none';return;}
    const r=el.getBoundingClientRect();Object.assign(overlay.style,{display:'block',left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px'});
    label.textContent=el.localName+(el.id?'#'+el.id:'');label.style.top=r.y<30?'24px':'0';
  }
  function choose(element){
    selected=element;position();
    const path=[];for(let n=element;n?.parentElement;n=n.parentElement)path.unshift([...n.parentElement.children].indexOf(n));path.unshift(0);
    const ancestors=[];for(let n=element.parentElement;n&&ancestors.length<12;n=n.parentElement)ancestors.push({tag:n.localName,id:n.id||''});
    emit('selected',{entry:entryPath(),hash:location.hash,selection:{tag:element.localName,id:element.id||'',selector:selector(element).slice(0,2000),text:(element.innerText||element.textContent||element.getAttribute('aria-label')||'').slice(0,2000),path,ancestors}});
  }
  const realTarget=event=>event.composedPath().find(n=>n?.nodeType===1&&!n.closest?.('[data-workshop-inspector]'));
  addEventListener('pointermove',event=>{if(!active||selected)return;const el=realTarget(event);if(el){hovered=el;position();}},true);
  for(const type of ['pointerdown','pointerup','click','dblclick','submit'])addEventListener(type,event=>{if(!active)return;if(editing&&pendingEdit?.element.contains(event.target))return;event.preventDefault();event.stopImmediatePropagation();if(type==='click'&&!pendingEdit){const el=realTarget(event);if(el)choose(el);}},true);
  function cancelEdit(){
    if(!pendingEdit)return;
    const {element,original,editable}=pendingEdit;element.textContent=original;
    if(editable===null)element.removeAttribute('contenteditable');else element.setAttribute('contenteditable',editable);
    pendingEdit=null;editing=false;position();emit('editing',{active:false});
  }
  function saveEdit(){
    if(!pendingEdit||pendingEdit.saving)return;
    pendingEdit.saving=true;editing=false;pendingEdit.element.contentEditable='false';
    emit('text-change',{text:pendingEdit.element.innerText??pendingEdit.element.textContent??'',selectionId:pendingEdit.selectionId});
  }
  addEventListener('paste',event=>{if(!editing||!pendingEdit?.element.contains(event.target))return;event.preventDefault();document.execCommand('insertText',false,event.clipboardData?.getData('text/plain')||'');},true);
  addEventListener('message',event=>{
    if(event.source!==parent||event.origin!==parentOrigin||event.data?.channel!=='workshop-inspector'||event.data.token!==token)return;
    if(event.data.type==='go-slide'&&!active){
      const select=document.getElementById('slide-select'),page=event.data.page;
      if(select&&Number.isInteger(page)&&page>=1&&page<=select.options.length){
        select.value=String(page);select.dispatchEvent(new Event('change',{bubbles:true}));
      }
    }
    if(event.data.type==='projection'){
      document.documentElement.classList.toggle('projection',event.data.active===true);
    }
    if(event.data.type==='current-slide')emit('slide',{page:Number(document.getElementById('slide-select')?.value)});
    if(event.data.type==='clear'){cancelEdit();selected=null;position();}
    if(event.data.type==='active'){cancelEdit();active=Boolean(event.data.active);selected=null;position();}
    if(event.data.type==='parent'&&selected?.parentElement){cancelEdit();choose(selected.parentElement);}
    if(event.data.type==='edit-text'&&selected&&selected.childElementCount===0){cancelEdit();editing=true;pendingEdit={element:selected,original:selected.textContent||'',editable:selected.getAttribute('contenteditable'),selectionId:event.data.selectionId,saving:false};if(typeof event.data.value==='string')selected.textContent=event.data.value;selected.contentEditable='plaintext-only';selected.spellcheck=false;selected.focus();emit('editing',{active:true});}
    if(event.data.type==='edit-save')saveEdit();
    if(event.data.type==='edit-end'&&pendingEdit){const {element,editable}=pendingEdit;if(editable===null)element.removeAttribute('contenteditable');else element.setAttribute('contenteditable',editable);pendingEdit=null;editing=false;}
    if(event.data.type==='edit-cancel')cancelEdit();
  });
  addEventListener('keydown',event=>{if(editing&&(event.ctrlKey||event.metaKey)&&event.key==='Enter'&&!event.isComposing){event.preventDefault();saveEdit();return;}if(active&&event.key==='Escape'){event.preventDefault();cancelEdit();selected=null;hovered=null;position();emit('escape');}},true);
  addEventListener('scroll',position,true);addEventListener('resize',position);
  addEventListener('hashchange',()=>{emit('navigation',{entry:entryPath(),hash:location.hash});});
})();
