import {installPlanner,delivery} from './planner.js';
import {createPicker,bindResources,resourceActions} from './picker.js';
import {portal,illustration,bindSample} from './home.js';
import {e,materialLabel,authView,teacherView,studentView,inviteCode} from './views.js';
const $=id=>document.getElementById(id),state={page:'home',style:'blue',user:null,csrf:'',subjects:[],data:null,semesterId:null,courseId:null,tab:'plan',classFilter:'',authMode:'login',version:''};let formAction=null,viewerEntries=[],generation=0,toastTimer;
try {
 const theme=localStorage.getItem('workshop-theme');
 if(['blue','forest','night'].includes(theme)) state.style=theme;
} catch {}
let pendingCode=/^#join=([0-9a-f]{16})$/i.exec(location.hash)?.[1];
if(pendingCode)history.replaceState(null,'',location.pathname+location.search);
const landing={demo:'lab',manage:'courses',all:'home'};
const modeParam=new URLSearchParams(location.search).get('mode');
const entryPage=Object.hasOwn(landing,modeParam)?landing[modeParam]:'home';
if(modeParam)history.replaceState(null,'',location.pathname);
async function api(path,data,method=data===undefined?'GET':'POST'){
 const headers={};if(state.csrf)headers['X-CSRF-Token']=state.csrf;let body;if(data instanceof File){headers['Content-Type']=data.name.toLowerCase().endsWith('.zip')?'application/zip':'application/json';body=data;}else if(data!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(data);}
 const response=await fetch('/api/'+path,{method,headers,body});let value;try{value=await response.json();}catch{throw Error('服务返回了无法读取的响应。');}if(!response.ok){if(response.status===401&&state.user){state.user=null;state.csrf='';generation++;render();}throw Error(value.error||'操作未完成。');}return value;
}
function error(value){$('error-message').textContent=value.message||String(value);if(!$('error-dialog').open)$('error-dialog').showModal();}
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4000);}
function sendTheme(){
 const frame=document.querySelector('iframe.editor');
 if(frame)frame.contentWindow.postMessage({type:'workshop-theme',theme:state.style},new URL(state.workbenchURL).origin);
}
window.addEventListener('message',async event=>{
 const frame=document.querySelector('iframe.editor');
 if(!frame||event.source!==frame.contentWindow||event.origin!==new URL(state.workbenchURL).origin)return;
 const message=event.data;
 if(message?.type==='workshop-immersive'&&typeof message.active==='boolean')document.body.classList.toggle('immersive',message.active);
 if(message?.type==='workshop-attach'&&typeof message.projectId==='string'){
   try{
     const data=await api('dashboard');
     if(document.querySelector('iframe.editor')!==frame)return;
     state.data=data;
     await actions.associate(['project',message.projectId,message.versionId||''].join('|'));
   }catch(err){error(err);}
 }
});
function render(){
 document.body.classList.remove('immersive');
 const integrated=state.user?.role==='teacher' && state.integrated && !!state.data;
 document.body.classList.toggle('unified',!!integrated);
 document.body.classList.toggle('portal-login',!!state.integrated&&!state.user);
 document.body.dataset.theme=state.style;
 if(integrated){
   const template=document.createElement('template');
   template.innerHTML=portal(state);
   const target=template.content.querySelector('.portal-body'),requested=target.querySelector('iframe.editor');
   let workspace=document.querySelector('.workspace');
   if(!workspace){
     $('content').replaceChildren(template.content);
     workspace=document.querySelector('.workspace');
   }else{
     const old=workspace.querySelector('.portal-body:not([hidden])');
     if(old){
       const frame=old.querySelector('iframe.editor');
       if(frame){old.hidden=true;frame.className='parked-editor';}
       else old.remove();
     }
     document.querySelector('.rail').replaceWith(template.content.querySelector('.rail'));
     workspace.querySelector('.portal-head').replaceWith(template.content.querySelector('.portal-head'));
     workspace.querySelector('.area-tabs')?.remove();
     const tabs=template.content.querySelector('.area-tabs');
     if(tabs)workspace.querySelector('.portal-head').after(tabs);
     const existing=requested&&[...workspace.querySelectorAll('.parked-editor')].find(f=>f.src===requested.src);
     if(existing){existing.className='editor';existing.parentElement.hidden=false;}
     else workspace.append(target);
   }
   const frame=workspace.querySelector('iframe.editor');
   if(frame){if(frame.onload)sendTheme();else frame.onload=sendTheme;}
   bindSample($('content'),state);
   const guide=$('first-guide');
   if(guide){
     const key='campus-guide-'+state.user.id;
     try{guide.open=!localStorage.getItem(key);}catch{guide.open=true;}
     guide.ontoggle=()=>{try{localStorage.setItem(key,'seen');}catch{}};
     $('skip-guide').onclick=()=>{guide.open=false;};
   }
   if($('warmup'))$('warmup').onclick=()=>{
     const panel=$('warmup-panel');
     panel.hidden=!panel.hidden;
     $('warmup').setAttribute('aria-expanded',String(!panel.hidden));
   };
   const toggle=$('menu-toggle');
   toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded')!=='true'));
   toggle.closest('.rail').onkeydown=event=>{
     if(event.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){
       toggle.setAttribute('aria-expanded','false');toggle.focus();
     }
   };
   $('portal-style').onchange=event=>{
     state.style=event.target.value;
     try{localStorage.setItem('workshop-theme',state.style);}catch{}
     document.body.dataset.theme=state.style;
     const art=document.querySelector('.welcome-banner .cover-art');
     if(art)art.outerHTML=illustration(state.style);
     sendTheme();
   };
   $('term-select').onchange=event=>{
     state.semesterId=event.target.value;
     state.courseId=null;state.tab='plan';state.week=0;state.date=null;state.filterDate=null;state.month=null;
     if(['studio','lab'].includes(state.page)) {state.page='courses';}
     render();
   };
   if($('asset-search'))bindResources(state,$);
   return;
 }
 $('account-nav').innerHTML=state.user?`${state.user.role==='teacher'?`<a href="${e(state.workbenchURL)}" target="_blank" rel="noopener noreferrer" class="text-button">本机备课</a>`:''}<button data-action="profile" class="account-button">${e(state.user.name)}<small>${state.user.role==='teacher'?'教师':'学生'}</small></button><button data-action="logout" class="text-button">退出</button>`:`${state.integrated?'<a class="text-button" href="'+e(state.workbenchURL)+'">直接进入本机备课</a><small>未登录时保存的项目与讲稿对同目录教师可见。个人备课请先登录。</small>':''}<span class="version">v${e(state.version)}</span>`;
 $('content').innerHTML=!state.user?authView(state.authMode):!state.data?'<p class="loading">正在读取课程…</p>':state.user.role==='teacher'?teacherView(state):studentView(state);
 if(state.user?.role==='student'&&state.data&&pendingCode){const code=pendingCode;pendingCode='';actions.join(code);}
 if(!state.user&&state.integrated)document.querySelector('.intro-flow').outerHTML=illustration('blue');
}
let refreshId=0;
async function refresh(){
 const ticket=generation,request=++refreshId;
 let data;
 try{data=await api('dashboard');}catch(err){
   if(ticket!==generation||request!==refreshId)return;
   if(!state.data)$('content').innerHTML='<div class="empty"><h2>教学数据加载失败</h2><button data-action="refresh">重新加载</button></div>';
   else if($('asset-result'))$('asset-result').textContent='资源加载失败，已保留原列表，请刷新重试。';
   throw err;
 }
 if(ticket!==generation||request!==refreshId||!state.user)return;state.data=data;if(state.user.role==='teacher'&&!data.semesters.some(t=>t.id===state.semesterId)){const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());state.semesterId=(data.semesters.find(t=>t.startDate<=now&&now<=t.endDate)||data.semesters[0])?.id||null;state.courseId=null;}render();}
async function bootstrap(){const value=await api('bootstrap');state.user=value.user;state.csrf=value.csrfToken||'';state.subjects=value.subjects;state.version=value.app.version;state.workbenchURL=value.app.workbenchURL;state.integrated=value.app.integrated;state.studentURL=value.app.studentURL;state.page=entryPage;render();if(state.user)await refresh();}
function input(name,label,type='text',extra='',value=''){return `<label>${label}<input name="${name}" type="${type}" ${extra} value="${e(value)}"></label>`;}
function select(name,label,options,value=''){return `<label>${label}<select name="${name}" aria-label="${e(label)}" required>${options.map(o=>`<option value="${e(o.id)}" ${o.id===value?'selected':''}>${e(o.name||o.title)}</option>`).join('')}</select></label>`;}
function form(title,html,action,submit='保存'){$('form-title').textContent=title;$('action-form').innerHTML=html+`<div class="dialog-footer"><button type="button" data-action="close-form" class="secondary">取消</button><button type="submit">${submit}</button></div>`;formAction=action;$('form-dialog').showModal();setTimeout(()=>$('action-form').querySelector('input,select')?.focus(),0);}
let reading=null;
window.addEventListener('message',event=>{
 const session=reading,frame=$('material-frame');
 if(!session||event.source!==frame.contentWindow||event.origin!==session.origin||event.data?.type!=='workshop-reading'||event.data.key!==session.key)return;
 const {page,question,correct}=event.data;
 session.queue=session.queue.then(()=>reading===session||state.user?.id===session.userId?api('publications/'+session.id+'/progress',{page,question,correct,generation:session.generation}):null).catch(()=>{if(reading===session)toast('阅读位置未保存，请检查连接或重新打开材料。');});
});
async function openViewer(result,title,publication=null,start=1){
 reading=null;
 if(publication){
   const url=new URL(result.url);
   reading={id:publication.id,userId:state.user.id,generation:publication.generation,origin:url.origin,key:crypto.randomUUID(),queue:Promise.resolve()};
   url.searchParams.set('reader',location.origin);url.searchParams.set('readingKey',reading.key);url.hash='slide-'+start;
   result.url=url.href;result.entries[0].url=url.href;
 }viewerEntries=result.entries;$('viewer-title').textContent=title;$('viewer-entry').innerHTML=viewerEntries.map((item,i)=>`<option value="${i}">${e(item.title)}</option>`).join('');$('material-frame').src=result.url;if(!$('viewer').open)$('viewer').showModal();}
$('viewer-entry').onchange=()=>{$('material-frame').src=viewerEntries[Number($('viewer-entry').value)]?.url||'about:blank';};
$('viewer').addEventListener('close',async()=>{const session=reading;reading=null;$('material-frame').src='about:blank';await session?.queue;if(state.user?.role==='student')refresh().catch(error);});
$('action-form').onsubmit=async event=>{
 event.preventDefault();
 const form=event.currentTarget,handler=formAction,ticket=generation;
 const submit=event.submitter||form.querySelector('[type=submit]');
 if(!handler||!submit||submit.disabled||form.dataset.submitting==='true')return;
 form.dataset.submitting='true';
 const values=Object.fromEntries(new FormData(form)),label=submit.textContent;
 submit.disabled=true;
 submit.textContent=({保存:'保存中…',发布:'发布中…',导入:'导入中…',关联:'关联中…',加入:'加入中…'})[label]||'处理中…';
 try{
   await handler(values,submit.dataset.next);
   if(ticket!==generation)return;
   if(submit.isConnected&&$('form-dialog').open)$('form-dialog').close();
   if(state.user&&!$('form-dialog').open)await refresh();
 }catch(err){
   if(ticket===generation&&submit.isConnected){
     submit.disabled=false;submit.focus();error(err);
   }
 }finally{delete form.dataset.submitting;submit.disabled=false;submit.textContent=label;}
};
document.addEventListener('submit',async event=>{
 if(event.target.id!=='auth-form')return;event.preventDefault();const form=event.target,submit=form.querySelector('[type=submit]');submit.disabled=true;try{const value=await api('auth/'+(form.dataset.mode==='register'?'register':'login'),Object.fromEntries(new FormData(form)));state.user=value.user;state.csrf=value.csrfToken;Object.assign(state,{data:null,semesterId:null,courseId:null,page:entryPage,tab:'plan',week:0,date:null,filterDate:null,projectId:null,present:false,classFilter:'',studentCourse:'',sampleValue:5,assetFilters:null,blank:false});generation++;render();await refresh();}catch(err){error(err);submit.disabled=false;}
});
function showEditor(id,present=false) {
  if(!state.integrated){window.location.href=state.workbenchURL;return;}
  Object.assign(state,{page:'studio',projectId:id,present});
  render();
}
const actions={
 ...installPlanner({state,form,input,select,api,toast,$}),
 attach:createPicker({state,form,api,toast,$,error,openViewer,refresh,publish:id=>actions.publish(id)}),
 ...delivery({state,form,api,toast,$,input,select,refresh}),
 ...resourceActions({state,form,api,input,$,toast,refresh}),
 blank(){Object.assign(state,{page:'lab',projectId:'',blank:true,present:false});render();},
 'edit-project'(id){Object.assign(state,{page:'lab',projectId:id,blank:false,present:false});render();},
 async page(page) {
   state.scrolls??={};
   state.scrolls[state.page]=window.scrollY;
   state.projectId='';state.present=false;state.blank=false;
   if(page==='studio'){showEditor('');return;}
   Object.assign(state,{page,tab:'plan',courseId:null,date:null,filterDate:null,week:0,month:null,calendarMode:'week'});
   if(['lab','templates','experiments','knowledge','models'].includes(page)){
     ++refreshId;render();window.scrollTo(0,state.scrolls[page]||0);return;
   }
   await refresh();
   window.scrollTo(0,state.scrolls[page]||0);
 },
 day(date){state.date=date;render();},
 month(month){state.calendarMode='month';state.month=month;state.filterDate=null;render();},
 week(no){state.calendarMode='week';state.week=Number(no);state.filterDate=null;render();},
 'filter-date'(date){state.filterDate=state.filterDate===date?null:date;render();},
 studio(id){showEditor(id);},
 present(id){showEditor(id,true);},
 'go-lesson'(id){
   const lesson=state.data.lessons.find(l=>l.id===id);
   Object.assign(state,{page:'courses',courseId:lesson.courseId,tab:'plan'});render();
   document.querySelector('[data-action="edit-lesson"][data-id="'+id+'"]')?.scrollIntoView({block:'center'});
 },
 async teach(id){
   const data=state.data, links=data.lessonMaterials.filter(l=>l.lessonId===id), ticket=generation;
   if(links.length===1) return actions['preview-material'](links[0].materialId);
   if(!links.length)return actions.attach(id);
   const sets=await Promise.all(links.map(async link=>{
     const material=data.materials.find(m=>m.id===link.materialId);
     const preview=await api('materials/'+link.materialId+'/preview',{});
     return preview.entries.map(entry=>({...entry,title:material.title+' · '+entry.title}));
   }));
   const entries=sets.flat();
   if(ticket===generation)await openViewer({entries,url:entries[0].url},data.lessons.find(l=>l.id===id).title);
 },
 'close-form':()=>{$('form-dialog').close();},'close-error':()=>{$('error-dialog').close();},'close-viewer':()=>{$('viewer').close();},
 'auth-mode':id=>{state.authMode=id;render();},
 async logout(){await api('auth/logout',{});generation++;state.user=null;state.data=null;state.csrf='';state.authMode='login';$('viewer').close();$('form-dialog').close();render();},
 profile(){form('个人资料',input('name','姓名','text','required maxlength="60"',state.user.name)+`<details class="password-change"><summary>修改密码</summary>${input('currentPassword','当前密码','password','autocomplete="current-password" maxlength="128"')}${input('newPassword','新密码','password','autocomplete="new-password" minlength="10" maxlength="128"')}</details>`,async values=>{const data={name:values.name};if(values.newPassword){data.currentPassword=values.currentPassword;data.newPassword=values.newPassword;}const result=await api('profile',data,'PATCH');if(result.loggedOut){state.user=null;state.data=null;state.csrf='';generation++;$('form-dialog').close();render();toast('密码已更新，请重新登录。');}else state.user=result.user;});},
 semester(id){state.semesterId=id;state.courseId=null;state.tab='plan';render();},course(id){state.courseId=id;state.tab='plan';render();},tab(id){state.tab=id;render();},library(){state.tab='library';state.courseId=null;render();},'class-filter'(id){state.classFilter=id;render();},refresh,
 'new-semester'(){form('创建学期',input('name','学期名称','text','required maxlength="80" placeholder="2026–2027学年春季"')+`<div class="form-grid">${input('startDate','开始日期','date','required')}${input('endDate','结束日期','date','required')}</div>`,async values=>{const {semester}=await api('semesters',values);state.semesterId=semester.id;state.courseId=null;state.tab='plan';state.page='courses';state.week=0;state.filterDate=null;state.date=null;});},
 'new-class'(){form('创建教学班',input('name','教学班名称','text','required maxlength="80" placeholder="例如：网安2026级1班"'),values=>api('classes',{...values,courseId:state.courseId}));},
 import(){form('导入备课材料','<label>课程文件<input name="file" type="file" accept=".json,.zip" required></label>',async values=>{if(!values.file?.size)throw Error('请选择工作台导出的课程JSON或完整课程ZIP。');if(values.file.size>64*1024*1024)throw Error('课件包最大64MB。');await api('materials/import',values.file);if(state.integrated)state.page='library';toast('课件已加入你的资料库。');},'导入');},
 async 'lesson-progress'(id) {
  const lesson = state.data.lessons.find(item => item.id === id);
  if (!lesson) return;
  const ticket = generation;
  await api(`lessons/${id}/progress`, { completed: !lesson.completedAt }, 'PATCH');
  if (ticket === generation && state.user) await refresh();
 },
 async revoke(id){const p=state.data.publications.find(p=>p.id===id);form('撤回材料',`<p>撤回后，该教学班无法继续在线访问或下载此材料。已下载到学生本地的文件无法删除。</p>`,()=>api(`publications/${p.id}/revoke`,{}),'确认撤回');},
 async 'preview-material'(id){const m=state.data.materials.find(m=>m.id===id),ticket=generation;const preview=await api(`materials/${id}/preview`,{});if(ticket===generation)await openViewer(preview,m.title);},
 async 'open-publication'(id,start){const p=state.data.publications.find(p=>p.id===id),ticket=generation;const result=await api('publications/'+id+'/open',{});if(ticket===generation)await openViewer(result,p.title+' · '+materialLabel(p),p,start===1?1:p.lastPage||1);},
 async 'check-practice'(id){
   const p=state.data.publications.find(p=>p.id===id),box=document.querySelector('[data-publication="'+CSS.escape(id)+'"] details');
   const input=box.querySelector('input'),answer=input.value,status=box.querySelector('[role=status]');
   const ticket=box.dataset.inputVersion||'0',history=box.querySelector('details');
   const submissionId=box.dataset.retry||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
   box.dataset.retry=submissionId;
   status.textContent='正在核对本次答案';
   const valid=()=>box.isConnected&&ticket===(box.dataset.inputVersion||'0')&&answer===input.value&&box.dataset.retry===submissionId;
   try{
     const result=await api('publications/'+id+'/answer',{generation:p.generation,answer,submissionId});
     if(!box.isConnected)return;
     history.hidden=false;history.querySelector('p').textContent=answer+' · '+result.message;
     if(valid()){delete box.dataset.retry;status.textContent=result.message;}
   }catch(err){if(valid())status.textContent=(err instanceof TypeError?'网络连接中断，结果尚未确认。':err.message)+' 可重试本次提交。';}
 },
 'restart-publication'(id){return actions['open-publication'](id,1);},
 'show-invite'(id){
   const group=state.data.classes.find(c=>c.id===id);
   if(!group?.active||!state.studentURL)throw Error('当前课堂暂时无法邀请。');
   const url=state.studentURL+'#join='+group.joinCode;
   form('邀请学生加入'+group.name,inviteCode(url)+input('url','课堂邀请链接','text','readonly',url)+'<p>学生扫码后登录教学空间，确认即可加入。</p>',async()=>{},'完成');
 },
 join(code=''){form('加入课堂',input('code','教师提供的邀请码','text','required maxlength="16" minlength="16" autocomplete="off"',code),values=>api('classes/join',values),'加入');},
 async members(id){const {members}=await api(`classes/${id}/members`);$('form-title').textContent=state.data.classes.find(c=>c.id===id).name+' · 学生';$('action-form').innerHTML=`<div class="members-list">${members.length?members.map(m=>`<div class="member-row"><div><strong>${e(m.name)}</strong><small>${e(m.login)}${m.active?'':' · 已移出'}</small></div><button type="button" class="secondary" data-action="${m.active?'remove-member':'restore-member'}" data-id="${id}|${m.studentId}">${m.active?'移出':'恢复'}</button></div>`).join(''):'<p class="muted">还没有学生加入。</p>'}</div><div class="dialog-footer"><button type="button" data-action="close-form">完成</button></div>`;formAction=null;if(!$('form-dialog').open)$('form-dialog').showModal();},
 async 'remove-member'(id){const[classId,studentId]=id.split('|');await api(`classes/${classId}/members/${studentId}`,{active:false},'PATCH');await refresh();await actions.members(classId);},
 async 'restore-member'(id){const[classId,studentId]=id.split('|');await api(`classes/${classId}/members/${studentId}`,{active:true},'PATCH');await refresh();await actions.members(classId);},
 async 'copy-code'(code){try{await navigator.clipboard.writeText(code);toast('邀请码已复制。');}catch{form('课堂邀请码',input('code','复制邀请码','text','readonly',code),async()=>{},'完成');}},
 'rotate-code'(id){form('更换邀请码','<p>更换后旧邀请码不能再用于加入，已加入的学生保留。</p>',()=>api(`classes/${id}/code`,{}),'更换');},
 'archive-class'(id){form('归档课堂','<p>归档后暂停新成员加入和学生在线领取，可随时恢复。</p>',()=>api(`classes/${id}`,{active:false},'PATCH'),'归档');},
 'restore-class':async id=>{await api(`classes/${id}`,{active:true},'PATCH');await refresh();}
};
document.addEventListener('change',event=>{
 if(event.target.id==='student-course'){state.studentCourse=event.target.value;state.classFilter='';render();}
});
document.addEventListener('click',async event=>{const button=event.target.closest('[data-action]');if(!button||button.disabled||button.getAttribute('aria-disabled')==='true')return;const fn=actions[button.dataset.action];if(!fn)return;button.setAttribute('aria-disabled','true');try{await fn(button.dataset.id||'');}catch(err){error(err);}finally{button.removeAttribute('aria-disabled');}});
setInterval(()=>{if(state.user?.role==='student'&&!document.querySelector('dialog[open]')&&!document.activeElement?.matches('input,select,textarea'))refresh().catch(()=>{});},30000);
bootstrap().catch(error);

document.addEventListener('input',event=>{
 const box=event.target.closest('[data-publication] details');
 if(!box||!event.target.matches('input'))return;
 box.dataset.inputVersion=String(Number(box.dataset.inputVersion||0)+1);
 delete box.dataset.retry;
 box.querySelector('[role=status]').textContent='答案已修改，尚未提交';
});
