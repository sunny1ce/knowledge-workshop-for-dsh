import {workbench} from '/app.js';

const embedded=window.self!==window.top;
const hostOrigin=embedded?(location.ancestorOrigins?.[0]||(document.referrer?new URL(document.referrer).origin:null)):null;
if (embedded) {
  document.body.classList.add('embedded-focus');
  addEventListener('message',event=>{
    if(event.source===parent&&(!hostOrigin||event.origin===hostOrigin)&&event.data?.type==='workshop-theme'&&['blue','forest','night'].includes(event.data.theme))
      document.body.dataset.theme=event.data.theme;
  });
  document.querySelector('.brand').href = '/focus/?inside=1';
  const original = document.querySelector('.original-site');
  original.target = '_blank';
  original.rel = 'noopener noreferrer';
  original.setAttribute('aria-label', '在新标签页打开原版工作台');
}

const $=id=>document.getElementById(id);
let view='preparation',inspecting=false,selection=null,token='',inspectOrigin='',previewBase='',selectionSequence=0;
let awaitingDelivery=false,revisionRun=null,entryBeforeRevision=null,lastCourseId=null,lastVersion=null,loadingInspection=false;
let bridgeKey='',bridgeBase='',bridgePromise=null,bridgeRequest=0,bridgeReadyTimer;
let textSaving=false;
function textEditControls(active){$('text-edit-actions').hidden=!active;$('regional-form').hidden=active;$('edit-text').disabled=active;$('save-text').disabled=false;$('cancel-text').disabled=false;}
const regionalDraftKey=()=> 'workshop-region-draft-'+workbench.course?.id;
function saveRegionalDraft(){try{localStorage.setItem(regionalDraftKey(),$('regional-prompt').value);}catch{}}
$('regional-prompt').addEventListener('input',saveRegionalDraft);
const initialVersions=new Map();
const picker=$('preview-kind');$('classroom-picker').append(picker);
const versionLabel=document.createElement('label');versionLabel.textContent='历史版本';versionLabel.append($('version'));
$('classroom-tool-content').append(versionLabel,$('material-actions'),document.querySelector('.delivery-section'));
const stage=$('preview');
let initialSlide=Number(new URLSearchParams(location.search).get('slide'));
const labLink=document.createElement('a');
labLink.className='lab-link';labLink.href='/focus/lab/'+(window.top===window.self?'':'?inside=1');
labLink.textContent='微实验库与动态课件';
$('course-picker').querySelector('h2').after(labLink);
const compose=labLink.cloneNode(true);
compose.textContent='逐页编排';
compose.onclick=()=>{compose.href=labLink.href+(labLink.search?'&':'?')+'course='+workbench.course.id;};
$('classroom-tool-content').prepend(compose);
const presenterButton=document.createElement('button');
presenterButton.id='open-presenter';presenterButton.type='button';presenterButton.className='soft-button';
presenterButton.textContent='双屏授课 · 打开教师窗口';
$('classroom-tool-content').prepend(presenterButton);
const exitProjection=document.createElement('button');
exitProjection.id='exit-projection';exitProjection.textContent='退出投影';exitProjection.hidden=true;
document.body.append(exitProjection);
let presenter=null,slideNumber=1;
function endPresenter(){
  const previous=presenter;presenter=null;
  if(!previous)return;
  clearInterval(previous.timer);
  if(!previous.win.closed)previous.win.close();
  document.body.classList.remove('projecting');exitProjection.hidden=true;
  send('projection',{active:false});
}
function updatePresenter(){
  const session=presenter;
  if(!session?.outline||session.win.closed)return;
  const {outline,heading,position,notes,next,back,forward,select}=session;
  const page=outline.slides[slideNumber-2],guide=page?.teaching;
  const total=outline.slides.length+1;
  position.textContent='第 '+slideNumber+' / '+total+' 页 · '+(page?'本页 '+page.minutes:'全课 '+outline.durationMinutes)+' 分钟';
  heading.textContent=page?.title||outline.title;
  const parts=page?[guide?.script,page.notes]:outline.objectives;
  for(const q of guide?.checks||[])parts.push('课堂提问　'+q.question+'\n参考答案　'+q.answer);
  for(const m of guide?.misconceptions||[])parts.push('易错点　'+m.mistake+'\n纠正　'+m.correction);
  if(guide?.transition)parts.push('过渡语　'+guide.transition);
  notes.textContent=[...new Set(parts.filter(Boolean))].join('\n\n')||'本页未填写讲稿。';
  notes.scrollTop=0;
  next.textContent=slideNumber===total?'已到最后一页':'下一页　'+outline.slides[slideNumber-1].title;
  back.disabled=slideNumber===1;forward.disabled=slideNumber===total;select.value=String(slideNumber);
}
presenterButton.onclick=async()=>{
  if(presenter&&!presenter.win.closed){presenter.win.focus();return;}
  if(!bridgeBase||stage.dataset.inspector!=='ready')return workbench.showError('请等课件加载完成后再打开教师窗口。');
  const win=window.open('','_blank','popup,width=540,height=760');
  if(!win)return workbench.showError('浏览器拦截了教师窗口。请允许此站点弹出窗口后重试。');
  const session=presenter={win,key:bridgeKey};
  const doc=win.document;doc.title='教师讲稿 · '+workbench.course.title;
  const sheet=doc.createElement('link');sheet.rel='stylesheet';sheet.href=location.origin+'/focus/lab.css';doc.head.append(sheet);
  doc.body.className='presenter';
  function node(parent,tag,text,id){
    const el=doc.createElement(tag);el.textContent=text;if(id)el.id=id;parent.append(el);return el;
  }
  const message=node(doc.body,'p','正在读取本版讲稿…');
  win.addEventListener('pagehide',()=>{if(presenter===session)endPresenter();},{once:true});
  try{
    const {outline}=await workbench.api('courses/'+session.key.split('/')[0]+'/versions/'+session.key.split('/')[1]+'/outline');
    if(presenter!==session||win.closed)return;
    if(view!=='classroom'||bridgeKey!==session.key)return endPresenter();
    session.outline=outline;stopInspection();$('classroom-tools').open=false;
    if(picker.value!=='presentation.html'){picker.value='presentation.html';slideNumber=1;loadBridgeEntry(picker.value);}
    message.textContent='教师窗口 · 请拖到非投影屏幕，避免学生看到讲稿。';
    const timerBar=node(doc.body,'div','');timerBar.className='row';
    const clock=node(timerBar,'strong','00:00','clock');
    let started=performance.now(),elapsed=0;
    const tick=()=>{
      if(win.closed){if(presenter===session)endPresenter();return;}
      const seconds=Math.floor((elapsed+(started==null?0:performance.now()-started))/1000);
      clock.textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
    };
    const pause=node(timerBar,'button','暂停');
    pause.onclick=()=>{
      if(started==null){started=performance.now();pause.textContent='暂停';}
      else{elapsed+=performance.now()-started;started=null;pause.textContent='继续';}
      tick();
    };
    node(timerBar,'button','归零').onclick=()=>{elapsed=0;started=performance.now();pause.textContent='暂停';tick();};
    session.timer=setInterval(tick,500);
    session.position=node(doc.body,'p','','presenter-position');
    session.heading=node(doc.body,'h2','');
    session.notes=node(doc.body,'div','','presenter-notes');
    session.next=node(doc.body,'p','','presenter-next');
    const bar=node(doc.body,'div','');bar.className='row';
    session.back=node(bar,'button','上一页');
    session.select=node(bar,'select','');session.select.setAttribute('aria-label','跳转到页面');
    [outline.title,...outline.slides.map(s=>s.title)].forEach((title,i)=>session.select.add(new win.Option((i+1)+' · '+title,i+1)));
    session.forward=node(bar,'button','下一页');session.forward.className='primary';
    session.back.onclick=()=>send('go-slide',{page:slideNumber-1});
    session.forward.onclick=()=>send('go-slide',{page:slideNumber+1});
    session.select.onchange=()=>send('go-slide',{page:Number(session.select.value)});
    node(doc.body,'button','结束双屏授课').onclick=endPresenter;
    win.addEventListener('keydown',e=>{
      if(e.target.closest?.('select')||e.altKey||e.metaKey||e.ctrlKey)return;
      if(['ArrowLeft','PageUp','ArrowRight','PageDown'].includes(e.key)){
        e.preventDefault();(['ArrowLeft','PageUp'].includes(e.key)?session.back:session.forward).click();
      }
    });
    document.body.classList.add('projecting');exitProjection.hidden=false;
    send('projection',{active:true});send('current-slide');updatePresenter();
  }catch(error){endPresenter();workbench.showError(error);}
};
exitProjection.onclick=endPresenter;
addEventListener('pagehide',endPresenter);
document.querySelector('.course-heading-actions').append($('enter-classroom'));
function isLatest(){return workbench.selectedVersion===workbench.course?.versions.at(-1)?.id;}
function setView(next){
  if(next==='classroom'&&!workbench.preview.url)return;
  if(hostOrigin)parent.postMessage({type:'workshop-immersive',active:next==='classroom'},hostOrigin);
  view=next;document.body.dataset.focusView=next;$('classroom-header').hidden=next!=='classroom';
  if(next==='preparation'){endPresenter();stopInspection();}
  if(next==='classroom'){document.querySelector('.materials').scrollTop=0;document.body.classList.remove('preview-mode','chat-collapsed');connectPreview().catch(workbench.showError);}
  else {$('prompt').focus();}
}
function clearSelection(){selectionSequence++;selection=null;textEditControls(false);$('selected-element').hidden=true;$('edit-text').hidden=true;$('edit-text').disabled=false;$('apply-revision').disabled=true;$('select-parent').disabled=true;$('inspector-state').textContent='点击课堂中的一个区域';send('clear');}
function send(type,data={}){if(inspectOrigin&&token)stage.contentWindow?.postMessage({channel:'workshop-inspector',type,token,...data},inspectOrigin);}
function stopInspection(){
  send('active',{active:false});inspecting=false;loadingInspection=false;selectionSequence++;selection=null;
  textEditControls(false);
  document.body.classList.remove('inspecting');$('region-inspector').hidden=true;$('select-region').setAttribute('aria-pressed','false');
}
async function connectPreview(force=false){
  if(view!=='classroom'||!workbench.preview.url)return;
  const courseId=workbench.course.id,versionId=workbench.selectedVersion,key=courseId+'/'+versionId;
  if(bridgeKey===key&&bridgeBase){if(force)loadBridgeEntry(picker.value);return;}
  if(bridgePromise&&bridgeKey===key){await bridgePromise;if(force&&bridgeKey===key&&view==='classroom')loadBridgeEntry(picker.value);return;}
  const request=++bridgeRequest;bridgeKey=key;bridgeBase='';
  bridgePromise=(async()=>{
    const result=await workbench.api(`courses/${courseId}/versions/${versionId}/inspect?appearance=scula`);
    if(request!==bridgeRequest||courseId!==workbench.course?.id||versionId!==workbench.selectedVersion||view!=='classroom')return;
    bridgeBase=result.url;inspectOrigin=new URL(result.url).origin;token=crypto.randomUUID();
    loadBridgeEntry(picker.value);
  })();
  try{await bridgePromise;}finally{if(request===bridgeRequest)bridgePromise=null;}
}
function loadBridgeEntry(entry){
  if(!bridgeBase)return;
  const url=new URL(entry,bridgeBase);
  if(Number.isInteger(initialSlide)&&initialSlide>1&&entry==='presentation.html'){url.hash='slide-'+initialSlide;initialSlide=0;}
  url.searchParams.set('__inspect',token);stage.dataset.inspector='loading';stage.src=url.href;
  clearTimeout(bridgeReadyTimer);
  bridgeReadyTimer=setTimeout(()=>{if(stage.dataset.inspector==='loading'){$('inspector-state').textContent='本页未能启动区域检查';if(inspecting)workbench.showError('当前页面未能启动区域检查，请重新打开材料，或返回备课说明修改位置。');}},8000);
}
async function startInspection(){
  if(inspecting){stopInspection();return;}
  if(loadingInspection)return;
  if(!isLatest())return workbench.showError('请切换到最新版本后修改，或先从历史版本另建课程。');
  const courseId=workbench.course.id,versionId=workbench.selectedVersion,entry=picker.value;
  loadingInspection=true;
  try{
    await connectPreview();
    if(courseId!==workbench.course?.id||versionId!==workbench.selectedVersion||view!=='classroom')return;
    inspecting=true;document.body.classList.add('inspecting');$('region-inspector').hidden=false;$('select-region').setAttribute('aria-pressed','true');
    try{$('regional-prompt').value=localStorage.getItem(regionalDraftKey())||'';}catch{}
    clearSelection();$('region-progress').hidden=true;
    send('active',{active:true});
  }catch(error){workbench.showError(error);}finally{loadingInspection=false;}
}
addEventListener('message',async event=>{
  if(event.source!==stage.contentWindow||event.origin!==inspectOrigin||event.data?.channel!=='workshop-inspector'||event.data.token!==token)return;
  if(event.data.type==='slide'){
    const page=event.data.page;
    if(Number.isInteger(page)&&page>=1&&page<=(presenter?.outline?.slides.length+1||61)){
      slideNumber=page;updatePresenter();
    }
    return;
  }
  if(['ready','navigation'].includes(event.data.type)){
    if(presenter?.outline)send('projection',{active:true});
    stage.dataset.inspector='ready';clearTimeout(bridgeReadyTimer);
    if([...picker.options].some(o=>o.value===event.data.entry))picker.value=event.data.entry;
    send('active',{active:inspecting});return;
  }
  if(!inspecting)return;
  if(event.data.type==='text-change'){
    if(!selection||textSaving||event.data.selectionId!==selection.id)return;
    const target=selection;const currentToken=token;textSaving=true;$('save-text').disabled=true;$('cancel-text').disabled=true;$('text-edit-status').textContent='正在保存…';
    try{
      const result=await workbench.api(`courses/${target.courseId}/selection/text`,{selectionId:target.id,text:event.data.text});
      const same=target.courseId===workbench.course?.id&&target.versionId===workbench.selectedVersion&&selection===target&&inspecting&&view==='classroom'&&currentToken===token;
      workbench.updateCourse(result.course);
      if(!same)return;
      send('edit-end');textEditControls(false);$('inspector-state').textContent=result.unchanged?'文字没有变化':'文字已保存为新版本';stopInspection();
      const entry=target.entry;await workbench.renderVersions(true);
      if(target.courseId===workbench.course?.id&&view==='classroom'&&workbench.selectedVersion===result.course.versions.at(-1)?.id){if([...picker.options].some(o=>o.value===entry))picker.value=entry;await connectPreview(true);}
    }catch(error){if(currentToken===token&&selection===target){textEditControls(false);send('edit-cancel');workbench.showError(error);}}
    finally{textSaving=false;}
    return;
  }
  if(event.data.type==='escape'){stopInspection();return;}
  if(event.data.type!=='selected')return;
  const sequence=++selectionSequence,courseId=workbench.course?.id,versionId=workbench.selectedVersion;
  selection=null;$('apply-revision').disabled=true;$('inspector-state').textContent='正在定位源码…';
  try{
    const result=await workbench.api(`courses/${courseId}/selection`,{versionId,entry:event.data.entry,selection:event.data.selection});
    if(sequence!==selectionSequence||!inspecting||courseId!==workbench.course?.id||versionId!==workbench.selectedVersion)return;
    selection=result.selection;
    $('selected-element').hidden=false;$('selected-selector').textContent=selection.selector;$('selected-label').textContent=selection.label;
    $('selected-source').textContent=selection.source.file+(selection.source.field?' · '+selection.source.field:` : ${selection.source.startLine}–${selection.source.endLine}`);
    $('selected-code').textContent=selection.source.snippet;$('selected-resources').textContent=selection.resources.map(r=>r.file).join('、');
    $('inspector-state').textContent=selection.source.exact?'已定位源码':'已定位相关源码，动态元素需结合脚本';
    $('edit-text').hidden=!selection.textEdit?.supported;
    $('select-parent').disabled=false;$('apply-revision').disabled=false;$('regional-prompt').focus();
  }catch(error){if(sequence===selectionSequence){$('inspector-state').textContent='未能定位区域';workbench.showError(error);}}
});
$('select-region').onclick=startInspection;$('inspector-close').onclick=stopInspection;
$('clear-selection').onclick=clearSelection;$('select-parent').onclick=()=>send('parent');
$('edit-text').onclick=()=>{if(selection?.textEdit?.supported){textEditControls(true);$('text-edit-status').textContent='';$('inspector-state').textContent='直接编辑文字，完成后保存';send('edit-text',{selectionId:selection.id,value:selection.textEdit.text});}};
$('save-text').onclick=()=>send('edit-save');
$('cancel-text').onclick=()=>{if(textSaving)return;send('edit-cancel');textEditControls(false);$('inspector-state').textContent='已取消文字编辑';};
$('enter-classroom').onclick=()=>setView('classroom');$('back-preparation').onclick=()=>setView('preparation');
$('classroom-fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch(error){workbench.showError(error);}};
document.addEventListener('fullscreenchange',()=>{$('classroom-fullscreen').textContent=document.fullscreenElement?'退出全屏':'全屏';});
$('composer').addEventListener('submit',()=>{if($('prompt').value.trim())awaitingDelivery=true;},true);
for(const id of ['sample-tcp','sample-layers','sample-network','sample-identity','import-course-file'])$(id)?.addEventListener(id==='import-course-file'?'change':'click',()=>{awaitingDelivery=true;},true);
picker.addEventListener('change',()=>{stopInspection();if(view==='classroom')connectPreview(true).catch(workbench.showError);});
$('version').addEventListener('change',()=>{stopInspection();$('classroom-tools').open=false;});
$('regional-form').onsubmit=async event=>{
  event.preventDefault();if(!selection||!$('regional-prompt').value.trim()||workbench.course?.run?.status==='running')return;
  const target=selection,text=$('regional-prompt').value.trim();
  if(!isLatest()||target.courseId!==workbench.course?.id||target.versionId!==workbench.selectedVersion)return workbench.showError('版本已变化，请重新选择区域。');
  $('apply-revision').disabled=true;
  try{
    const {course}=await workbench.api(`courses/${target.courseId}/messages`,{text,task:'revise',workload:$('agent-workload').value,contextVersionId:target.versionId,selectionId:target.id});
    revisionRun={courseId:course.id,runId:course.run.id,baseVersion:target.versionId};entryBeforeRevision=target.entry;
    $('region-progress').hidden=false;$('region-progress').textContent='正在修改源码…';$('regional-cancel').hidden=false;
    workbench.updateCourse(course);workbench.renderConversation();
  }catch(error){workbench.showError(error);$('apply-revision').disabled=false;}
};
$('regional-cancel').onclick=async()=>{try{await workbench.api(`courses/${revisionRun.courseId}/cancel`,{});}catch(error){workbench.showError(error);}};
function update(){
  const course=workbench.course,preview=workbench.preview;
  if(presenter&&presenter.key!==course?.id+'/'+workbench.selectedVersion)endPresenter();
  if(!course)return;
  if(course.messages.at(-1)?.scope)awaitingDelivery=false;
  $('classroom-title').textContent=course.title;
  const ready=Boolean(preview.url&&preview.courseId===course.id&&preview.versionId===workbench.selectedVersion);
  $('enter-classroom').disabled=!ready;
  $('select-region').disabled=!ready||!isLatest()||course.archived||course.run?.status==='running';
  if(lastCourseId!==course.id){
    if(inspecting)stopInspection();
    lastCourseId=course.id;lastVersion=workbench.selectedVersion;initialVersions.set(course.id,course.versions.at(-1)?.id||null);
    if(view==='classroom')setView('preparation');
  }
  if(inspecting&&lastVersion&&lastVersion!==workbench.selectedVersion&&!revisionRun)stopInspection();
  lastVersion=workbench.selectedVersion;
  if(revisionRun&&revisionRun.courseId===course.id){
    const run=course.run;
    if(run?.id!==revisionRun.runId){revisionRun=null;stopInspection();}
    else if(run.status==='running'){$('region-progress').textContent=run.message||'正在修改源码…';}
    else if(ready&&preview.versionId!==revisionRun.baseVersion&&['completed','staged'].includes(run.status)){
      const entry=entryBeforeRevision;revisionRun=null;stopInspection();$('regional-prompt').value='';saveRegionalDraft();
      if([...picker.options].some(o=>o.value===entry))picker.value=entry;
      setView('classroom');
    }else if(run.status!=='running'&&run.status!=='completed'){
      $('region-progress').textContent=run.status==='cancelled'?'修改已停止':'本次修改未完成';$('regional-cancel').hidden=true;revisionRun=null;clearSelection();
    }else if(run.status==='completed'&&ready&&course.versions.at(-1)?.id===revisionRun.baseVersion){$('region-progress').textContent='本轮完成，未产生新版本';$('regional-cancel').hidden=true;revisionRun=null;clearSelection();}
  }
  if(awaitingDelivery&&ready&&course.run?.status!=='running'){
    const base=initialVersions.get(course.id);
    if((preview.versionId!==base&&['completed','staged'].includes(course.run?.status))||!course.run){awaitingDelivery=false;initialVersions.set(course.id,preview.versionId);setView('classroom');}
    else if(course.run?.task?.readOnly||['failed','limited','cancelled','interrupted'].includes(course.run?.status))awaitingDelivery=false;
  }
  if(ready&&view==='classroom')connectPreview().catch(workbench.showError);
}
document.addEventListener('workshop:updated',update);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&inspecting&&!document.querySelector('dialog[open]'))stopInspection();});
update();
