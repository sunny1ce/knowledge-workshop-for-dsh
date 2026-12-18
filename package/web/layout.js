const storageKey = 'workshop-layout-v1';
const conversationStorageKey = 'workshop-layout-v1';
const finite = (value, fallback) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function fitPanels(width, preferences = {}, visible = {}) {
  width = Math.max(0, finite(width, 1440));
  let library = visible.library === false ? 0 : clamp(finite(preferences.library,204),150,340);
  let chat = visible.chat === false ? 0 : clamp(finite(preferences.chat,360),260,760);
  const minimumCenter = width >= 1100 ? 420 : 280;
  let overflow = Math.max(0,library + chat + minimumCenter - width);
  const shrinkChat = Math.min(overflow,Math.max(0,chat-260)); chat -= shrinkChat; overflow -= shrinkChat;
  const shrinkLibrary = Math.min(overflow,Math.max(0,library-150)); library -= shrinkLibrary;
  return {library,chat,center:Math.max(0,width-library-chat)};
}

export function createResizableLayout({toast = () => {}} = {}) {
  const $ = id => document.getElementById(id), workspace = document.querySelector('.workspace');
  const desktop = matchMedia('(min-width: 761px)');
  let preferences = {}, dragging = null;
  try { const saved = JSON.parse(localStorage.getItem(storageKey)); if (saved && typeof saved === 'object' && !Array.isArray(saved)) preferences = saved; } catch {}
  const save = () => { try {
    let latest={};try{const parsed=JSON.parse(localStorage.getItem(storageKey)||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))latest=parsed;}catch{}
    const owned={};for(const key of ['library','chat','previewHeight','libraryHidden','toolsCollapsed'])if(Object.hasOwn(preferences,key))owned[key]=preferences[key];
    localStorage.setItem(storageKey,JSON.stringify({...latest,...owned}));
  } catch {} };
  document.body.classList.add('layout-ready');
  const controls = document.createElement('div'); controls.className='layout-controls';
  controls.innerHTML='<button type="button" id="layout-open" class="quiet" aria-expanded="false" aria-controls="layout-options">布局</button><div id="layout-options" class="layout-options" hidden><p>拖动面板分隔线调整大小</p><button type="button" data-layout="teaching">教学区优先</button><button type="button" data-layout="preparation">备课优先</button><button type="button" data-layout="balanced">均衡布局</button><button type="button" id="layout-library">收起课程库</button><button type="button" id="layout-tools">收起材料工具</button><button type="button" data-layout="reset">恢复默认布局</button><small>宽度与预览高度保存在此浏览器。<br>分隔线也支持方向键，双击复位。</small></div>';
  $('view-tools').append(controls);
  const makeSeparator = (id,label,orientation) => {
    const separator=document.createElement('div'); separator.id=id;separator.className='workspace-splitter '+orientation;
    separator.tabIndex=0;separator.setAttribute('role','separator');separator.setAttribute('aria-label',label);separator.setAttribute('aria-orientation',orientation==='vertical'?'vertical':'horizontal');
    separator.title=label+'；拖动或使用方向键，双击复位';
    separator.innerHTML='<span aria-hidden="true"></span>';
    return separator;
  };
  const libraryHandle=makeSeparator('resize-library','调整课程库宽度','vertical');libraryHandle.setAttribute('aria-controls','course-list');
  const chatHandle=makeSeparator('resize-chat','调整备课助手宽度','vertical');chatHandle.setAttribute('aria-controls','messages');
  workspace.append(libraryHandle,chatHandle);
  const previewHandle=makeSeparator('resize-preview','调整预览高度','horizontal');previewHandle.setAttribute('aria-controls','preview');
  document.querySelector('.preview-stage').after(previewHandle);
  const overlay=document.createElement('div');overlay.className='resize-shield';overlay.hidden=true;overlay.setAttribute('aria-hidden','true');document.body.append(overlay);
  function closeMenu(){ $('layout-options').hidden=true;$('layout-open').setAttribute('aria-expanded','false'); }
  $('layout-open').onclick=()=>{const open=$('layout-options').hidden;$('layout-options').hidden=!open;$('layout-open').setAttribute('aria-expanded',String(open));};
  document.addEventListener('pointerdown',event=>{if(!controls.contains(event.target))closeMenu();});
  function apply(){
    const focus=document.body.classList.contains('studio-focused');
    const libraryVisible=!preferences.libraryHidden&&!focus;
    const chatVisible=!document.body.classList.contains('chat-collapsed')&&!focus;
    document.body.classList.toggle('library-collapsed',Boolean(preferences.libraryHidden));
    document.body.classList.toggle('material-tools-collapsed',Boolean(preferences.toolsCollapsed));
    const size=fitPanels(workspace.getBoundingClientRect().width,preferences,{library:libraryVisible,chat:chatVisible});
    workspace.style.setProperty('--library-width',size.library+'px');workspace.style.setProperty('--chat-width',size.chat+'px');
    const previewHeight=clamp(finite(preferences.previewHeight,500),240,1600);
    const preview=document.querySelector('.preview-stage');
    preview.style.setProperty('--preview-height',previewHeight+'px');
    preview.classList.toggle('preview-height-custom',typeof preferences.previewHeight==='number'&&Number.isFinite(preferences.previewHeight));
    libraryHandle.hidden=!desktop.matches||!libraryVisible;
    chatHandle.hidden=!desktop.matches||!chatVisible;
    previewHandle.hidden=!desktop.matches;
    libraryHandle.style.left=size.library+'px';chatHandle.style.left=(workspace.getBoundingClientRect().width-size.chat)+'px';
    for(const [handle,value,min,max]of [[libraryHandle,size.library,150,340],[chatHandle,size.chat,260,Math.min(760,workspace.getBoundingClientRect().width-420-(libraryVisible?150:0))],[previewHandle,previewHeight,240,1600]]){
      handle.setAttribute('aria-valuemin',String(min));handle.setAttribute('aria-valuemax',String(Math.max(min,max)));handle.setAttribute('aria-valuenow',String(Math.round(value)));
      handle.setAttribute('aria-valuetext',Math.round(value)+' 像素');
    }
    $('layout-library').textContent=preferences.libraryHidden?'展开课程库':'收起课程库';
    $('layout-library').disabled=!desktop.matches||focus;
    $('layout-tools').textContent=preferences.toolsCollapsed?'展开材料工具':'收起材料工具';
  }
  function finish(cancel=false){
    if(!dragging)return;
    if(cancel)preferences=dragging.original;
    dragging=null;overlay.hidden=true;document.body.classList.remove('layout-resizing');
    apply();if(!cancel)save();
  }
  function start(event,kind){
    if(!desktop.matches||event.button!==0)return;
    event.preventDefault();closeMenu();finish();
    const size=fitPanels(workspace.getBoundingClientRect().width,preferences,{library:!preferences.libraryHidden,chat:!document.body.classList.contains('chat-collapsed')});
    dragging={kind,id:event.pointerId,x:event.clientX,y:event.clientY,width:kind==='library'?size.library:size.chat,height:document.querySelector('.preview-stage').getBoundingClientRect().height,original:{...preferences}};
    event.currentTarget.setPointerCapture(event.pointerId);
    overlay.hidden=false;overlay.style.cursor=kind==='preview'?'row-resize':'col-resize';document.body.classList.add('layout-resizing');
  }
  for(const [handle,kind]of [[libraryHandle,'library'],[chatHandle,'chat'],[previewHandle,'preview']]){
    handle.addEventListener('pointerdown',event=>start(event,kind));
    handle.addEventListener('lostpointercapture',()=>finish());
    handle.addEventListener('dblclick',()=>{delete preferences[kind==='preview'?'previewHeight':kind];apply();save();});
    handle.addEventListener('keydown',event=>{
      if(!desktop.matches)return;
      const delta=event.shiftKey?48:16;
      const size=fitPanels(workspace.getBoundingClientRect().width,preferences,{library:!preferences.libraryHidden,chat:!document.body.classList.contains('chat-collapsed')});
      if(kind==='preview'&&['ArrowUp','ArrowDown','Home','End'].includes(event.key)){
        preferences.previewHeight=event.key==='Home'?240:event.key==='End'?Math.min(1600,innerHeight):clamp(document.querySelector('.preview-stage').getBoundingClientRect().height+(event.key==='ArrowDown'?delta:-delta),240,1600);
      } else if(kind!=='preview'&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
        const direction=(event.key==='ArrowRight'?1:-1)*(kind==='chat'?-1:1);
        preferences[kind]=event.key==='Home'?(kind==='library'?150:260):event.key==='End'?(kind==='library'?340:760):size[kind]+direction*delta;
      } else return;
      event.preventDefault();apply();save();
    });
  }
  document.addEventListener('pointermove',event=>{
    if(!dragging||event.pointerId!==dragging.id)return;
    if(dragging.kind==='preview')preferences.previewHeight=clamp(dragging.height+event.clientY-dragging.y,240,1600);
    else {
      const kind=dragging.kind, desired=dragging.width+(event.clientX-dragging.x)*(kind==='chat'?-1:1);
      const size=fitPanels(workspace.getBoundingClientRect().width,{...preferences,[kind]:desired},{library:!preferences.libraryHidden,chat:!document.body.classList.contains('chat-collapsed')});
      preferences[kind]=size[kind];
    }
    apply();
  });
  document.addEventListener('pointerup',event=>{if(event.pointerId===dragging?.id)finish();});
  document.addEventListener('pointercancel',()=>finish(true));
  window.addEventListener('blur',()=>finish(true));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'){if(dragging){event.preventDefault();event.stopImmediatePropagation();finish(true);}closeMenu();}},true);
  $('layout-library').onclick=()=>{preferences.libraryHidden=!preferences.libraryHidden;apply();save();closeMenu();};
  $('layout-tools').onclick=()=>{preferences.toolsCollapsed=!preferences.toolsCollapsed;apply();save();closeMenu();};
  controls.addEventListener('click',event=>{
    const action=event.target.closest('[data-layout]')?.dataset.layout;if(!action)return;
    if(document.body.classList.contains('studio-focused'))$('focus-studio').click();
    if(action==='reset')preferences={library:null,chat:null,previewHeight:null,libraryHidden:false,toolsCollapsed:false};
    else if(action==='teaching')preferences={...preferences,libraryHidden:true,chat:280};
    else if(action==='preparation')preferences={...preferences,libraryHidden:true,chat:560};
    else preferences={...preferences,libraryHidden:false,library:190,chat:380};
    if(document.body.classList.contains('chat-collapsed'))$('toggle-chat').click();
    apply();save();closeMenu();toast(action==='reset'?'已恢复默认布局。':'布局已调整，可继续拖动分隔线微调。');
  });
  const observer=new ResizeObserver(()=>{if(!desktop.matches)finish(true);apply();});observer.observe(workspace);
  let studioClassState='';
  const stateObserver=new MutationObserver(()=>{const state=['studio-focused','chat-collapsed','preview-mode'].map(name=>document.body.classList.contains(name)).join('/');if(state!==studioClassState){studioClassState=state;apply();}});
  stateObserver.observe(document.body,{attributes:true,attributeFilter:['class']});
  desktop.addEventListener('change',()=>{finish(true);apply();});apply();
  window.addEventListener('pagehide',()=>{finish(true);observer.disconnect();stateObserver.disconnect();},{once:true});
}

/** Give the teacher a persistent split between the message history and composer. */
export function createConversationResizer() {
  const conversation=document.querySelector('.conversation');
  const composer=document.querySelector('#composer');
  const messages=document.querySelector('#messages');
  if(!conversation||!composer||!messages||document.querySelector('#resize-conversation'))return;
  const desktop=matchMedia('(min-width: 761px)');
  let preferences={};
  try { const saved=JSON.parse(localStorage.getItem(conversationStorageKey)); if(saved&&typeof saved==='object'&&!Array.isArray(saved))preferences=saved; } catch {}
  const defaultHeight=()=>Math.max(150,Math.round(composer.getBoundingClientRect().height));
  const outerHeight=element=>{const style=getComputedStyle(element);return style.display==='none'?0:element.getBoundingClientRect().height+(parseFloat(style.marginTop)||0)+(parseFloat(style.marginBottom)||0);};
  const minimumHeight=()=>{
    const style=getComputedStyle(composer),input=composer.querySelector('textarea'),inputStyle=getComputedStyle(input);
    const controls=[...composer.children].filter(element=>element!==input);
    return Math.max(150,Math.ceil(controls.reduce((sum,element)=>sum+outerHeight(element),0)+54+
      (parseFloat(inputStyle.marginTop)||0)+(parseFloat(inputStyle.marginBottom)||0)+
      (parseFloat(style.paddingTop)||0)+(parseFloat(style.paddingBottom)||0)+
      (parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0)));
  };
  const availableHeight=()=>{
    const css=getComputedStyle(conversation);
    const chrome=[...conversation.children].filter(element=>element!==composer&&element!==messages).reduce((sum,element)=>sum+outerHeight(element),0);
    const messageStyle=getComputedStyle(messages);
    const messageMinimum=(parseFloat(messageStyle.minHeight)||100)+(parseFloat(messageStyle.marginTop)||0)+(parseFloat(messageStyle.marginBottom)||0);
    return Math.max(150,Math.min(420,Math.floor(conversation.clientHeight-(parseFloat(css.paddingTop)||0)-(parseFloat(css.paddingBottom)||0)-chrome-messageMinimum)));
  };
  const clampHeight=value=>clamp(finite(value,defaultHeight()),Math.min(minimumHeight(),availableHeight()),availableHeight());
  const handle=document.createElement('div');
  handle.id='resize-conversation';handle.className='conversation-splitter';handle.tabIndex=0;
  handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','horizontal');handle.setAttribute('aria-label','调整对话输入区高度');
  handle.setAttribute('aria-controls','messages composer');
  handle.title='拖动或使用方向键调整对话输入区高度；双击恢复默认';handle.innerHTML='<span aria-hidden="true"></span>';
  conversation.insertBefore(handle,composer);
  let dragging=null;
  const save=()=>{try{
    let latest={};try{const parsed=JSON.parse(localStorage.getItem(conversationStorageKey)||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))latest=parsed;}catch{}
    const owned={};if(Object.hasOwn(preferences,'composerHeight'))owned.composerHeight=preferences.composerHeight;
    localStorage.setItem(conversationStorageKey,JSON.stringify({...latest,...owned}));
  }catch{}};
  const apply=()=>{
    const visible=desktop.matches&&!document.body.classList.contains('studio-focused')&&!document.body.classList.contains('preview-mode');
    if(!visible&&dragging){dragging=null;document.body.classList.remove('conversation-resizing');}
    handle.hidden=!visible;
    conversation.style.setProperty('--conversation-composer-max',availableHeight()+'px');
    conversation.classList.toggle('composer-space-tight',visible&&availableHeight()<minimumHeight());
    const height=clampHeight(preferences.composerHeight);
    conversation.classList.toggle('composer-height-custom',visible&&typeof preferences.composerHeight==='number'&&Number.isFinite(preferences.composerHeight));
    if(typeof preferences.composerHeight==='number'&&Number.isFinite(preferences.composerHeight))conversation.style.setProperty('--conversation-composer-height',height+'px');
    else conversation.style.removeProperty('--conversation-composer-height');
    const actual=typeof preferences.composerHeight==='number'&&Number.isFinite(preferences.composerHeight)?height:defaultHeight();
    handle.setAttribute('aria-valuemin',String(Math.min(minimumHeight(),availableHeight())));handle.setAttribute('aria-valuemax',String(availableHeight()));handle.setAttribute('aria-valuenow',String(Math.round(actual)));handle.setAttribute('aria-valuetext',Math.round(actual)+' 像素');
  };
  const finish=(cancel=false)=>{if(!dragging)return;if(cancel)preferences=dragging.original;dragging=null;document.body.classList.remove('conversation-resizing');apply();if(!cancel)save();};
  handle.addEventListener('pointerdown',event=>{if(!desktop.matches||event.button!==0)return;event.preventDefault();const current=defaultHeight();dragging={id:event.pointerId,y:event.clientY,height:current,original:{...preferences}};handle.setPointerCapture(event.pointerId);document.body.classList.add('conversation-resizing');});
  handle.addEventListener('pointermove',event=>{if(!dragging||event.pointerId!==dragging.id)return;preferences.composerHeight=clampHeight(dragging.height+dragging.y-event.clientY);apply();});
  handle.addEventListener('pointerup',()=>finish());handle.addEventListener('lostpointercapture',()=>finish());handle.addEventListener('pointercancel',()=>finish(true));
  handle.addEventListener('dblclick',()=>{preferences.composerHeight=null;apply();save();});
  document.querySelector('#expand-input')?.addEventListener('click',()=>{preferences.composerHeight=null;apply();save();});
  handle.addEventListener('keydown',event=>{if(!desktop.matches||!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();const current=clampHeight(preferences.composerHeight),delta=event.shiftKey?48:16;preferences.composerHeight=event.key==='Home'?150:event.key==='End'?420:clampHeight(current+(event.key==='ArrowUp'?delta:-delta));apply();save();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&dragging){event.preventDefault();finish(true);}},true);window.addEventListener('blur',()=>finish(true));window.addEventListener('resize',apply);
  const observer=new ResizeObserver(apply);observer.observe(conversation);
  for(const child of conversation.children)if(child!==messages&&child!==composer)observer.observe(child);
  new MutationObserver(apply).observe(document.body,{attributes:true,attributeFilter:['class','data-course-state']});apply();
  window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
}
