import {lessonState,timeline} from './calendar.js';
import {scheduleBar} from './planner.js';
function practiceSummary(s,time){
 if(!s)return '';
 return '<br>作答 '+s.attempted+' 人 · 答对 '+s.solved+' 人 · 首次答对 '+(s.legacy?'未知':s.firstCorrect+' 人')+
   ' · 尚未答对 '+s.unsolved+' 人 · 待复核 '+s.pending+' 人 · 未提交 '+s.unattempted+' 人'+
   '<br>提交 '+s.attempts+' 次 · 正确 '+s.correct+' 次'+(s.legacy?' · 旧规则判分，建议复核':'')+
   '<br><small>本班在班学生 '+s.members+' 人 · 截至 '+e(new Date(time).toLocaleString('zh-CN'))+'</small> ';
}
export const e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const materialLabel=m=>m.versionNo?'V'+m.versionNo:'独立导入 · '+(m.materialId||m.id).slice(0,8);
export const date=value=>value?new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',timeZone:'Asia/Shanghai'}).format(new Date(value)):'未安排日期';
const button=(action,text,id='',extra='')=>`<button type="button" data-action="${action}"${id?` data-id="${e(id)}"`:''} ${extra}>${text}</button>`;
export const empty=(title,action='',text='')=>`<div class="empty"><h2>${e(title)}</h2>${action?button(action,text):''}</div>`;
export function authView(mode='login'){
 const register=mode==='register';return `<section class="auth-layout"><div class="auth-intro"><span class="intro-mark" aria-hidden="true">教 · 学</span><h1>从一堂课，<br>安排整个学期。</h1><p>教师整理教学计划与课堂材料，学生在自己的课堂里接收与学习。</p><div class="intro-flow"><span>学期</span><i></i><span>课程</span><i></i><span>课堂</span></div></div><section class="auth-panel"><h2>${register?'创建账号':'登录教学空间'}</h2><form id="auth-form" data-mode="${mode}"><label>账号<input name="login" autocomplete="username" minlength="3" maxlength="48" required></label>${register?'<label>姓名<input name="name" autocomplete="name" maxlength="60" required></label><label>身份<select name="role" aria-label="身份"><option value="teacher">教师</option><option value="student">学生</option></select></label>':''}<label>密码<input name="password" type="password" autocomplete="${register?'new-password':'current-password'}" ${register?'minlength="10"':''} maxlength="128" required></label>${register?'<p class="field-note">密码至少10个字符。</p>':''}<button type="submit">${register?'创建账号':'登录'}</button></form><button type="button" class="text-button" data-action="auth-mode" data-id="${register?'login':'register'}">${register?'已有账号，去登录':'创建教师或学生账号'}</button></section></section>`;
}
function lessonProgress(lessons) {
 if (!lessons.length) return '';
 const done = lessons.filter(l => l.completedAt).length;
 const {history,upcoming:[next]}=timeline(lessons);
 return `<section class="lesson-progress" aria-label="授课进度">
   <strong>已授课 ${done} / ${lessons.length} 次</strong>
   <progress value="${done}" max="${lessons.length}" aria-label="已授课次数"></progress>
   <span>${next ? `下一课 · 第 ${next.weekNo} 周 · ${e(next.title)}` : done===lessons.length?'已完成全部课次':'暂无已排期的下一课'}</span>
   ${history.length?'<span>历史未标记 · '+history.length+' 次</span>'+button('complete-history','批量补标','','class="secondary"'):''}
 </section>`;
}

export function teacherView(state){
 const {data,semesterId,courseId,tab}=state,term=data.semesters.find(t=>t.id===semesterId),course=data.courses.find(c=>c.id===courseId&&c.semesterId===semesterId),courses=data.courses.filter(c=>c.semesterId===semesterId);
 const sidebar=`<aside class="semester-nav" aria-label="我的学期"><div class="section-heading"><h2>我的学期</h2>${button('new-semester','＋','','class="icon" aria-label="创建学期"')}</div>${data.semesters.map(t=>`<button class="semester-item ${t.id===semesterId?'selected':''}" data-action="semester" data-id="${t.id}" aria-pressed="${t.id===semesterId}"><strong>${e(t.name)}</strong><small>${e(t.startDate)} — ${e(t.endDate)}</small></button>`).join('')}<div class="sidebar-bottom">${button('library','我的课件库','','class="text-button"')}</div></aside>`;
 let body;
 if(tab==='library')body=`<div class="page-heading"><div><h1>我的课件库</h1><p class="muted">已导入的独立版本，可用于多个课次。</p></div>${button('import','导入课件')}</div>${materialRows(data.materials,state)}`;
 else if(!term)body=empty('还没有学期','new-semester','创建学期');
 else if(!course)body=`<div class="page-heading"><div><p class="eyebrow">${e(term.startDate)} — ${e(term.endDate)}</p><h1>${e(term.name)}</h1></div>${button('new-course','添加课程')}</div><section aria-label="学期课程" class="course-list">${courses.length?courses.map(c=>`<button class="course-row" data-action="course" data-id="${c.id}"><div><h2>${e(c.title)}</h2><p>${e(state.subjects.find(s=>s.id===c.subjectKey)?.name||'学院课程')}<span>${data.lessons.filter(l=>l.courseId===c.id).length} 次课</span><span>${data.classes.filter(k=>k.courseId===c.id&&k.active).length} 个教学班</span></p></div><span aria-hidden="true">↗</span></button>`).join(''):'<div class="empty"><h2>开始安排第一门课</h2><p class="muted">点右上角“添加课程”，填好课程名称和每周上课时间，就能生成学期课表。</p></div>'}</section>`;
 else{
  const lessons=data.lessons.filter(l=>l.courseId===course.id),classes=data.classes.filter(c=>c.courseId===course.id);
  const header=`<button type="button" class="text-button breadcrumb" data-action="semester" data-id="${semesterId}">${e(term.name)} / 全部课程</button><div class="page-heading"><div><h1>${e(course.title)}</h1><p class="muted">${e(state.subjects.find(s=>s.id===course.subjectKey)?.name)}</p></div>${tab==='classes'?button('new-class','创建教学班'):button('new-lesson','添加课次')}</div><nav class="page-tabs" aria-label="课程管理"><button data-action="tab" data-id="plan" aria-pressed="${tab==='plan'}">教学安排</button><button data-action="tab" data-id="classes" aria-pressed="${tab==='classes'}">教学班</button></nav>`;
  if(tab==='classes')body=header+`<section class="class-list" aria-label="教学班列表">${classes.length?classes.map(c=>`<article class="class-row"><div class="class-top"><div><h2>${e(c.name)}</h2><p class="muted">${c.memberCount} 位学生${c.active?'':' · 已归档'}</p></div>${button('members','管理学生',c.id,'class="secondary"')}</div><div class="invite-code"><span>课堂邀请码</span><code>${e(c.joinCode)}</code>${button('copy-code','复制',c.joinCode,'class="text-button"')}${button('rotate-code','更换',c.id,'class="text-button"')}</div><p class="muted">${state.studentURL?'学生访问地址 <a href="'+e(state.studentURL)+'#join='+e(c.joinCode)+'">'+e(state.studentURL)+'</a> '+button('show-invite','邀请链接与二维码',c.id,'class="text-button"'):'教学空间仅本机可访问。请通过离线互动包分发给其他设备。本机备课地址仅供教师使用。'}</p><div class="class-actions">${button(c.active?'archive-class':'restore-class',c.active?'归档课堂':'恢复课堂',c.id,'class="text-button"')}</div></article>`).join(''):'<div class="empty"><h2>还没有教学班</h2><p class="muted">点右上角“创建教学班”，把生成的邀请码发给学生。</p></div>'}</section>`;
  else body=header+scheduleBar(data,course.id)+lessonProgress(lessons)+`<section class="lesson-plan" aria-label="按周教学安排">${lessons.length?lessons.map(l=>{const ids=data.lessonMaterials.filter(x=>x.lessonId===l.id).map(x=>x.materialId),materials=data.materials.filter(m=>ids.includes(m.id));return `<article class="lesson-row"><div class="week-mark">第 ${l.weekNo} 周<small>${e(l.lessonDate)}</small><small>${lessonState(l)}</small>${button('lesson-progress',l.completedAt?'已授课 · 撤销':'标记已授课',l.id,`class="text-button lesson-toggle" aria-pressed="${Boolean(l.completedAt)}"`)}</div><div class="lesson-content"><div class="section-heading"><div><h2>${e(l.title.replace(/^第\s*\d+\s*周\s*·\s*/,''))}</h2><small>${[l.startTime&&l.startTime+'–'+l.endTime,l.room,classes.find(k=>k.id===l.classId)?.name].filter(Boolean).map(e).join(' · ')}</small></div><div class="row-actions">${button('edit-lesson','编辑 / 调课',l.id,'class="text-button"')}${button('attach','关联课件',l.id,'class="secondary"')}</div></div>${materials.map(m=>{const published=data.publications.filter(p=>p.lessonId===l.id&&p.materialId===m.id);return `<div class="lesson-material"><div><strong>${e(m.title)}</strong><small> · ${e(materialLabel(m))}</small>${data.projects?.some(p=>p.id===m.projectId && p.versionCount>m.versionNo)?button('attach','有新版 · 另行关联',l.id,'class="text-button"'):''}<div class="publication-list">${published.map(p=>`<p>${e(classes.find(k=>k.id===p.classId)?.name)} · ${p.publicationName?e(p.publicationName)+' · ':''}${p.status==='published'?`${p.openedCount} 人已打开${practiceSummary(p.practiceStats,p.statsAt)}`:'已撤回'}${p.status==='published'?button('revoke','撤回',p.id,'class="text-button"'):''}</p>`).join('')}</div></div><div class="row-actions">${button('preview-material','预览',m.id,'class="text-button"')}${button('publish',published.some(p=>p.status==='published')?'管理发布':'发布',l.id+'|'+m.id,'class="secondary"')}</div></div>`;}).join('')}</div></article>`;}).join(''):'<div class="empty"><h2>安排第一堂课</h2><p class="muted">点“添加课次”填写主题和教学周。设置固定上课时间后，也可以批量生成课表。</p></div>'}</section>`;
 }
 if(state.integrated)return `<section class="panel course-panel">${body}</section>`;
 return `<div class="teaching-layout">${sidebar}<section class="teaching-main">${body}</section></div>`;
}
export function materialRows(materials,state){return `<section aria-label="我的课件" class="material-library">${materials.length?materials.map(m=>`<article class="material-row"><div><h2>${e(m.title)}</h2><p class="muted">${date(m.createdAt)} 入库 · ${e(materialLabel(m))}</p></div><div class="row-actions">${button('preview-material','预览',m.id,'class="secondary"')}${state?button('associate','关联课次','material|'+m.id,'class="text-button"'):''}<a class="text-button" href="/api/materials/${m.id}/download">下载教师原包</a></div></article>`).join(''):empty('还没有导入课件','import','导入课件')}</section>`;}
export function studentView(state){
 const {data}=state;
 const courses=new Map(data.classes.map(c=>[c.courseId,c.courseTitle+' · '+c.teacherName+' · '+c.semesterName]));
 if(!courses.has(state.studentCourse))state.studentCourse='';
 const groups=data.classes.filter(c=>!state.studentCourse||state.studentCourse===c.courseId);
 if(!groups.some(c=>c.id===state.classFilter))state.classFilter='';
 const {classFilter}=state;
 const feed=data.publications.filter(p=>(!classFilter||p.classId===classFilter)&&(!state.studentCourse||p.courseId===state.studentCourse));
 const group=groups.find(c=>c.id===classFilter);
 const wait=group&&!group.active||groups.length&&groups.every(c=>!c.active)?'课堂已归档，暂停在线领取。':'暂无可领取的材料，请等待教师发布。';
 return `<section class="student-space"><div class="page-heading"><div><p class="eyebrow">${e(state.user.name)}</p><h1>我的课堂</h1></div><div class="row-actions">${button('refresh','刷新','','class="secondary"')}${button('join',data.classes.length?'加入其他课堂':'加入课堂')}</div></div>
 <div class="student-layout"><aside class="class-nav" aria-label="已加入课堂">
 ${courses.size?'<label>按课程筛选<select id="student-course"><option value="">全部课程</option>'+[...courses].map(([id,title])=>'<option value="'+id+'" '+(id===state.studentCourse?'selected':'')+'>'+e(title)+'</option>').join('')+'</select></label>':''}
 <button data-action="class-filter" data-id="" class="${classFilter?'':'selected'}">全部课堂<span>${groups.length}</span></button>
 ${groups.map(c=>`<button data-action="class-filter" data-id="${c.id}" class="${classFilter===c.id?'selected':''}"><strong>${e(c.courseTitle)}</strong><small>${e(c.teacherName)} · ${e(c.name)}${c.active?'':' · 已归档'}</small></button>`).join('')}</aside>
 <section class="student-feed" aria-label="教师发布的资料">${feed.length?'<h2>最近发布</h2>'+feed.map(p=>{
   const status=p.openedAt&&p.openedAt>=p.publishedAt?'已打开':p.newerVersion||p.generation>1?'已更新':'新材料';
   return `<article class="feed-row" data-publication="${p.id}"><div class="feed-meta"><span>${e(p.teacherName)} / ${e(p.courseTitle)}</span><span>${date(p.publishedAt)} · ${status}</span></div>
    <h2>${e(p.title)} · ${e(materialLabel(p))}</h2><p class="muted">第 ${p.weekNo} 周 · ${e(p.lessonTitle.replace(/^第\s*\d+\s*周\s*·\s*/,''))} · ${e(p.className)}</p>
    <div class="feed-actions">${button('open-publication',p.lastPage>1?'从上次继续 · 第 '+p.lastPage+' 页':'打开互动课件',p.id)}${p.lastPage>1?button('restart-publication','从头开始',p.id,'class="secondary"'):''}
    <a class="secondary" href="/api/publications/${p.id}/download?kind=zip">下载离线互动包</a>
    <a class="text-button" href="/api/publications/${p.id}/download?kind=pptx">下载 PPTX</a></div>
    ${p.practicePrompt?'<details><summary>在线练习</summary><label>'+e(p.practicePrompt)+(p.practiceNumeric?'（按数值与单位核对）':'（按文字核对，注意单位大小写）')+'<input maxlength="100" autocomplete="off" placeholder="填写答案及单位"></label>'+button('check-practice','提交答案',p.id)+'<p role="status"></p><details hidden><summary>上次提交</summary><p></p></details></details>':''}
    <p class="field-note">离线互动包解压后打开 index.html。PPTX 为静态课件，互动实验需要配套文件。</p>
   </article>`;
 }).join(''):data.classes.length?empty(wait):empty('还没有加入课堂','join','使用邀请码加入')}</section></div></section>`;
}

// invite
// QR Code Model 2, version 5-L, UTF-8 byte mode. The URL stays on this device.
export function inviteMatrix(text){
  const bytes=new TextEncoder().encode(text);
  if(bytes.length>106)return null;
  const data=[],push=(n,len)=>{for(let k=len-1;k>=0;k--)data.push((n>>>k)&1);};
  push(4,4);push(bytes.length,8);
  for(const b of bytes)push(b,8);
  push(0,4);
  const words=[];
  for(let i=0;i<data.length;i+=8)words.push(data.slice(i,i+8).reduce((v,b)=>(v<<1)|b,0));
  for(let i=0;words.length<108;i++)words.push(i%2?17:236);
  function mul(a,b){
    let out=0;
    for(;b;b>>=1){if(b&1)out^=a;a=(a<<1)^((a&128)?0x11d:0);}
    return out;
  }
  // One Reed–Solomon block, 108 data codewords and 26 check codewords.
  let g=[1],root=1;
  for(let n=0;n<26;n++){
    const next=[...g,0];
    g.forEach((v,i)=>next[i+1]^=mul(v,root));
    g=next;root=mul(root,2);
  }
  const check=Array(26).fill(0);
  for(const word of words){
    const lead=word^check.shift();check.push(0);
    for(let i=0;i<26;i++)check[i]^=mul(lead,g[i+1]);
  }
  const stream=words.concat(check),size=37;
  const cells=Array.from({length:size},()=>Array(size).fill(null));
  function pattern(x,y,r){
    for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
      if(!cells[y+j]||x+i<0||x+i>=size)continue;
      const d=Math.max(Math.abs(i),Math.abs(j));
      cells[y+j][x+i]=r===4?d!==2&&d!==4:d!==1;
    }
  }
  pattern(3,3,4);pattern(33,3,4);pattern(3,33,4);pattern(30,30,2);
  for(let i=8;i<size-8;i++)cells[6][i]=cells[i][6]=!(i%2);
  // Level L, mask 0, BCH format data.
  const format=i=>!!((0x77c4>>i)&1);
  for(let i=0;i<15;i++){
    if(i<8)cells[8][size-1-i]=format(i);
    else cells[size-15+i][8]=format(i);
    if(i<=7)cells[i<6?i:i+1][8]=format(i);
    else cells[8][i===8?7:14-i]=format(i);
  }
  cells[size-8][8]=true;
  let bit=0,up=true;
  for(let x=size-1;x>0;x-=2){
    if(x===6)x--;
    for(let j=0;j<size;j++){
      const y=up?size-1-j:j;
      for(const col of [x,x-1])if(cells[y][col]===null){
        const on=((stream[bit>>3]||0)>>(7-bit%8))&1;
        cells[y][col]=!!(on^Number((y+col)%2===0));bit++;
      }
    }
    up=!up;
  }
  return cells;
}
export function inviteCode(url){
  const cells=inviteMatrix(url);
  if(!cells)return '<p>地址过长，请复制邀请链接。</p>';
  const path=cells.flatMap((row,y)=>row.map((dark,x)=>dark?'M'+x+' '+y+'h1v1h-1z':'')).join('');
  return '<svg role="img" aria-label="课堂邀请二维码" width="225" height="225" viewBox="-4 -4 45 45" shape-rendering="crispEdges"><rect x="-4" y="-4" width="45" height="45" fill="white"/><path fill="black" d="'+path+'"/></svg>';
}
