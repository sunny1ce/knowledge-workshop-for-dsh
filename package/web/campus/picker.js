import { e, date, materialLabel } from './views.js';

export function editorUrl(base,projectId,versionId,show=false) {
  const url=new URL(base);
  if(projectId) url.searchParams.set('course',projectId);
  if(versionId) url.searchParams.set('version',versionId);
  if(show) url.searchParams.set('classroom','1');
  return url.href;
}

export function createPicker({state,form,api,toast,$,error,openViewer,refresh,publish}) {
  return function attach(lessonId) {
    const {data}=state, projects=(data.projects||[]).filter(p=>!p.archived&&p.versionCount);
    const linked=new Set(data.lessonMaterials.filter(x=>x.lessonId===lessonId).map(x=>x.materialId));
    const shelf=data.materials.filter(m=>!linked.has(m.id));
    const tabs=[...(projects.length?[['local','工坊课件'],['favorite','我的收藏']]:[]),['saved','已入库'],['file','本地上传']];
    let active=projects.length?'local':shelf.length?'saved':state.integrated?'saved':'file';
    const choices=new Map(), versions=new Map();
    if (!state.integrated && shelf.length===1) choices.set('m'+shelf[0].id,{materialId:shelf[0].id});
    const markup=`<div id="picker"><div class="picker-tabs">${tabs.map(([id,label])=>`<button type="button" class="text-button" data-shelf="${id}">${label}</button>`).join('')}</div>
      <div class="pick-search"><input type="search" placeholder="搜索课件名称" aria-label="搜索课件名称"></div>
      <div id="pick-list"></div>
      <label id="pick-file" hidden>课程文件<input type="file" name="file" accept=".json,.zip"></label>
      <p id="picked" class="field-note" role="status"></p></div>`;
    form('关联教学课件',markup,async (values,next)=>{
      const items=[];
      if(active==='file'){
        if(!values.file?.size)throw Error('请先选择本机课程 ZIP 或 JSON。');
        if(values.file.size>64*1024*1024)throw Error('课件最大 64 MB。');
        const {material}=await api('materials/import',values.file);
        items.push({materialId:material.id});
      } else {
        for(const choice of choices.values()){
          if(!choice.projectId) items.push(choice);
          else {
            const latest=await loadVersions(choice.projectId);
            const versionId=choice.versionId||latest[0]?.id;
            if(!versionId)throw Error('未找到该课件版本。');
            items.push({projectId:choice.projectId,versionId});
          }
        }
      }
      if(!items.length)throw Error('请勾选要关联的课件。');
      const {links}=await api('lessons/'+lessonId+'/attach',{items});
      if(next==='publish'&&$('form-dialog').open){
        await refresh();
        if($('form-dialog').open)publish(lessonId+'|'+links[0].materialId);
        return;
      }
      toast('已关联课件。发布后学生才能查看。');
    },'关联');
    const proceed=document.createElement('button');
    proceed.type='submit';proceed.dataset.next='publish';proceed.textContent='关联并核对发布';
    $('action-form').querySelector('.dialog-footer').append(proceed);
    const root=$('picker'), list=$('pick-list'), search=root.querySelector('input[type=search]');
    function loadVersions(id) {
      if(!versions.has(id))versions.set(id,api('workshop/'+id+'/versions').then(r=>r.versions).catch(err=>{versions.delete(id);throw err;}));
      return versions.get(id);
    }
    const counter=()=>{proceed.hidden=active!=='file'&&choices.size!==1;$('picked').textContent=active==='file'?'上传并关联一份本机课件。':choices.size?'已选择 '+choices.size+' 份。保留所选版本的独立副本。':'默认使用最新版本，也可以选择历史版本。';};
    function draw(){
      root.querySelectorAll('[data-shelf]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.shelf===active)));
      list.hidden=search.parentElement.hidden=active==='file';
      $('pick-file').hidden=active!=='file';
      counter();
      if(active==='file')return;
      const local=active!=='saved', rows=(local?projects:shelf).filter(p=>(active!=='favorite'||p.favorite)&&p.title.toLowerCase().includes(search.value.toLowerCase().trim()));
      list.innerHTML=rows.length?rows.map(p=>{
        const key=(local?'p':'m')+p.id, item=choices.get(key);
        return `<div class="pick-row" data-key="${key}"><label><input type="checkbox" ${item?'checked':''}>
          <span>${e(p.title)}<small>${local?p.versionCount+' 个版本 · '+date(p.updatedAt)+' 更新':date(p.createdAt)+' 入库'}</small></span></label>
          ${local?`<select aria-label="${e(p.title)} 版本"><option value="">最新 · V${p.versionCount}</option></select>`:''}
          ${local?`<a class="text-button" href="${e(editorUrl(state.workbenchURL,p.id,item?.versionId,true))}" target="_blank" rel="noopener">预览</a>`:'<button type="button" class="text-button">预览</button>'}</div>`;
      }).join(''):'<p class="muted">没有匹配的课件。可以切换来源或在 AI 备课中生成课件。</p>';
      for(const row of list.querySelectorAll('.pick-row')){
        const key=row.dataset.key,id=key.slice(1),select=row.querySelector('select'),box=row.querySelector('input');
        const changed=()=>{
          if(!box.checked) choices.delete(key);
          else choices.set(key,local?{projectId:id,versionId:select.value}:{materialId:id});
          counter();
        };
        box.onchange=changed;
        if(local){
          const prior=choices.get(key)?.versionId;
          loadVersions(id).then(all=>{
            if(!row.isConnected)return;
            select.replaceChildren(...all.map((v,i)=>new Option((i===0?'最新 · ':'')+'V'+v.number+' · '+date(v.createdAt),v.id)));
            if(prior) select.value=prior;
          }).catch(err=>{if(row.isConnected)error(err);});
          select.onchange=()=>{
            box.checked=true;changed();
            row.querySelector('a').href=editorUrl(state.workbenchURL,id,select.value,true);
          };
        }else row.querySelector('button').onclick=async()=>{
          try { await openViewer(await api('materials/'+id+'/preview',{}),shelf.find(m=>m.id===id).title); }
          catch(err){error(err);}
        };
      }
    }
    root.querySelectorAll('[data-shelf]').forEach(b=>b.onclick=()=>{active=b.dataset.shelf;search.value='';draw();});
    search.oninput=draw;
    draw();
  };
}

// resources
const action=(name,id,text)=>'<button type="button" class="text-button" data-action="'+name+'" data-id="'+e(id)+'">'+text+'</button>';
const scopes={private:'个人资源',shared:'共享资源',legacy:'旧项目 · 待确认归属',public:'公共资源'};
const dateTime=value=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'未记录';
export function resourceInfo(state,p,isProject){
 const {data}=state;
 const materials=isProject?data.materials.filter(m=>m.projectId===p.id):[p];
 const ids=new Set(materials.map(m=>m.id));
 const linked=data.lessonMaterials.filter(x=>ids.has(x.materialId));
 const courses=data.courses.filter(c=>data.lessons.some(l=>l.courseId===c.id&&linked.some(x=>x.lessonId===l.id)));
 const sent=data.publications.filter(pub=>ids.has(pub.materialId)&&pub.status==='published');
 const latestSent=sent.some(pub=>!isProject||materials.some(m=>m.id===pub.materialId&&m.versionId===p.latestVersionId));
 const status=['running','starting','queued'].includes(p.run?.status)?'生成中':
   p.latestVerification==='failed'?'需要修复':latestSent?'已发布':
   ['pending','running'].includes(p.latestVerification)||['warning','needs_review'].includes(p.run?.status)?'待验收':'已完成';
 const scope=isProject?(p.visibility||(p.ownerId?'private':'legacy')):'private';
 const subject=state.subjects.filter(s=>s.id===p.subjectId||courses.some(c=>c.subjectKey===s.id)).map(s=>s.name).join(' ');
 const courseNames=courses.map(c=>c.title).join('、');
 const published=sent.map(pub=>(data.classes.find(c=>c.id===pub.classId)?.name||'教学班')+' '+materialLabel(materials.find(m=>m.id===pub.materialId)||pub)).join('、');
 const used=Math.max(0,...sent.map(s=>s.publishedAt),...materials.filter(m=>linked.some(x=>x.materialId===m.id)).map(m=>m.createdAt));
 const versions=[...new Set(materials.filter(m=>linked.some(x=>x.materialId===m.id)).map(materialLabel))].join('、');
 return {scope,status,subject,courseNames,published,used,versions,linked:!!linked.length};
}

export function projectRow(state,p,compact=false){
 const info=resourceInfo(state,p,true), own=p.ownerId===state.user.id,mutable=own||!p.ownerId;
 const from=p.derivedFrom;
 const origin=from?'副本源自《'+(from.title||from.projectId)+'》 · '+(from.versionNo?'V'+from.versionNo:String(from.versionId||'').slice(0,8)):'工坊项目';
 const meta=[info.status,p.versionCount?'最新 V'+p.versionCount:'等待首版',info.courseNames||'未关联课次'].join(' · ');
 const summary='<h3 title="'+e(p.title)+'">'+e(p.title)+'</h3><small>'+e(meta)+'</small>';
 if(!p.versionCount)return '<article class="asset compact"><div>'+summary+action('studio',p.id,'查看进度')+'</div></article>';
 if(compact)return '<article class="asset compact"><div>'+summary+'<small>'+dateTime(p.updatedAt)+' 更新</small><div class="quick-project">'+
  action('studio',p.id,'继续备课')+action('present',p.id,'放映')+'</div></div></article>';
 const actions=p.archived?'':action('edit-project',p.id,'画布编辑')+action('studio',p.id,'继续备课')+
   action('present',p.id,'进入课堂')+action('associate','project|'+p.id,'关联课次')+action('versions',p.id,'历史版本');
 const more=mutable?'<details class="asset-more"><summary>更多操作</summary><div>'+
   action('favorite',p.id,p.favorite?'取消收藏':'收藏')+action('archive',p.id,p.archived?'恢复':'归档')+
   action('rename',p.id,'重命名')+(own?action('share',p.id,p.visibility==='shared'?'取消共享':'共享项目'):action('claim',p.id,'确认归属'))+'</div></details>':'';
 return '<article class="asset" data-key="'+e(p.id)+'"><div>'+summary+
  '<small>'+e([scopes[info.scope],origin,info.subject,p.favorite?'已收藏':'',p.archived?'已归档':''].filter(Boolean).join(' · '))+'</small>'+
  '<small>创建 '+dateTime(p.createdAt)+' · 更新 '+dateTime(p.updatedAt)+' · '+p.versionCount+' 个版本 · 编号 '+e(p.id.slice(0,8))+'</small>'+
  (info.versions?'<small>已关联 '+e(info.versions)+(info.published?' · 已发布至 '+e(info.published):' · 学生暂不可见')+'</small>':'')+
  '<div class="row-actions">'+actions+more+'</div></div></article>';
}

export const resourceFilters='<select id="asset-status" aria-label="课件状态">'+
 [['','全部在用资源'],['favorite','已收藏'],['linked','已关联'],['free','未关联'],['published','已发布'],['archived','已归档']].map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+
 '</select><select id="asset-scope" aria-label="可见范围"><option value="">全部来源</option><option value="private">个人资源</option><option value="shared">共享资源</option><option value="legacy">待确认归属</option></select>'+
 '<select id="asset-order" aria-label="资源排序"><option value="updated">最近修改</option><option value="used">最近使用</option><option value="created">创建时间</option></select>'+
 '<label>更新自<input type="date" id="asset-since"></label>';
export function bindResources(state,$){
 const {data}=state;
 const controls=['search','status','scope','order','since'].map(k=>$('asset-'+k));
 const panels=['project-list','material-list'].map((id,i)=>{
   const panel=$(id),items=i?data.materials:data.projects;
   const rows=[...panel.querySelectorAll('.asset,.material-row')].map((node,index)=>{
     const p=items[index],info=resourceInfo(state,p,!i);
     const updated=new Date(p.updatedAt||p.createdAt).getTime();
     return {node,p,info,updated,used:info.used,created:new Date(p.createdAt||p.updatedAt).getTime(),
       text:[p.title,info.subject,info.courseNames,info.status,info.published,p.id].join(' ').toLowerCase()};
   });
   return {panel,rows};
 });
 function filter(){
   const [raw,status,scope,order,since]=controls.map(f=>f.value),query=raw.trim().toLowerCase();
   state.assetFilters=controls.map(c=>c.value);
   const searching=!!(query||status||scope||since);
   const counts=panels.map(({panel,rows})=>{
     let count=0;
     for(const row of rows.sort((a,b)=>b[order]-a[order]||b.updated-a.updated)){
       const {p,info,node}=row;
       node.hidden=!!p.archived!==(status==='archived')||!row.text.includes(query)||!!scope&&scope!==info.scope||
         !!since&&row.updated<Date.parse(since+'T00:00:00+08:00')||
         status==='favorite'&&!p.favorite||status==='linked'&&!info.linked||status==='free'&&info.linked||status==='published'&&!info.published;
       if(!node.hidden)count++;
       node.parentElement.append(node);
     }
     panel.hidden=!!rows.length&&!count||searching&&!count;
     return count;
   });
   $('asset-result').textContent=counts[0]+counts[1]?'工坊项目 '+counts[0]+'　已入库 '+counts[1]:
     searching?'没有匹配的课件，请调整筛选条件。':'暂无在用课件，可导入课件或新建备课项目。';
   $('clear-search').hidden=!searching&&order==='updated';
 }
 controls.forEach((field,i)=>{if(state.assetFilters)field.value=state.assetFilters[i];field.oninput=filter;});
 $('clear-search').onclick=()=>{controls.forEach(c=>c.value=c.id==='asset-order'?'updated':'');filter();controls[0].focus();};
 filter();
}

export function resourceActions({state,form,api,input,$,toast,refresh}){
 const get=id=>state.data.projects.find(p=>p.id===id);
 const update=(id,patch)=>api('workshop/'+id,patch,'PATCH');
 return {
   async favorite(id){await update(id,{favorite:!get(id).favorite});await refresh();},
   async archive(id){const archived=!get(id).archived;await update(id,{archived});await refresh();toast(archived?'已归档，已关联的快照和发布记录保持不变。':'已恢复到资源中心。');},
   rename(id){form('重命名备课项目',input('title','项目名称','text','required maxlength="120"',get(id).title),data=>update(id,{title:data.title}));},
   claim(id){form('确认历史项目归属','<p>《'+e(get(id).title)+'》尚无明确归属，同目录教师目前可以访问。请确认这是你的项目。确认后项目将归入你的个人资源。</p>',()=>update(id,{claim:true}),'确认归属');},
   share(id){
     const shared=get(id).visibility==='shared';
     form(shared?'取消共享':'共享备课项目','<p>'+e(get(id).title)+'</p><p>'+(shared?'其他教师将无法再访问原项目。已保存的副本和快照保持不变。':'同目录其他教师将能只读访问课件源内容和教师讲稿，可另存副本，不能改动原项目。')+'</p>',
      ()=>update(id,{visibility:shared?'private':'shared'}),shared?'取消共享':'确认共享');
   },
   async versions(id){
     const {versions}=await api('workshop/'+id+'/versions');
     form('历史版本 · '+get(id).title,versions.map(v=>'<div class="version-row"><strong>V'+v.number+' · '+e(v.label)+'</strong><p>'+dateTime(v.createdAt)+' '+e(v.note)+'</p>'+
       '<a class="text-button" target="_blank" rel="noopener" href="'+e(editorUrl(state.workbenchURL,id,v.id,true))+'">预览此版</a>'+
       action('associate','project|'+id+'|'+v.id,'关联此版')+'</div>').join(''),async()=>{},'完成');
   }
 };
}
