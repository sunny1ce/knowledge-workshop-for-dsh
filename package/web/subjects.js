/** Logical folders; assignments never edit the teacher's materials. */
export function createSubjectTools({$,api,escape,current,updateCourse,renderConversation,renderList,showError,toast}){
 let folders=[],directions=[],manageCourseId=null;
 const strip=document.createElement('div');strip.className='subject-filter';
 strip.innerHTML='<select id="subject-filter" aria-label="小学科筛选"><option value="all">全部小学科</option><option value="unassigned">待分类</option></select><button id="subject-open" type="button" class="quiet" aria-label="小学科管理">管理</button>';
 document.querySelector('.library-tools').after(strip);
 const dialog=document.createElement('dialog');dialog.id='subject-dialog';
 dialog.innerHTML='<div class="dialog-heading"><h2>学院课程方向</h2><button id="subject-close" type="button" class="icon-button" aria-label="关闭小学科管理">×</button></div><form id="subject-form"><label for="subject-target">文件夹</label><select id="subject-target" aria-label="管理小学科"></select><label for="subject-name">小学科名称</label><input id="subject-name" required maxlength="40"><label for="subject-direction">基础方向</label><select id="subject-direction" aria-label="基础方向"></select><div class="subject-actions"><button id="subject-create" type="submit" class="primary">新增文件夹</button><button id="subject-rename" type="button" class="secondary">重命名所选</button></div></form>';
 document.body.append(dialog);
 const organize=document.createElement('button');organize.id='subject-organize';organize.type='button';organize.className='secondary';organize.textContent='整理待分类';
 const report=document.createElement('div');report.id='subject-organization-result';report.setAttribute('role','status');
 $('subject-form').after(organize,report);
 const newField=document.createElement('label');newField.id='subject-new-label';newField.htmlFor='subject-new';newField.textContent='所属小学科';
 const newSelect=document.createElement('select');newSelect.id='subject-new';newSelect.setAttribute('aria-label','新课程小学科');newField.append(newSelect);$('new-title').parentElement.after(newField);
 const management=document.createElement('div');management.className='subject-course-assignment';
 management.innerHTML='<label for="subject-course">所属小学科</label><select id="subject-course" aria-label="课程小学科"></select><p id="subject-assignment-reason"></p><button id="subject-move" type="button" class="secondary">保存归属</button>';
 $('manage-title').after(management);
 const options=()=>folders.map(s=>`<option value="${escape(s.id)}">${escape(s.name)}</option>`).join('');
 function render(){
  const selected=$('subject-filter').value,newValue=$('subject-new').value,courseValue=$('subject-course').value,target=$('subject-target').value;
  $('subject-filter').innerHTML='<option value="all">全部小学科</option><option value="unassigned">待分类</option>'+options();
  if(selected==='all'||selected==='unassigned'||folders.some(f=>f.id===selected))$('subject-filter').value=selected;
  for(const [id,value] of [['subject-new',newValue],['subject-course',courseValue]]){$(id).innerHTML='<option value="">暂不选择</option>'+options();if(folders.some(f=>f.id===value))$(id).value=value;}
  $('subject-target').innerHTML=options();if(folders.some(f=>f.id===target))$('subject-target').value=target;
  $('subject-direction').innerHTML=directions.map(s=>`<option value="${escape(s.id)}">${escape(s.name)}</option>`).join('');
 }
 function fillManagement(){const selected=folders.find(f=>f.id===$('subject-target').value);$('subject-name').value=selected?.name||'';$('subject-direction').value=selected?.direction||directions[0]?.id||'';}
 const load=async()=>{const data=await api('subjects');folders=data.subjects;directions=data.directions;render();};
 $('subject-filter').onchange=()=>renderList();
 $('subject-open').onclick=()=>{const value=$('subject-filter').value;if(folders.some(f=>f.id===value))$('subject-target').value=value;fillManagement();dialog.showModal();};
 $('subject-close').onclick=()=>dialog.close();$('subject-target').onchange=fillManagement;
 $('subject-form').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const {subject}=await api('subjects',{name:$('subject-name').value,direction:$('subject-direction').value});await load();$('subject-target').value=subject.id;fillManagement();toast('小学科文件夹已创建。');}catch(error){showError(error);}finally{button.disabled=false;}};
 $('subject-rename').onclick=async e=>{const target=$('subject-target').value;e.target.disabled=true;try{await api('subjects/'+encodeURIComponent(target),{name:$('subject-name').value},'PATCH');await load();$('subject-target').value=target;fillManagement();renderList();toast('小学科名称已更新。');}catch(error){showError(error);}finally{e.target.disabled=false;}};
 organize.onclick=async()=>{organize.disabled=true;try{const result=await api('subjects/organize',{});for(const course of result.courses)updateCourse(course);report.innerHTML=result.results.length?'<ul>'+result.results.map(item=>`<li><strong>${escape(item.title)}</strong> · ${escape(folders.find(f=>f.id===item.subjectId)?.name||'待分类')}<p>${escape(item.reason)}</p></li>`).join('')+'</ul>':'没有需要重新整理的项目。';renderConversation();}catch(error){showError(error);}finally{organize.disabled=false;}};
 function showReason(course){$('subject-assignment-reason').textContent=[course?.subjectClassification?.reason,...(course?.subjectTags||[]).map(id=>directions.find(d=>d.id===id)?.name).filter(Boolean)].filter(Boolean).join(' · ');}
 $('manage-course').addEventListener('click',()=>{manageCourseId=current()?.id;$('subject-course').value=current()?.subjectId||'';$('subject-move').disabled=current()?.run?.status==='running';showReason(current());});
 $('subject-move').onclick=async e=>{const target=manageCourseId;if(!target)return;e.target.disabled=true;try{const {course}=await api(`courses/${target}/subject`,{subjectId:$('subject-course').value||null},'PUT');updateCourse(course);if(current()?.id===target){renderConversation();showReason(course);}toast('课程归属已保存。');}catch(error){showError(error);}finally{e.target.disabled=false;}};
 return{load,
  matches:course=>{const id=$('subject-filter').value;return id==='all'||id==='unassigned'&&!course.subjectId||course.subjectId===id;},
  selected:()=>folders.some(s=>s.id===$('subject-filter').value)?$('subject-filter').value:null,
  label:course=>folders.find(s=>s.id===course.subjectId)?.name||'待分类',
  prepareCreation:rename=>{newField.hidden=rename;if(!rename)newSelect.value=folders.some(s=>s.id===$('subject-filter').value)?$('subject-filter').value:'';},
  creationSubject:()=>newSelect.value||null
 };
}
