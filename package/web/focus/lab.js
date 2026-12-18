import {saveDraft,draftRecords} from './draft-storage.js';
import {pageBudget,allocateMinutes} from './timing.js';
import {experimentPlan,newDraft,publicPoints} from './experiment-plan.js';
// An already-running, older local service can still serve the original editor
// assets. Keep module composition usable until that service is restarted.
const {makeCanvas}=await import('./canvas.js').catch(()=>({makeCanvas:null}));
const $=id=>document.getElementById(id),inside=window.top!==window.self;
$('top').hidden=inside;document.body.classList.toggle('embedded',inside);
$('all').href='/campus/?mode=all';

const focus=query=>'/focus/?'+(inside?'inside=1&':'')+query;
const name=m=>({teacher:'自建',builtin:'内置',ai:'AI 生成'})[m.origin]||'课程模块';
let library=[],projects=[],draft,page=0,upload=null,timer,selected,loading=0,generated=false;
const query=new URLSearchParams(location.search);
const hostOrigin=inside?(location.ancestorOrigins?.[0]||(document.referrer?new URL(document.referrer).origin:null)):null;
const tellHost=data=>{if(hostOrigin)parent.postMessage(data,hostOrigin);};
addEventListener('message',e=>{
 if(inside&&(!hostOrigin||e.origin===hostOrigin)&&e.source===parent&&e.data?.type==='workshop-theme'&&['forest','night','blue'].includes(e.data.theme))
   document.body.dataset.theme=e.data.theme;
});
let draftKey,owner;
const compact=matchMedia('(max-width:700px)');
function panel(type,visible){
 const isPages=type==='pages',button=$('toggle-'+type);
 $(isPages?'page-panel':'tool-panel').hidden=!visible;
 document.querySelector('.grid').classList.toggle('hide-'+type,!visible);
 button.textContent=(visible?'收起':'展开')+(isPages?'目录':'工具');
 button.setAttribute('aria-expanded',String(visible));
}
for(const type of ['pages','tools']){
 const button=$('toggle-'+type);
 button.onclick=()=>panel(type,button.getAttribute('aria-expanded')!=='true');
 const size=$(type==='pages'?'page-size':'tool-size');
 size.oninput=()=>document.querySelector('.grid').style.setProperty('--'+type,size.value+'%');
 panel(type,!compact.matches);
 compact.addEventListener('change',()=>panel(type,!compact.matches));
}
addEventListener('beforeunload',event=>{
 if(dirty&&!generated){event.preventDefault();event.returnValue=true;}
});
addEventListener('pagehide',()=>{
 if(previewId)fetch('/api/rehearsal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({close:previewId}),keepalive:true}).catch(()=>{});
 if(!draft||generated)return;
 if(dirty)flushDraft();
 try{sessionStorage.setItem(draftKey,JSON.stringify(recoveryCopy()));}catch{}
});
// Persist a separate recovery copy per signed-in teacher and source project.
// Exported versions and classroom publications are never updated by autosave.
let saveTimer,dirty=false,changeNumber=0,activeSource='',activeVersion='',baseVersion='';
let workingCopy=crypto.randomUUID();
function recoveryCopy(){
 return {owner,project:activeSource,version:activeVersion,baseVersion,experiment:selected.id,
   workingCopy,versionNote:$('version-note').value,
   source:JSON.stringify(activeSource?[activeSource,activeVersion,workingCopy]:[draft.id]),
   draft,page,at:Date.now(),topic:$('topic').value,answers:$('answers').value,
   instruction:$('instruction').value,intent:$('intent').value};
}
function changed(){
 dirty=true;changeNumber++;clearTimeout(saveTimer);
 $('draft-status').textContent='保存草稿中…';
 saveTimer=setTimeout(flushDraft,450);
}
async function flushDraft(){
 if(!dirty||!draft||generated)return;
 const revision=changeNumber;
 clearTimeout(saveTimer);
 const data=structuredClone(recoveryCopy());
 try{
   await saveDraft(data);
   if(changeNumber===revision){
     dirty=false;
     $('draft-status').textContent='草稿已存 '+new Date(data.at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
   }
   return true;
 }catch{
   $('draft-status').textContent='草稿未保存';
   notice('浏览器无法保存草稿，请保存项目或另存副本。');
   return false;
 }
}
addEventListener('visibilitychange',()=>{if(document.hidden&&dirty)flushDraft();});
document.querySelector('.atelier').addEventListener('input',event=>{
 if(event.target.matches('#title,#slide-title,#points input,#notes,#audience,#prior,#objectives,#instruction,#topic,#answers,#version-note'))changed();
});
let templateRequest=0;
const slide=()=>draft?.slides[page];
const past=[],future=[];
function historyState(){
 $('undo').disabled=!past.length;
 $('redo').disabled=!future.length;
}
function snapshot(){
 // Only slides are mutated in place. Keep references to immutable module assets.
 return {draft:{...draft,slides:structuredClone(draft.slides),modules:[...draft.modules]},page,selected,upload,
   project:$('project').value,version:$('versions').value,baseVersion,versionNote:$('version-note').value,workingCopy,versions:[...$('versions').options].map(o=>[o.text,o.value]),
   topic:$('topic').value,answers:$('answers').value,keep:$('keep').checked,
   instruction:$('instruction').value,intent:$('intent').value};
}
function remember(){
 if(!draft)return;
 changed();
 past.push(snapshot());if(past.length>20)past.shift();
 future.length=0;historyState();
}
function travel(from,to){
 if(!from.length)return;
 changed();
 loading++;to.push(snapshot());
 const entry=from.pop();
 selected=entry.selected;activeSource=entry.project;$('project').value=entry.project;
 $('versions').replaceChildren(...entry.versions.map(([text,value])=>new Option(text,value)));
 $('versions').value=entry.version;$('history').hidden=!entry.project;
 setDraft(entry.draft);baseVersion=entry.baseVersion;workingCopy=entry.workingCopy;page=entry.page;upload=entry.upload;
 restoreFields(entry);$('keep').checked=entry.keep;
 render();cards();historyState();
}
$('undo').onclick=()=>travel(past,future);
$('redo').onclick=()=>travel(future,past);
const notice=text=>{clearTimeout(timer);$('notice').hidden=false;$('notice').textContent=text;timer=setTimeout(()=>$('notice').hidden=true,6000);};
const run=fn=>async event=>{try{await fn(event);}catch(e){notice(e.message);}};
const canvas=makeCanvas?makeCanvas({remember,render,notice}):{
 selected:()=>null,
 draw(course,item,index){
   $('canvas-title').textContent='第 '+(index+2)+' 页';
   $('slide-title').value=item.title;$('notes').value=item.notes;
   $('slide-title').readOnly=$('notes').readOnly=true;
   $('stage').classList.add('empty');
   $('stage').textContent='当前服务仍是旧版，可以编排模块、生成并放映。重新启动知识点工坊后，可使用拖拽画布和独立试讲。';
   $('auto-layout').hidden=$('rehearse').hidden=$('add-point').hidden=true;
 }
};
function tab(id){
 for(const el of document.querySelectorAll('[data-tab]')){
   const active=el.dataset.tab===id;
   el.setAttribute('aria-pressed',String(active));
   document.querySelector('.inspector .'+el.dataset.tab).hidden=!active;
 }
}
for(const el of document.querySelectorAll('[data-tab]'))el.onclick=()=>tab(el.dataset.tab);
if(query.get('section')==='experiments')tab('library');
if(query.get('section')==='templates')$('template').open=true;
function add(parent,tag,text,css){
 const item=document.createElement(tag);item.textContent=text;if(css)item.className=css;parent.append(item);return item;
}
function button(parent,text,fn){const b=add(parent,'button',text);b.onclick=run(fn);return b;}
function restoreFields(row){
 $('version-note').value=row.versionNote||'';
 $('topic').value=row.topic??draft.title;$('answers').value=row.answers||'';
 $('instruction').value=row.instruction||'';$('intent').value=row.intent||'revise';
}
async function restoreDraft(row){
 const project=projects.find(p=>p.id===row.project);
 const course=project?(await api('courses/'+project.id)).course:null;
 if(!$('draft-dialog').open)return;
 remember();
 selected=library.find(exp=>exp.id===row.experiment)||selected;
 $('project').value=project?.id||'';$('history').hidden=!project;
 if(course){listVersions(course);if(course.versions.some(v=>v.id===row.version))$('versions').value=row.version;}
 setDraft(structuredClone(row.draft));page=row.page;restoreFields(row);
 if(project){
   baseVersion=row.baseVersion||row.version;
   if(row.workingCopy!==workingCopy)workingCopy=crypto.randomUUID();
 }
 render();cards();
 $('draft-dialog').close();
 if(project&&baseVersion!==$('versions').options[0]?.value)return notice('项目已有更新，草稿已恢复。请另存副本以保留两份修改。');
 notice(draft.templateRef?'草稿已恢复。若需另存原模板，请重新选择 PPTX。':'草稿已恢复，原课件保持不变。');
}
async function listDrafts(remove){
 const list=$('draft-list');list.textContent='正在读取…';
 try{
   const rows=await draftRecords(owner,remove);list.replaceChildren();
   if(!rows.length)add(list,'p','还没有草稿。编辑课件后会自动保存到这里。');
   for(const row of rows){
     const line=add(list,'article','','row'),description=add(line,'div','');
     add(description,'b',row.draft.title||'未命名课件');
     add(description,'small','第 '+(row.page+2)+' 页 · '+(row.draft.slides[row.page]?.title||'未填写标题'));
     add(description,'small',new Date(row.at).toLocaleString('zh-CN',{hour12:false})+' · '+(row.draft.slides.length+1)+' 页');
     add(description,'small',row.project?(projects.find(p=>p.id===row.project)?.title||'原项目不可用')+' · '+row.version.slice(0,8):'新建课件');
     if(row.versionNote)add(description,'small',row.versionNote);
     button(line,'恢复',async()=>{
       list.inert=true;
       try{await restoreDraft(row);}catch{add(description,'p','读取原项目失败，请关闭后重试。');}
       finally{list.inert=false;}
     });
     button(line,'删除',async()=>{
       if(!confirm('删除这份本机草稿？正式课件将保留。'))return;
       if(row.source===recoveryCopy().source)$('draft-status').textContent='本机草稿';
       await listDrafts(row.source);
     });
   }
 }catch{list.textContent='无法访问本机草稿，请检查浏览器的存储权限。';}
}
$('draft-close').onclick=()=>$('draft-dialog').close();
$('draft-status').onclick=run(async()=>{
 if(await flushDraft()===false)return;
 $('draft-dialog').showModal();await listDrafts();
});
$('intent').onchange=changed;
addEventListener('keydown',event=>{
 if(!(event.ctrlKey||event.metaKey)||event.altKey||event.isComposing||document.querySelector('dialog[open]')||document.querySelector('.workbar').inert)return;
 const key=event.key.toLowerCase();
 if(key==='s'){event.preventDefault();changed();flushDraft();return;}
 if(event.target.closest('input,textarea,select,[contenteditable]'))return;
 if(key==='z'||key==='y'){event.preventDefault();if(event.shiftKey||key==='y')travel(future,past);else travel(past,future);}
});
async function api(path,data){
 const headers={'Content-Type':'application/json'};
 if(owner&&owner!=='local'&&inside)headers['X-Workshop-Owner']=owner;
 const r=await fetch('/api/'+path,data?{method:'POST',headers,body:JSON.stringify(data)}:{headers});
 const value=await r.json();if(!r.ok)throw Error(value.error||'操作未完成');return value;
}
function download(exp){
 const url=URL.createObjectURL(new Blob([JSON.stringify(exp,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download=exp.topic+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
function setDraft(source){
 templateRequest++;
 activeSource=$('project').value;
 activeVersion=activeSource?$('versions').value:'';
 baseVersion=activeSource?$('versions').options[0]?.value:'';
 $('instruction').value='';$('intent').value='revise';
 $('create').disabled=false;
 draft=source;draft.modules??=[];
 // Older generated drafts copied the first step's explanation into a bullet.
 for(const slide of draft.slides){
   const block=slide.blocks?.find(b=>b.id==='main');
   const m=draft.modules.find(m=>m.id===block?.moduleId);
   if(!m||!slide.id.startsWith('observe-')||slide.bullets?.length!==1)continue;
   const step=m.steps.find(s=>s.id===(block.stepRange?.[0]??m.steps[0].id));
   if(step&&slide.bullets[0]===step.expectation.slice(0,90))slide.bullets=publicPoints(m,step,block);
 }
 page=0;upload=null;$('ppt').value='';$('keep').checked=false;
 $('title').setCustomValidity('');$('title').value=draft.title;$('topic').value=draft.title;$('answers').value='';
 $('audience').value=draft.audience;$('prior').value=draft.prerequisites;$('objectives').value=draft.objectives.join('\n');
 $('ai').href=focus($('project').value?'course='+$('project').value+'&design=demo':'design=demo');
 render();
}
function modules(){
 const select=$('module');select.replaceChildren();
 const seen=new Set();
 for(const [i,exp] of [{modules:draft.modules},...library].entries()){
   for(const m of exp.modules){
     if(seen.has(m.id))continue;
     seen.add(m.id);select.add(new Option((i?'':'本课 · ')+m.title,m.id));
   }
 }
}
function render(){
 const history=!!$('project').value,latest=$('versions').options[0]?.value;
 const project=projects.find(p=>p.id===activeSource);
 const shared=project?.ownerId&&project.ownerId!==owner;
 $('version-tools').hidden=!history;
 $('attach').hidden=!inside||!history;
 $('compare').disabled=!history||activeVersion===latest;
 $('restore-version').disabled=!!shared||!history||activeVersion===latest;
 $('save-project').disabled=!!shared;
 $('save-project').hidden=!!shared;
 $('version-note').parentElement.hidden=!!shared;
 $('save-project').textContent=history?'保存新版本':'保存项目';
 $('save-location').textContent=shared?'共享项目 · 修改后请另存副本':history?'资源中心 · '+($('versions').selectedOptions[0]?.text||'历史版本'):'尚未保存为正式项目';
 $('save-location').title=$('save-location').textContent;
 $('create').textContent=shared?'另存并放映':'生成并放映';
 $('page-up').disabled=page===0;
 $('page-down').disabled=page===draft.slides.length-1;
 $('step-option').hidden=slide().visual?.type!=='derivation';
 $('step-start').checked=!!slide().stepStart;
 $('minutes').value=slide().minutes; $('interaction-seconds').value=slide().interactionSeconds??'';
 const budget=pageBudget(slide()),allBudgets=draft.slides.map(pageBudget);
 $('buffer-seconds').value=budget.buffer;
 $('local-cue').hidden=true;
 const over=Math.max(0,budget.speaking+budget.buffer+budget.reserved-slide().minutes*60);
 $('time-plan').dataset.over=String(over>0);
 $('time-summary').textContent=budgetText(slide())+(over?' · 超出 '+over+' 秒':'');
 const sum=key=>allBudgets.reduce((total,item)=>total+item[key],0);
 $('time-total').textContent='全课 '+draft.durationMinutes*60+' 秒 · 预计讲授 '+sum('speaking')+' 秒 · 互动 '+sum('reserved')+' 秒 · 机动 '+sum('buffer')+' 秒。按每分钟 260 字估算，实际以试讲为准。';
 $('page-count').textContent='共 '+(draft.slides.length+1)+' 页 · '+draft.durationMinutes+' 分钟';
 const outline=$('outline');outline.replaceChildren();
 add(outline,'span','01　封面','cover-chip');
 draft.slides.forEach((s,i)=>{
   const tab=button(outline,'',()=>{page=i;render();$('outline').querySelector('[aria-current=page]').focus({preventScroll:true});});
   tab.setAttribute('aria-current',i===page?'page':'false');
   tab.title=s.title;tab.draggable=true;
   tab.oncontextmenu=e=>{
     e.preventDefault();page=i;render();
     const menu=$('page-menu');
     for(const action of menu.children)action.disabled=$(action.dataset.pageAction).disabled;
     menu.showPopover();menu.style.left=Math.max(0,Math.min(innerWidth-menu.offsetWidth,e.clientX))+'px';
     menu.style.top=Math.max(0,Math.min(innerHeight-menu.offsetHeight,e.clientY))+'px';
   };
   tab.ondragstart=event=>{event.dataTransfer.setData('application/x-workshop-page',String(i));event.dataTransfer.effectAllowed='move';};
   tab.ondragover=event=>{if(event.dataTransfer.types.includes('application/x-workshop-page')){event.preventDefault();tab.classList.add('drop-target');}};
   tab.ondragleave=()=>tab.classList.remove('drop-target');
   tab.ondrop=event=>{
     event.preventDefault();tab.classList.remove('drop-target');
     const value=event.dataTransfer.getData('application/x-workshop-page');
     if(value!=='')movePage(Number(value),i);
   };
   add(tab,'b',String(i+2).padStart(2,'0')+'　'+(s.title||'未填写标题'));
   const block=s.blocks?.[0],m=block&&draft.modules.find(v=>v.id===block.moduleId);
   const image=m?.snapshot?.states?.[block.stepRange?.[0]||m.steps[0]?.id]||m?.snapshot?.base64;
   if(image){const thumb=add(tab,'img','','page-thumb');thumb.alt='';thumb.loading='lazy';thumb.draggable=false;thumb.src='data:image/png;base64,'+image;}
   else if(s.bullets[0])add(tab,'span',s.bullets[0],'mini-text');
   add(tab,'small',(s.blocks?.length||0)+' 个模块 · '+s.minutes+' 分钟');
 });
 $('page-picker').hidden=draft.slides.length<=3;
 const active=outline.querySelector('[aria-current=page]');
 if(active){
   outline.scrollLeft=active.offsetLeft-(outline.clientWidth-active.offsetWidth)/2;
   if(active.offsetTop<outline.scrollTop||active.offsetTop+active.offsetHeight>outline.scrollTop+outline.clientHeight)
     outline.scrollTop=active.offsetTop-(outline.clientHeight-active.offsetHeight)/2;
 }
 const select=$('page');select.replaceChildren();
 draft.slides.forEach((s,i)=>select.add(new Option('第 '+(i+2)+' 页 · '+s.title,i)));
 select.value=String(page);modules();
 const list=$('blocks');list.replaceChildren();
 const item=slide();
 if(!item.blocks?.length)add(list,'p','本页尚未放入模块。');
 for(const [i,b] of (item.blocks||[]).entries()){
   const m=draft.modules.find(m=>m.id===b.moduleId);
   const row=add(list,'article',''),header=add(row,'div','','row');
   add(header,'b',m.title);add(header,'small',name(m));
   if(i)button(header,'上移',()=>{if(!allowLayoutReset(item))return;remember();item.blocks.forEach(b=>delete b.frame);const prev=item.blocks[i-1];[prev.slot,b.slot]=[b.slot,prev.slot];item.blocks.splice(i,1);item.blocks.splice(i-1,0,b);render();});
   button(header,'移除',()=>{
     remember();
     item.blocks.splice(i,1);
     if(!item.blocks.length){delete item.blocks;if(!item.demoId&&item.kind==='demo')item.kind='content';}
     render();
   });
   const fields=add(row,'div','','row ranges');
   function choose(title,items,value,onchange){
     const node=add(add(fields,'label',title),'select','');
     for(const [id,label] of items)node.add(new Option(label,id));
     node.value=value;node.onchange=()=>{if(title==='位置'&&!allowLayoutReset(item)){node.value=value;return;}remember();onchange(node.value);};
   }
   choose('位置',[['main','主区'],['aside','侧栏'],['footer','页底']],b.slot,v=>{b.slot=v;item.blocks.forEach(block=>delete block.frame);render();});
   const options=m.steps.map((s,i)=>[s.id,(i+1)+' · '+s.instruction]);
   const range=b.stepRange||[m.steps[0].id,m.steps.at(-1).id];
   if(options.length>1)for(const j of [0,1])choose(j?'结束步骤':'起始步骤',options,range[j],v=>{
      const previous=m.steps.find(s=>s.id===range[0]);
      range[j]=v;if(m.steps.findIndex(s=>s.id===range[0])>m.steps.findIndex(s=>s.id===range[1]))range[1-j]=v;
      // Keep untouched generated instructions aligned with the first active step.
      if(b.id==='main'&&item.id.startsWith('observe-')&&item.title===previous.instruction){
        const next=m.steps.find(s=>s.id===range[0]);
        item.title=next.instruction;
        if(item.bullets?.length===1&&item.bullets[0]===previous.expectation.slice(0,90))item.bullets=publicPoints(m,next,b);
        if(item.notes===previous.instruction+'。'+previous.expectation)item.notes=next.instruction+'。'+next.expectation;
      }
      b.stepRange=range;render();
   });
   add(row,'p','预期　'+m.steps.find(s=>s.id===range[0]).expectation);
 }
 const t=draft.templateRef;
 $('mapping').textContent=t?t.name+' · '+t.tokens.headingFont+' · '+Object.values(t.layoutMap).map(l=>l.name).filter((v,i,a)=>a.indexOf(v)===i).join(' / '):'选择 9 MB 以内的单母版 PPTX，需包含标题和内容占位符。';
 $('keep').disabled=!upload;
 canvas.draw(draft,item,page);$('rehearse').disabled=false;
 $('save-copy').disabled=false;
 $('remove-page').disabled=draft.slides.length===1;
 $('duplicate').disabled=$('add-page').disabled=draft.slides.length>=60;
 $('add-point').disabled=item.bullets.length>=4;
 $('add-quiz').disabled=(item.blocks?.length||0)>=4;
 $('theme').value=draft.appearance?.theme||'';
}
function allowLayoutReset(item){
 return !item.blocks?.some(b=>b.frame)||confirm('此操作将重置本页的手动布局，改用自动排版。继续吗？');
}
for(const action of $('page-menu').children)action.onclick=()=>{
 $('page-menu').hidePopover();$(action.dataset.pageAction).click();
};
function put(module){
 const s=slide();
 if(s.blocks?.length>=4)throw Error('每页最多四块。');
 if(!allowLayoutReset(s))return false;
 remember();
  if(!draft.modules.some(m=>m.id===module.id))draft.modules.push(structuredClone(module));
 s.blocks??=[];s.blocks.forEach(b=>delete b.frame);s.blocks.push({id:'b-'+crypto.randomUUID(),moduleId:module.id,slot:s.blocks.length?'aside':'main'});
 s.flow??={reset:'course'};s.flow.sharedState=[...new Set([...(s.flow.sharedState||[]),...(module.state?.sharedKeys||[])])];
 render();return true;
}
function cards(){
 const list=$('experiments');list.replaceChildren();
 const subject=projects.find(p=>p.id===$('project').value)?.subjectId;
 const match=x=>!!subject&&x.subject===subject;
 for(const exp of [...library].sort((a,b)=>Number(match(b))-Number(match(a)))){
   if(![exp.topic,...exp.curriculumTags].join(' ').toLowerCase().includes($('search').value.trim().toLowerCase()))continue;
   const card=add(list,'article',''),top=add(card,'div','','row');
   add(top,'b',exp.topic);add(top,'span',(match(exp)?'同方向 · ':'')+(exp.origin==='builtin'?'内置示例':'我的实验'),'badge');
   add(card,'p',exp.curriculumTags[0]+' · '+exp.durationMinutes+' 分钟 · '+exp.modules.length+' 个模块');
   if(exp.origin==='teacher'&&!exp.pages) add(card,'p','旧版实验缺少页面编排记录，题序与已删除题目可能不准确。请核对原课件，必要时重新入库。');
   const foot=add(card,'div','','row');
   if(makeCanvas)button(foot,'单独运行',()=>practice(newDraft(exp),0));
   button(foot,'导出',()=>download(exp));
   button(foot,'新建课件',async()=>{if(dirty)flushDraft();remember();selected=exp;$('project').value='';await reset();$('title').focus();});
   button(foot,'添加主模块',()=>put(exp.modules[0]));
 }
 if(!list.children.length)add(list,'p','没有匹配的实验。');
}
async function readLibrary(){
 const data=await api('experiments');library=data.items;
 if(data.warnings.length)notice(data.warnings.join('，'));
 cards();
}
async function reset(){
 const id=$('project').value,ticket=++loading;
 $('history').hidden=!id;
 if(!id){setDraft(newDraft(selected));cards();return;}
 const {course}=await api('courses/'+id);
 if(ticket!==loading)return;
 listVersions(course);
 await loadVersion();
}
function listVersions(course){
 $('versions').replaceChildren(...[...course.versions].reverse().map((v,i)=>new Option('V'+(course.versions.length-i)+' · '+(v.note||v.label)+' · '+new Date(v.createdAt).toLocaleString('zh-CN',{hour12:false}),v.id)));
 $('version-note').value='';
}
async function loadVersion(){
 const ticket=++loading,id=$('project').value;
 const {source}=await api('courses/'+id+'/versions/'+$('versions').value+'/source');
 if(ticket===loading){$('version-note').value='';setDraft(source);cards();}
}
function setLoading(busy){
 document.querySelector('.atelier').setAttribute('aria-busy',String(busy));
 document.querySelector('.grid').inert=busy;
 document.querySelector('.workbar').inert=busy;
 $('slide-title').disabled=busy;
}
$('reset').onclick=run(async()=>{remember();setLoading(true);try{await reset();}finally{setLoading(false);}});
function changeSource(fn){return run(async()=>{
 const options=[...$('versions').options].map(o=>new Option(o.text,o.value));
 setLoading(true);
 try{
   if(await flushDraft()===false){$('project').value=activeSource;$('versions').value=activeVersion;return;}
   await fn();past.length=future.length=0;historyState();
   $('draft-status').textContent='本机草稿';
 }catch(error){
   $('project').value=activeSource;$('history').hidden=!activeSource;
   $('versions').replaceChildren(...options);$('versions').value=activeVersion;
   throw error;
 }finally{setLoading(false);}
});}
$('project').onchange=changeSource(reset);$('versions').onchange=changeSource(loadVersion);
$('page').onchange=()=>{page=Number($('page').value);render();};
function movePage(from,to){
 if(!Number.isInteger(from)||!draft.slides[from]||!draft.slides[to]||from===to)return;
 remember();draft.slides.splice(to,0,draft.slides.splice(from,1)[0]);page=to;render();
}
$('page-up').onclick=()=>movePage(page,page-1);
$('page-down').onclick=()=>movePage(page,page+1);
function budgetText(item){
 const t=pageBudget(item);
 return '讲授预计 '+t.speaking+' 秒（可用 '+t.available+' 秒） · 互动 '+t.reserved+' 秒 · 机动 '+t.buffer+' 秒';
}
function cueFor(item){
 const t=pageBudget(item),guide=item.teaching;
 return ['目标　'+(item.bullets[0]||item.title),t.reserved?'留给学生 '+t.reserved+' 秒':'',
   ...(guide?.checks||[]).map(q=>'追问　'+q.question),
   ...(guide?.misconceptions||[]).map(q=>'易错点　'+q.mistake),
   guide?.transition?'过渡　'+guide.transition:''].filter(Boolean).join('\n');
}
$('make-cue').onclick=()=>{
 $('local-cue').hidden=false;$('local-cue').textContent=cueFor(slide())+'\n仅供试讲，完整备课稿已保留。';
};
$('rebalance').onclick=()=>{
 const minutes=allocateMinutes(draft);
 if(!minutes)return notice('当前课时无法容纳全部互动和机动，请先调整预留时间。');
 const rows=minutes.map((n,i)=>{
   const item=draft.slides[i],t=pageBudget({...item,minutes:n});
   return '第 '+(i+2)+' 页　'+item.minutes+' → '+n+' 分钟，可讲 '+t.available+' 秒'+(t.speaking>t.available?'，仍需精简':'');
 });
 if(!confirm('保持全课 '+draft.durationMinutes+' 分钟和各页预留时间，按整分钟重新分配？\n'+rows.join('\n')))return;
 remember();draft.slides.forEach((item,i)=>item.minutes=minutes[i]);render();
};
for(const [id,key] of [['interaction-seconds','interactionSeconds'],['buffer-seconds','bufferSeconds']]){
 $(id).onchange=()=>{
   const field=$(id),seconds=field.valueAsNumber,next={...slide()};
   if(field.value==='')delete next[key];else next[key]=seconds;
   const t=pageBudget(next);
   if(field.validity.badInput||field.value!==''&&(!Number.isInteger(seconds)||seconds<0)||t.reserved+t.buffer>next.minutes*60){
     field.value=slide()[key]??'';return notice('互动和机动时间之和不能超过本页总时长。');
   }
   remember();if(field.value==='')delete slide()[key];else slide()[key]=seconds;render();
 };
}
$('minutes').onchange=()=>{
 const value=$('minutes').valueAsNumber,total=draft.durationMinutes+value-slide().minutes;
 if(!Number.isInteger(value)||value<1||value>240||total>1440){
   $('minutes').value=slide().minutes;notice('每页限 1 至 240 分钟，全课最多 1440 分钟。');return;
 }
 const t=pageBudget(slide());
 if(t.reserved+t.buffer>value*60){$('minutes').value=slide().minutes;return notice('请先调整预留的互动和机动时间。');}
 if(slide().minutes===value)return;
 remember();slide().minutes=value;draft.durationMinutes=total;render();
};
let editingTitle=false;
$('title').onblur=()=>{editingTitle=false;};
$('title').oninput=()=>{if(!editingTitle){remember();editingTitle=true;}$('title').setCustomValidity('');draft.title=$('title').value;};
$('search').oninput=cards;
for(const [id,field] of [['audience','audience'],['prior','prerequisites'],['objectives','objectives']]){
 const input=$(id);
 let changed=false;
 input.onblur=()=>{changed=false;};
 input.oninput=()=>{
   if(!changed)remember();changed=true;
   draft[field]=id==='objectives'?input.value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean):input.value;
 };
}
$('theme').onchange=()=>{
 remember();
 if($('theme').value)draft.appearance={...draft.appearance,theme:$('theme').value};
 else delete draft.appearance;
 render();
};
$('blank').onclick=()=>{
 if(dirty)flushDraft();
 remember();loading++;$('project').value='';$('history').hidden=true;
 panel('pages',true);
 setDraft({schemaVersion:1,id:'lab-'+crypto.randomUUID(),title:'',audience:'本科生',prerequisites:'无需预习',objectives:[],demos:[],modules:[],durationMinutes:5,
   slides:[{id:'page-'+crypto.randomUUID(),title:'',kind:'content',minutes:5,bullets:[''],notes:''}]});
 cards();$('course-info').open=true;$('title').focus();$('title').select();
};
$('add-point').onclick=()=>{
 if(slide().bullets.length>=4)return;
 remember();slide().bullets.push('');render();
 const input=[...$('points').querySelectorAll('input')].at(-1);input.focus();input.select();
};
$('duplicate').onclick=()=>{
 if(draft.slides.length>=60||draft.durationMinutes+slide().minutes>1440)return notice('已达到课件页数或时长上限。');
 remember();const next=structuredClone(slide());next.id='page-'+crypto.randomUUID();
 draft.slides.splice(++page,0,next);draft.durationMinutes+=next.minutes;render();
};
$('remove-page').onclick=()=>{
 if(draft.slides.length<2)return;
 remember();draft.durationMinutes-=slide().minutes;draft.slides.splice(page,1);
 page=Math.min(page,draft.slides.length-1);render();notice('已删除本页，可以撤销。');
};
$('add-quiz').onclick=()=>{$('question-form').reset();$('question-error').textContent='';$('quiz').showModal();};
$('cancel-quiz').onclick=()=>$('quiz').close();
$('question-form').onsubmit=event=>{
 event.preventDefault();
 const values=Object.fromEntries([...new FormData(event.target)].map(([k,v])=>[k,v.trim()]));
 if(['question','a','b','hint'].some(k=>!values[k])||values.a===values.b){$('question-error').textContent='请完整填写题目、提示和两个不同的选项。';return;}
 try{
   if(!put({id:'quiz-'+crypto.randomUUID(),kind:'quiz',origin:'teacher',title:values.question,props:{choices:[values.a,values.b]},
     steps:[{id:'answer',instruction:'选择一个答案',hint:values.hint,expectation:values.explanation||'回答正确',check:{type:'text',value:values[values.correct]}}]}))return;
   $('quiz').close();tab('options');
 }catch(error){$('question-error').textContent=error.message;}
};
$('add').onclick=run(()=>put([...draft.modules,...library.flatMap(x=>x.modules)].find(m=>m.id===$('module').value)));
$('add-page').onclick=run(()=>{
 if(draft.durationMinutes>=1440)return notice('全课已达到 1440 分钟上限。');
 const title=prompt('新页面标题');if(!title?.trim())return;
 remember();
 page=draft.slides.length;draft.slides.push({id:'page-'+crypto.randomUUID(),title:title.trim(),kind:'content',minutes:1,bullets:[''],notes:''});
 draft.durationMinutes++;render();
});
$('open-import').onclick=()=>$('import').click();
$('import').onchange=run(async()=>{
 const file=$('import').files[0];if(!file)return;
 $('import').value='';
 let experiment;
 try{experiment=JSON.parse(await file.text());}catch{throw Error('无法读取实验，请选择从微实验库导出的 JSON 文件。');}
 await api('experiments',experiment);await readLibrary();modules();notice('微实验已导入。');
});
$('save').onclick=run(async()=>{
 await api('experiments',{topic:$('topic').value,prerequisites:draft.prerequisites.slice(0,120),knownAnswers:[$('answers').value],curriculumTags:[draft.title.slice(0,120)],...experimentPlan(draft)});
 await readLibrary();modules();notice('实验已保存到本机。');
});
$('ppt').onchange=run(async()=>{
 const file=$('ppt').files[0];if(!file)return;
 const ticket=++templateRequest;
 $('create').disabled=true;
 $('mapping').textContent='正在读取 '+file.name+'…';
 try{
   if(file.size>9*1024*1024)throw Error('模板超过 9 MB，请压缩图片后重新选择。');
   const base64=await new Promise((ok,bad)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=()=>bad(Error('读取失败，请重新选择文件。'));reader.readAsDataURL(file);});
   if(ticket!==templateRequest)return;
   const next={base64,name:file.name};
   const {template}=await api('slide-template',next);
   if(ticket!==templateRequest)return;
   remember();upload=next;draft.templateRef=template;render();notice('模板解析完成。');
 }catch(err){
   if(ticket!==templateRequest)return;
   $('ppt').value='';
   $('mapping').textContent=err.message+(draft.templateRef?' 仍使用 '+draft.templateRef.name+'。':' 请重新选择 PPTX 文件。');
 }finally{if(ticket===templateRequest)$('create').disabled=false;}
});
$('clear').onclick=()=>{if(draft.templateRef)remember();templateRequest++;$('create').disabled=false;upload=null;delete draft.templateRef;$('ppt').value='';$('keep').checked=false;render();};
let previewId,previewOrigin,previewCourse,clockTimer,startedAt,elapsed=0;
function tick(){
 const seconds=Math.floor((elapsed+(startedAt==null?0:performance.now()-startedAt))/1000);
 $('clock').textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function resetClock(){
 elapsed=0;startedAt=performance.now();$('pause-clock').textContent='暂停';tick();
}
$('pause-clock').onclick=()=>{
 if(startedAt==null){startedAt=performance.now();$('pause-clock').textContent='暂停';}
 else{elapsed+=performance.now()-startedAt;startedAt=null;$('pause-clock').textContent='继续';}
 tick();
};
$('reset-clock').onclick=resetClock;
$('speaker-toggle').onclick=()=>{
 $('speaker').hidden=!$('speaker').hidden;
 $('speaker-toggle').setAttribute('aria-expanded',String(!$('speaker').hidden));
};
let speakerNumber=1;
$('cue-mode').onchange=()=>speakerPage(speakerNumber);
function speakerPage(n){
 speakerNumber=n;
 const slides=previewCourse.slides,item=slides[n-2],next=slides[n-1];
 $('speaker-position').textContent='第 '+n+' / '+(slides.length+1)+' 页 · '+(item?'本页 '+item.minutes:'全课 '+previewCourse.durationMinutes)+' 分钟'+(item?' · '+budgetText(item):'');
 $('speaker-heading').textContent=item?.title||previewCourse.title;
 $('speaker-script').textContent=item?(item.notes||'本页暂未填写讲稿。'):previewCourse.objectives.join('\n');
 const guide=item?.teaching,panel=$('speaker-guide');
 panel.replaceChildren();
 if(item&&$('cue-mode').checked){
   $('speaker-script').textContent=cueFor(item);
 }else if(guide){
   const section=(label,content)=>{
     if(!content)return;
     const details=add(panel,'details','');add(details,'summary',label);add(details,'p',content);
   };
   if(guide.script!==item.notes)section('讲授正文',guide.script);
   section('课堂提问',guide.checks?.map(q=>q.question+'\n参考答案　'+q.answer).join('\n\n'));
   section('易错点',guide.misconceptions?.map(q=>q.mistake+'\n纠正　'+q.correction).join('\n\n'));
   section('过渡语',guide.transition);
 }
 $('speaker').scrollTop=0;
 $('upcoming').textContent=next?'下一页　'+next.title:'已到最后一页';
}
addEventListener('message',event=>{
 if(!previewCourse||event.origin!==previewOrigin||event.source!==$('practice').querySelector('iframe').contentWindow)return;
 const n=event.data?.page;
 if(event.data?.type==='workshop-rehearsal-slide'&&Number.isInteger(n)&&n>=1&&n<=previewCourse.slides.length+1)speakerPage(n);
});
async function practice(course,index){
 if($('practice').open)return;
 const modal=$('practice'),iframe=modal.querySelector('iframe');
 $('speaker').hidden=true;$('speaker-toggle').setAttribute('aria-expanded','false');$('speaker-toggle').disabled=true;
 modal.showModal();tellHost({type:'workshop-immersive',active:true});$('practice-title').textContent='正在准备试讲…';
 const request=Symbol();modal.request=request;
 try{
   const result=await api('rehearsal',{course});
   if(!modal.open||modal.request!==request){await api('rehearsal',{close:result.id});return;}
   previewId=result.id;previewCourse=course;
   const url=new URL(result.url);
   previewOrigin=url.origin;url.searchParams.set('speaker',location.origin);url.hash='slide-'+(index+2);
   speakerPage(index+2);$('speaker-toggle').disabled=false;
   resetClock();clockTimer=setInterval(tick,250);iframe.src=url.href;
   $('practice-title').textContent=course.title+' · 试讲';
 }catch(e){if(modal.request===request)modal.close();throw e;}
}
$('practice').onclose=()=>{
 tellHost({type:'workshop-immersive',active:false});
 clearInterval(clockTimer);previewCourse=previewOrigin=null;
 $('practice').querySelector('iframe').src='about:blank';
 if(previewId)api('rehearsal',{close:previewId}).catch(()=>{});
 previewId=null;
};
$('end-practice').onclick=()=>$('practice').close();
function prepareOutput(){
 const issue=(field,message,i)=>{
   if(i!=null){page=i;render();}
   if(['objectives','audience','prior'].includes(field)){panel('pages',true);$('course-info').open=true;}
   const node=field==='points'?$('points').querySelector('input'):$(field);
   node.focus();node.scrollIntoView({block:'center'});
   throw Error((i==null?'':'第 '+(i+2)+' 页 · ')+message);
 };
 const placeholder=/^(输入第一条教学要点|填写本页讲授提示|本节课的主题|输入标题|示例内容|新的教学要点|未命名课件|掌握本课知识点)[。.!！]?$/;
 const check=(text,id,i)=>{if(placeholder.test(text.trim()))issue(id,'发现疑似编辑提示，请核对并改写后再继续。',i);};
 const output=structuredClone(draft);
 if(!output.title.trim())issue('title','请填写课件标题。');
 check(output.title,'title');
 for(const [field,id,label] of [['audience','audience','授课对象'],['prerequisites','prior','知识基础']])
   if(!output[field]?.trim())issue(id,'请填写'+label+'。');
 if(!output.objectives.length||output.objectives.length>4)issue('objectives','请填写 1 至 4 项教学目标。');
 output.objectives.forEach(value=>check(value,'objectives'));
 output.slides.forEach((s,i)=>{
   s.bullets=s.bullets.map(v=>v.trim()).filter(Boolean);s.notes=s.notes?.trim()||'';
   if(!s.title.trim())issue('slide-title','请填写本页标题。',i);
   if(!s.bullets.length&&!s.blocks?.length&&!s.demoId)issue('points','请填写教学要点，或添加实验或测验。',i);
   check(s.title,'slide-title',i);check(s.notes,'notes',i);s.bullets.forEach(v=>check(v,'points',i));
 });
 if(!$('project').value){
   const used=new Set(output.slides.flatMap(s=>(s.blocks||[]).map(b=>b.moduleId)));
   output.modules=output.modules.filter(m=>used.has(m.id));
 }
 if(!output.modules.length)delete output.modules;
 return output;
}
$('rehearse').onclick=run(()=>practice(prepareOutput(),page));
$('create').onclick=run(()=>commit('show'));
$('handoff').onclick=run(()=>commit('ai'));
$('save-copy').onclick=run(()=>commit('copy'));
$('save-project').onclick=run(()=>commit('project'));
$('attach').onclick=()=>tellHost({type:'workshop-attach',projectId:activeSource,versionId:activeVersion});
$('restore-version').onclick=run(async()=>{
 if(!confirm('按所选历史版本创建新版本？画布上的未保存修改仍可从本机草稿恢复。'))return;
 setLoading(true);
 try{
   if(dirty&&await flushDraft()===false)return;
   const {source}=await api('courses/'+activeSource+'/versions/'+activeVersion+'/source');
   // A restored version must not overwrite the editing tab's recovery copy.
   remember();workingCopy=crypto.randomUUID();setDraft(source);await commit('project');
 }finally{setLoading(false);}
});
$('close-diff').onclick=()=>$('difference').close();
function compareField(parent,label,before,after){
 const format=value=>Array.isArray(value)?value.join('\n'):String(value??'');
 const row=add(parent,'div','','diff-row');
 add(row,'b',label);
 for(const [name,value] of [['所选版本',before],['最新版',after]]){
   const cell=add(row,'div','');
   add(cell,'small',name);add(cell,'p',format(value)||'未填写');
 }
}
$('compare').onclick=run(async()=>{
 const current=activeSource,chosen=activeVersion,latest=$('versions').options[0].value;
 const [old,next]=await Promise.all([chosen,latest].map(v=>api('courses/'+current+'/versions/'+v+'/source').then(r=>r.source)));
 if(current!==activeSource||chosen!==activeVersion)return;
 const changes=$('changes');changes.replaceChildren();
 const metadata=$('versions').selectedOptions[0].text+' → '+$('versions').options[0].text;
 $('diff-versions').textContent=metadata;
 for(const [key,label] of Object.entries({title:'课件标题',objectives:'教学目标',audience:'授课对象',prerequisites:'前置知识',durationMinutes:'全课时长（分钟）'}))
   if(JSON.stringify(old[key])!==JSON.stringify(next[key]))compareField(changes,label,old[key],next[key]);
 for(const [key,label] of Object.entries({modules:'实验模块',appearance:'视觉主题',templateRef:'课件模板',demos:'演示'}))
   if(JSON.stringify(old[key])!==JSON.stringify(next[key]))add(changes,'p',label+'有修改');
 for(const [i,s] of next.slides.entries()){
   const j=old.slides.findIndex(x=>x.id===s.id),before=old.slides[j];
   const fields=before?Object.keys({...before,...s}).filter(k=>JSON.stringify(before[k])!==JSON.stringify(s[k])):[];
   if(j===i&&!fields.length)continue;
   const group=add(changes,'article','');
   add(group,'b','第 '+(i+2)+' 页《'+s.title+'》 '+(j<0?'新增':j===i?'':'原第 '+(j+2)+' 页'));
   if(!before)continue;
   for(const field of fields){
     const name={title:'标题',minutes:'时长（分钟）',bullets:'要点',notes:'讲稿'}[field];
     if(field==='teaching'){
       for(const key of Object.keys({...before.teaching,...s.teaching})){
         if(JSON.stringify(before.teaching?.[key])!==JSON.stringify(s.teaching?.[key]))
           compareField(group,({script:'讲授正文',transition:'过渡语'})[key]||key,JSON.stringify(before.teaching?.[key]),JSON.stringify(s.teaching?.[key]));
       }
     }else if(name)compareField(group,name,before[field],s[field]);
     else add(group,'p',(({teaching:'讲授内容',blocks:'模块及布局',visual:'图解',flow:'实验步骤',kind:'页面类型',demoId:'关联演示'})[field]??'其他内容')+'有修改');
   }
 }
 for(const s of old.slides)if(!next.slides.some(x=>x.id===s.id))add(changes,'p','已移除《'+s.title+'》');
 if(!changes.children.length)add(changes,'p','未检测到教学内容差异。');
 $('difference').showModal();
});
async function commit(action){
 const title=$('title');
 if(!title.value.trim()){title.setCustomValidity('请填写课件标题');title.reportValidity();title.focus();return;}
 if($('create').disabled)return notice('请等待模板或课件准备完成。');
 const output=prepareOutput();
 $('create').disabled=true;$('create').textContent='正在生成…';
 document.querySelector('.grid').inert=true;document.querySelector('.workbar').inert=true;
 try{
   if(dirty)await flushDraft();
   const updating=activeSource&&['project','show'].includes(action)&&!$('save-project').hidden;
   const copyName=activeSource&&!updating?output.title.slice(0,95)+(action==='ai'?'（AI 修改副本）':'（副本）'):undefined;
   const {course,unchanged}=await api(updating?'courses/'+activeSource+'/canvas':'courses/import',{
     course:output,composed:true,title:copyName,fromProject:activeSource,fromVersion:activeVersion,
     baseVersion,note:$('version-note').value,keepTemplate:$('keep').checked?upload:null});
   if(action==='copy'||action==='project'){
     const item={...course,versionCount:course.versions.length};
     projects=projects.filter(p=>p.id!==course.id);projects.push(item);
     let option=[...$('project').options].find(o=>o.value===course.id);
     if(!option){option=new Option('',course.id);$('project').add(option);}
     option.text=projectName(item);
     if(action==='project'){
       $('project').value=activeSource=course.id;listVersions(course);baseVersion=activeVersion=$('versions').value;
       $('history').hidden=false;$('ai').href=focus('course='+course.id+'&design=demo');
       past.length=future.length=0;historyState();render();cards();
     }
     notice(unchanged?'已是最新版本，没有重复导出。':action==='copy'?'副本已保存到资源中心，可以继续编辑。':'已保存到资源中心 · V'+course.versions.length);return;
   }
   generated=true;
   try{sessionStorage.removeItem(draftKey);}catch{}
   if(action==='ai'){
     const block=slide().blocks?.find(b=>b.id===canvas.selected());
     const subject=block?draft.modules.find(m=>m.id===block.moduleId)?.title:'';
     const preface='当前是第 '+(page+2)+' 页《'+slide().title+'》（页面 ID：'+slide().id+'）'+(subject?'，选中模块《'+subject+'》':'')+'。';
     const task=$('intent').value;
     const prompt=preface+($('instruction').value.trim()||({plan:'先讨论教学目标与课堂步骤。',generate:'据此生成一套完整课程，包含讲稿和练习。',revise:'针对选中内容补充一个操作提示，保留其他页面。'})[task]);
     sessionStorage.setItem('canvas-ai-'+course.id,JSON.stringify({task,prompt}));
     location.href=focus('course='+course.id+'&fromCanvas=1');
   }else location.href=focus('course='+course.id+'&classroom=1&slide='+(page+2));
 }catch(error){
   if(error.message.includes('培养方案')){
     $('course-info').open=true;
     requestAnimationFrame(()=>$('objectives').focus());
     throw Error('请在课件标题或教学目标中写明所属课程和知识点，再保存。');
   }
   throw error;
 }finally{document.querySelector('.grid').inert=false;document.querySelector('.workbar').inert=false;$('create').disabled=false;$('create').textContent=$('save-project').hidden?'另存并放映':'生成并放映';}
}
function projectName(p){return p.title+' · V'+p.versionCount+' · '+p.id.slice(0,6);}
run(async()=>{
 await readLibrary();selected=library[0];
 const catalog=await api('courses?view=summary&editor=1');
 owner=catalog.editorOwner||query.get('owner')||'local';
 if(inside&&query.has('owner')&&catalog.editorOwner&&catalog.editorOwner!==query.get('owner'))throw Error('教师账号已变更，请重新登录后打开画布。');
 draftKey='lab-draft-'+owner+'-'+(query.get('course')||'');
 projects=catalog.courses.filter(p=>!p.archived&&p.versionCount);
 for(const p of projects)$('project').add(new Option(projectName(p),p.id));
 let saved;
 try{saved=JSON.parse(sessionStorage.getItem(draftKey));}catch{}
 const id=query.get('course')||saved?.project;
 if(saved?.experiment)selected=library.find(x=>x.id===saved.experiment)||selected;
 if(projects.some(p=>p.id===id))$('project').value=id;
 await reset();
 if(query.get('blank')==='1'){
   const url=new URL(location.href);url.searchParams.delete('blank');history.replaceState(null,'',url);
   setLoading(false);$('blank').click();return;
 }
 if(query.get('version')&&[...$('versions').options].some(o=>o.value===query.get('version'))){
   $('versions').value=query.get('version');await loadVersion();
   if(query.get('action')==='compare')setTimeout(()=>$('compare').click(),0);
   if(query.get('action')==='restore')notice('核对所选版本后，点击“恢复为新版”。现有版本会保留。');
 }else if(saved&&saved.project===$('project').value&&(!saved.project||!saved.baseVersion||saved.baseVersion===$('versions').options[0]?.value)){
   if(saved.workingCopy&&performance.getEntriesByType('navigation')[0]?.type==='reload')workingCopy=saved.workingCopy;
   if(saved.version)$('versions').value=saved.version;
   setDraft(saved.draft);page=saved.page;restoreFields(saved);render();
 }
 setLoading(false);
})();

$('step-start').onchange=()=>{
 remember();if($('step-start').checked)slide().stepStart=true;else delete slide().stepStart;render();
};
