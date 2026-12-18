import { e, materialLabel } from './views.js';
import { timeline, overlaps, applies, classDate, dayNames, planLessons, weekday, weekOf, weeksIn } from './calendar.js';

const option=(id,name,value)=>`<option value="${e(id)}" ${String(value)===String(id)?'selected':''}>${e(name)}</option>`;
const pair=(a,b)=>`<div class="form-grid">${a}${b}</div>`;
const frequency={all:'每周',odd:'单周',even:'双周'};
const daySelect=(day,optional='')=>`<label>上课星期<select name="weekday">${optional?option('',optional,day):''}${dayNames.map((name,i)=>option(i+1,'星期'+name,day)).join('')}</select></label>`;
const classesFor=(data,id)=>data.classes.filter(c=>c.courseId===id);
const nameFor=(data,id)=>data.classes.find(c=>c.id===id)?.name||'全部教学班';
const classSelect=(classes,value)=>classes.length?`<label>适用教学班<select name="classId">${option('','全部教学班',value)}${classes.map(c=>option(c.id,c.name,value)).join('')}</select></label>`:'';
const timeText=s=>s.startTime?s.startTime+'–'+s.endTime:'';
const ruleText=s=>frequency[s.frequency]+' · 星期'+dayNames[s.weekday-1]+' '+timeText(s);
export function scheduleBar(data,courseId) {
  const slots=data.slots.filter(s=>s.courseId===courseId);
  return `<section class="schedule-bar"><div class="section-heading"><h2>上课规律</h2><div class="row-actions">
    <button class="text-button" data-action="slot">＋ 添加时段</button>
    ${slots.length?'<button class="secondary" data-action="generate">生成学期课表</button>':''}</div></div>
    ${slots.length?slots.map(s=>`<div class="slot-row"><span>${e(ruleText(s))} · 第 ${s.firstWeek}–${s.lastWeek} 周 · ${e(nameFor(data,s.classId))} ${e(s.room)}</span>
    <button class="text-button" data-action="slot" data-id="${s.id}">修改</button><button class="text-button" data-action="remove-slot" data-id="${s.id}">移除</button></div>`).join(''):'<p class="muted">设置每周上课时间后，选择教学周会自动填写日期。</p>'}</section>`;
}

export function installPlanner({state,form,input,select,api,toast,$}) {
  const term=()=>state.data.semesters.find(t=>t.id===state.semesterId);
  const week=(name,title,value)=>input(name,title,'number',`min="1" max="${weeksIn(term())}" required`,value);
  const times=(s={})=>pair(input('startTime','开始时间','time','',s.startTime||''),input('endTime','结束时间','time','',s.endTime||''))+
    input('room','上课地点','text','maxlength="80" placeholder="可选"',s.room||'');
  const ruleFields=(s={},optional=false)=>pair(daySelect(s.weekday,optional?'稍后设置':''),select('frequency','重复规律',Object.entries(frequency).map(([id,name])=>({id,name})),s.frequency||'all'))+
    pair(week('firstWeek','起始周',s.firstWeek||1),week('lastWeek','结束周',s.lastWeek||weeksIn(term())))+times(s);
  const ruleValues=v=>({...v,weekday:Number(v.weekday),firstWeek:Number(v.firstWeek),lastWeek:Number(v.lastWeek)});
  function lesson(id) {
    const {data,courseId}=state, current=data.lessons.find(l=>l.id===id);
    const rules=data.slots.filter(s=>s.courseId===courseId);
    const initial=current?null:rules[0];
    const first=initial?Array.from({length:weeksIn(term())},(_,i)=>i+1).find(w=>applies(initial,w)&&classDate(term(),w,initial.weekday)&&
      !data.lessons.some(l=>l.slotId===initial.id&&l.originalWeek===w)):null;
    const ruleSelect=!current&&rules.length?`<label>上课时段<select name="slotId">
      ${rules.map(s=>option(s.id,ruleText(s)+' · '+nameFor(data,s.classId)+' · 第'+s.firstWeek+'–'+s.lastWeek+'周',initial.id)).join('')}
      ${option('','自定义时间 / 补课','-')}</select></label>`:'';
    const slot=current||initial||{};
    form(current?'编辑课次与调课':'添加课次',
      input('title','课次主题','text','required maxlength="120"',current?.title||'')+ruleSelect+
      pair(week('weekNo','教学周',current?.weekNo||first||initial?.firstWeek||1),
        daySelect(initial?.weekday||(current?.lessonDate?weekday(current.lessonDate):''),'手动选日期'))+
      input('lessonDate','上课日期（可选）','date',`min="${term().startDate}" max="${term().endDate}"`,current?.lessonDate||'')+
      '<p id="date-feedback" class="field-note" role="status"></p>'+times(slot)+classSelect(classesFor(data,courseId),slot.classId),
      async values=>{
        const body={...values,weekNo:Number(values.weekNo),courseId};
        if(!body.lessonDate && body.weekday) throw Error('该周没有匹配的上课日，请调整星期或选择手动日期。');
        await api(current?'lessons/'+id:'lessons',body,current?'PATCH':'POST');
      });
    const f=$('action-form').elements, note=$('date-feedback');
    const selected=()=>rules.find(s=>s.id===f.slotId?.value);
    function fillDate() {
      const w=Number(f.weekNo.value),day=Number(f.weekday.value),s=selected();
      f.lessonDate.value=classDate(term(),w,day);
      note.textContent=s&&!applies(s,w)?'此周不在所选规律内，可选自定义时间补课。':
        day&&!f.lessonDate.value?'本周没有对应的上课日，请检查学期结束日期。':f.lessonDate.value?'已匹配星期'+dayNames[day-1]+'，可手动调整本次日期。':'';
    }
    function useRule() {
      const s=selected();
      if(f.classId) f.classId.disabled=!!s;
      if(!s) {note.textContent='';return;}
      if(!applies(s,Number(f.weekNo.value))) f.weekNo.value=Array.from({length:weeksIn(term())},(_,i)=>i+1).find(w=>applies(s,w));
      for(const field of ['weekday','classId','room','startTime','endTime']) if(f[field]) f[field].value=s[field]||'';
      fillDate();
    }
    if(f.slotId) { f.slotId.onchange=useRule; useRule(); }
    f.weekNo.oninput=fillDate;
    f.weekday.onchange=fillDate;
    f.lessonDate.onchange=()=>{
      const value=f.lessonDate.value;
      if(!value){f.weekday.value='';note.textContent='';return;}
      f.weekNo.value=weekOf(term(),value);
      f.weekday.value=weekday(value);
      note.textContent='本次安排在第 '+f.weekNo.value+' 周，星期'+dayNames[weekday(value)-1]+'。';
    };
  }
  return {
    'new-course'(){
      const semesterId=state.semesterId;
      form('添加学期课程',input('title','课程名称','text','required maxlength="120"')+
        select('subjectKey','学院课程方向',[{id:'',name:'请选择学科方向'},...state.subjects])+
        '<details class="slot-settings"><summary>设置上课规律（可选）</summary>'+ruleFields({},true)+'</details>',
        async values=>{
          const {course}=await api('courses',{title:values.title,subjectKey:values.subjectKey,semesterId,
            slot:values.weekday?ruleValues(values):null});
          state.courseId=course.id;state.page='courses';state.tab='plan';
        });
      const fields=$('action-form').elements;
      let manual=false;
      fields.subjectKey.onchange=()=>{manual=true;};
      fields.namedItem('title').oninput=event=>{
        if(manual)return;
        const title=event.target.value.trim();
        const existing=state.data.courses.find(c=>c.title===title);
        const match=[
          [/密码|加密|签名/,'cryptography'],[/网络安全基础/,'foundations'],[/网络安全|通信安全/,'network'],
          [/计算机网络|网络协议|TCP|路由/i,'computer-networks'],[/数学|代数|概率|微积分|几何|统计/,'mathematics'],
          [/数据结构|算法/,'algorithms'],[/数据库|SQL/i,'databases'],[/物理/,'physics'],[/人工智能|机器学习|深度学习/,'ai'],
          [/操作系统|组成原理|计算机系统/,'computer-systems'],[/程序设计|编译|Python|Java/i,'programming'],
          [/数据安全|隐私/,'data'],[/软件工程|工程管理/,'engineering'],[/信息论|通信/,'communication']
        ].find(([pattern])=>pattern.test(title));
        fields.subjectKey.value=existing?.subjectKey||state.subjects.find(s=>s.name===title)?.id||match?.[1]||'';
      };
    },
    slot(id) {
      const {data,courseId}=state;
      const s=data.slots.find(s=>s.id===id)||{};
      form(id?'修改上课规律':'添加上课时段',classSelect(classesFor(data,courseId),s.classId)+ruleFields(s)+
        '<p class="field-note">已有课次不会被改动。可单独编辑课次进行调课。</p>',
        v=>api(id?'slots/'+id:'courses/'+courseId+'/slots',{courseId,...ruleValues(v)},id?'PATCH':'POST'));
    },
    'remove-slot'(id){
      form('移除上课规律','<p>保留已安排的课次和关联课件。</p>',()=>api('slots/'+id,{},'DELETE'),'确认移除');
    },
    'new-lesson':()=>lesson(''),
    'edit-lesson':lesson,
    generate(){
      const {data,courseId}=state, matches=item=>item.courseId===courseId;
      const pending=planLessons(term(),data.slots.filter(matches),data.lessons.filter(matches));
      if(!pending.length){toast('所有适用时段均已安排，没有重复生成。');return;}
      const conflicts=new Set(pending.filter((l,i)=>data.lessons.some(other=>overlaps(l,other))||pending.slice(0,i).some(other=>overlaps(l,other))));
      form('生成学期课表',`<p>将新增 ${pending.length} 次课。保留已有课次，生成后可逐次修改主题和日期。</p>
        <ol class="pending">${pending.map(l=>`<li>第 ${l.weekNo} 周　${l.lessonDate}　${e(timeText(l))} ${e(nameFor(data,l.classId))} ${e(l.room)}${conflicts.has(l)?' · 时间冲突，请调整':''}</li>`).join('')}</ol>`,
        async()=>{const result=await api('courses/'+courseId+'/generate',{});toast('已新增 '+result.created+' 次课');},'确认生成');
      if(conflicts.size)$('action-form').querySelector('[type=submit]').disabled=true;
    }
  };
}

// delivery

const showWeek=l=>'第 '+l.weekNo+' 周 · '+l.title.replace(/^第\s*\d+\s*周\s*[·，、-]\s*/,'');
const describe=(data,l)=>[data.semesters.find(t=>t.id===data.courses.find(c=>c.id===l.courseId)?.semesterId)?.name,
  data.courses.find(c=>c.id===l.courseId)?.title,showWeek(l),l.lessonDate,l.startTime,
  data.classes.find(c=>c.id===l.classId)?.name].filter(Boolean).join(' / ');

export function delivery({state,form,api,toast,$,input,select,refresh}){
  function publish(id,preferred=''){
    const [lessonId,materialId]=id.split('|'), {data}=state;
    const lesson=data.lessons.find(l=>l.id===lessonId),material=data.materials.find(m=>m.id===materialId);
    if(!lesson||!material)throw Error('课次或材料已变化，请刷新。');
    const classes=data.classes.filter(c=>c.courseId===lesson.courseId&&(!lesson.classId||c.id===lesson.classId));
    const active=classes.filter(c=>c.active),target=classes.find(c=>c.id===lesson.classId);
    const details='<dl class="delivery-summary"><dt>教学安排</dt><dd>'+e(describe(data,lesson))+'</dd>'+
      '<dt>课件快照</dt><dd>'+e(material.title)+' · '+e(materialLabel(material))+'</dd>'+
      '<dt>学生可见</dt><dd>互动课件、离线互动包和静态 PPTX。学生版不含教师讲稿、备注或备课源文件。</dd></dl>'+
      '<button type="button" class="secondary" data-action="preview-material" data-id="'+materialId+'">学生视角预览</button>';
    if(!active.length){
      form('发布前核对',details+(target?'<p>对应的教学班已归档，请先恢复课堂。</p>':
        '<p>本课程还没有可接收材料的教学班。建班后将返回确认页，学生暂不可见。</p>'+input('name','教学班名称','text','required maxlength="80"')),
        async values=>{
          const result=target?await api('classes/'+target.id,{active:true},'PATCH'):await api('classes',{name:values.name,courseId:lesson.courseId});
          if(!$('form-dialog').open)return;
          await refresh();
          if($('form-dialog').open)publish(id,result.class.id);
        },target?'恢复并返回确认':'创建教学班');
      return;
    }
    const ruleFrom=v=>({prompt:v.practicePrompt,answer:v.practiceAnswer,hint:v.practiceHint,mode:v.mode,unit:v.unit,
      aliases:v.aliases,tolerance:v.tolerance,convert:!!v.convert,requireUnit:!!v.requireUnit,ignoreCase:!!v.ignoreCase});
    form('发布到教学班',details+input('publicationName','发布名（选填）','text','maxlength="80" placeholder="例如：课堂修订版"')+'<details><summary>可选在线练习</summary><label><input type="checkbox" name="enablePractice"> 开启一道简答练习（仅在线判分）</label>'+input('practicePrompt','题目','text','maxlength="200"')+'<label>核对方式<select name="mode"><option value="text">严格文字（含单位，区分大小写）</option><option value="numeric">数值与单位</option></select></label>'+input('practiceAnswer','参考答案','text','maxlength="100"')+'<label id="case-option"><input type="checkbox" name="ignoreCase">普通文字忽略大小写（含数字时禁用）</label><div id="numeric-options" hidden>'+input('unit','目标单位，如 ms','text','maxlength="24"')+input('aliases','等价别名，用逗号分隔')+input('tolerance','绝对容差，默认 0')+'<label><input type="checkbox" name="convert">允许换算（时间、功率、数据速率）</label><label><input type="checkbox" name="requireUnit">必须使用目标单位</label></div>'+input('practiceHint','错答提示','text','maxlength="200" placeholder="例如：请区分发送时延和传播时延"')+input('trial','试判答案')+'<button type="button" id="trial-answer">试判（不计入统计）</button><p id="trial-result" role="status"></p></details><div id="same-materials" ></div><div class="recipient">'+select('classId','接收材料的教学班',active,preferred)+
      '<p id="recipient-count" role="status"></p></div>',async ({classId,publicationName,duplicateChoice,enablePractice,...values})=>{
        const group=active.find(c=>c.id===classId);
        const replaceIds=duplicateChoice==='replace'?duplicates(classId).map(p=>p.id):[];
        const practice=enablePractice?ruleFrom(values):null;
        await api('publications',{classId,lessonId,materialId,publicationName,practice,replaceIds,memberCount:group.memberCount});
        toast('已发布《'+material.title+'》至 '+group.name+'，当前 '+group.memberCount+' 位学生可领取。');
      },'发布');
    const practiceForm=$('action-form'),controls=practiceForm.elements;
    let trialVersion=0;
    controls.mode.closest('details').oninput=()=>{
      trialVersion++;$('trial-result').textContent='';
      const numeric=controls.mode.value==='numeric';
      $('numeric-options').hidden=!numeric;$('case-option').hidden=numeric;
      controls.ignoreCase.disabled=numeric||/\d/.test(controls.practiceAnswer.value);
      controls.practiceAnswer.placeholder=numeric?'只填数字，例如 5':'例如 5 ms';
      controls.convert.disabled=controls.requireUnit.checked;
    };
    $('trial-answer').onclick=async()=>{
      const values=Object.fromEntries(new FormData(practiceForm)),out=$('trial-result'),ticket=++trialVersion;
      try{
        const result=await api('practice-preview',{practice:ruleFrom(values),answer:values.trial});
        if(ticket===trialVersion)out.textContent=result.message;
      }catch(err){if(ticket===trialVersion)out.textContent=err.message;}
    };
    const duplicates=classId=>data.publications.filter(p=>p.classId===classId&&p.lessonId===lessonId&&p.status==='published'&&p.materialId!==materialId&&data.materials.some(m=>m.id===p.materialId&&m.title===material.title));
    const field=$('action-form').elements.classId;
    field.onchange=()=>{
      const c=active.find(c=>c.id===field.value);
      const sent=data.publications.find(p=>p.classId===c.id&&p.lessonId===lessonId&&p.materialId===materialId);
      const already=sent?.status==='published',others=duplicates(c.id);
      $('same-materials').innerHTML=already||!others.length?'':'<p>该班本课次已发布同名材料</p>'+others.map(p=>'<p>'+e(p.publicationName||material.title)+' · '+e(materialLabel(data.materials.find(m=>m.id===p.materialId)))+' · '+e(new Date(p.publishedAt).toLocaleString('zh-CN'))+' <button type="button" data-action="preview-material" data-id="'+e(p.materialId)+'">预览</button></p>').join('')+'<label>同名材料处理<select name="duplicateChoice" required><option value="">请选择</option><option value="keep">保留全部</option><option value="replace">撤回以上材料并发布本份</option></select></label>';
      $('recipient-count').textContent='接收学生 '+c.memberCount+' 人。'+(already?'该班已收到这个版本。':c.memberCount?'发布后，后续入班的学生也能领取。':'学生加入后即可领取。');
      const submit=$('action-form').querySelector('[type=submit]');
      submit.disabled=already;
      submit.textContent=already?'已发布':sent?'重新发布':'发布';
    };
    field.onchange();
  }
  async function associate(id){
    const [type,key,versionId]=id.split('|');
    const {data}=state,project=type==='project';
    const source=(project?data.projects:data.materials).find(p=>p.id===key);
    if(!source)throw Error('未找到要关联的课件，请刷新后重试。');
    const versions=project?(await api('workshop/'+key+'/versions')).versions:[];
    if(project&&!versions.length)throw Error('请先保存一个可用版本。');
    const {sorted}=timeline(data.lessons);
    if(!sorted.length){
      form('还没有课次','<p>先在教学管理中创建学期课程并添加课次，再从课次选择这份课件。</p>',async()=>{
        Object.assign(state,{page:'courses',tab:'plan',courseId:null});
      },'前往教学管理');
      return;
    }
    const lessons=sorted.map(l=>({id:l.id,name:describe(data,l)}));
    const markup='<h3>'+e(source.title)+'</h3>'+(project?select('versionId','关联版本',versions.map(v=>({id:v.id,name:'V'+v.number+' · '+(v.note||v.label||v.createdAt)})),versionId||versions[0].id):
      '<p>快照 '+e(materialLabel(source))+'</p>')+
      '<label>查找课次<input id="find-lesson" type="search" placeholder="课程、日期或课次主题"></label>'+
      select('lessonId','目标课次',lessons,timeline(sorted).upcoming[0]?.id)+
      '<p class="field-note">保留固定快照，关联后学生暂不可见。下一步可核对发布范围。</p>';
    form('关联到课次',markup,async values=>{
      const item=project?{projectId:key,versionId:values.versionId}:{materialId:key};
      const {links}=await api('lessons/'+values.lessonId+'/attach',{items:[item]});
      toast('已关联课件，尚未发布的快照暂不对学生开放。');
      if(!$('form-dialog').open)return;
      await refresh();
      if($('form-dialog').open)publish(values.lessonId+'|'+links[0].materialId);
    },'关联并核对发布');
    $('find-lesson').oninput=event=>{
      const query=event.target.value.trim().toLowerCase();
      const matches=lessons.filter(l=>l.name.toLowerCase().includes(query));
      $('action-form').elements.lessonId.replaceChildren(...matches.map(l=>new Option(l.name,l.id)));
      if(!matches.length)$('action-form').elements.lessonId.add(new Option('没有匹配的课次',''));
    };
  }
  return {publish,associate,
    'complete-history'(){
      const rows=timeline(state.data.lessons.filter(l=>l.courseId===state.courseId)).history;
      form('补标历史课次','<p>将以下 '+rows.length+' 次课标为已授课，可在课次上逐一撤销。</p><ol class="pending">'+
        rows.map(l=>'<li>'+e(describe(state.data,l))+'</li>').join('')+'</ol>',
        ()=>api('lessons/progress',{ids:rows.map(l=>l.id)},'PATCH'),'确认补标');
    }
  };
}
