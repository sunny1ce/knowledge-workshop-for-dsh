import {timeline,lessonState} from './calendar.js';
import {e,teacherView,materialRows} from './views.js';
import {addDays,dayNames,weekday,weekOf,weeksIn} from './calendar.js';
import {editorUrl,projectRow,resourceFilters} from './picker.js';

const paths={
  settings:'M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2M11 4h4v4h-4zM6 10h4v4H6zM14 16h4v4h-4z',
  lab:'M9 3h6m-5 0v7L4 20h16l-6-10V3M8 14h8',home:'M3 10L12 3l9 7v10H15v-6H9v6H3Z',
  courses:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  calendar:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2',
  studio:'M10 3Q11 11 19 12 11 13 10 21 9 13 1 12 9 11 10 3ZM19 2v6m-3-3h6',
  library:'M3 5h5l2 3h11v12H3zM3 11h18',
  students:'M15 20v-2a6 5 0 0 0-12 0v2M9 4a3.5 3.5 0 1 0 .01 0M16 5a3 3 0 0 1 0 6m1 3q5 0 5 6',
  classroom:'M3 4h18v13H3zM12 17v4m-4 0h8M10 8l4 2.5-4 2.5z',
  right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',
  arrow:'M4 12h16m-6-6 6 6-6 6', check:'m4 12 5 5L20 6',
  pin:'M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13M15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
};
const icon=id=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id]}"/></svg>`;
const act=(action,id='',label='',css='text-button')=>`<button type="button" class="${css}" data-action="${action}" data-id="${e(id)}">${label}</button>`;
const pages={experiments:'微实验库',templates:'课件模板',knowledge:'学科资料',models:'模型设置',settings:'个人设置',lab:'微实验编排',home:'教学首页',courses:'我的课程',calendar:'教学日历',studio:'AI 备课',library:'课件中心',classroom:'课堂教学',students:'学生管理'};
const many=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const short=d=>Number(d.slice(5,7))+'月'+Number(d.slice(8))+'日';
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
const linkFor=(data,l)=>data.lessonMaterials.filter(m=>m.lessonId===l.id).map(m=>data.materials.find(a=>a.id===m.materialId)).filter(Boolean);
const courseName=(data,l)=>data.courses.find(c=>c.id===l.courseId)?.title;
const letter=t=>[...t].slice(0,1).join('');
const meta=(data,l)=>[data.classes.find(c=>c.id===l.classId)?.name,l.room].filter(Boolean).map(e).join(' · ');

export function illustration(style) {
  const lines=style==='forest'
    ? `<circle cx="326" cy="50" r="31" fill="#eea66c"/>`+many(36,i=>`<path d="M10 ${158+i*2} Q100 ${62+i*2} 186 ${106+i*2} T340 ${98+i*2} T500 ${48+i*2}" />`)+many(32,i=>`<path d="M-20 ${160+i*2} Q80 ${33+i*3} 174 ${80+i*2} T480 ${100+i*3}" opacity=".5"/>`)
    :style==='night'
    ?many(13,i=>`<ellipse cx="286" cy="84" rx="${135-i*3}" ry="40" transform="rotate(${i*11-66} 286 84)" opacity=".75"/>`)+
      many(36,i=>`<circle cx="${(i*71)%454}" cy="${(i*37)%163}" r="${i%4===0?1.6:.6}" fill="currentColor"/>`)+
      '<circle cx="286" cy="84" r="23" fill="currentColor" opacity=".88"/><circle cx="392" cy="51" r="6" fill="#f7bb85"/>'
    :many(40,i=>`<path d="M0 ${117+i} C105 ${156-i*3.8} 132 ${-63+i*4} 231 ${80+i*1.6} S370 ${175-i*5} 474 ${40+i*.35}" opacity="${.28+i*.016}"/>`)+
       '<circle cx="354" cy="47" r="14" fill="#ffbb5d" stroke="none"/><circle cx="104" cy="96" r="6" fill="currentColor"/>';
  return `<svg class="cover-art" viewBox="0 0 460 165" stroke="currentColor" stroke-width="1.15" fill="none" aria-hidden="true">${lines}</svg>`;
}

function dayRows(state,lessons,showDate=false){
  const {data}=state;
  return lessons.map(l=>{
    const materials=linkFor(data,l);
    return `<article class="day-row swatch-${Math.max(0,data.courses.findIndex(c=>c.id===l.courseId))%3}">
      <div class="lesson-clock">${showDate&&l.lessonDate?`<small>${short(l.lessonDate)}</small>`:''}<b>${e(l.startTime||'待定')}</b><small>${e(l.endTime)}</small></div>
      <div class="lesson-topic"><button data-action="go-lesson" data-id="${l.id}">${e(courseName(data,l))}</button>
      <p>${e(l.title)}</p><small>${lessonState(l)} · ${materials.length?data.publications.some(p=>p.lessonId===l.id&&p.status==='published')?'已发布':'已关联，待发布':'未开始备课'}</small>${materials.length?act('preview-material',materials[0].id,'查看课件'):''}${materials[0]?.projectId&&data.projects.some(p=>p.id===materials[0].projectId&&!p.archived)?act('studio',materials[0].projectId,'继续备课'):''}${meta(data,l)?`<small>${icon('pin')}${meta(data,l)}</small>`:''}</div>
      <div class="lesson-entry">${l.completedAt?'<span class="done">'+icon('check')+'已授课</span>':''}${materials.length?act('teach',l.id,'进入课堂','primary'):act('attach',l.id,'关联课件','secondary')}</div></article>`;
  }).join('');
}

function weekStrip(weekStart,selected,lessons,action){
  return '<div class="week-strip">'+many(7,i=>{
    const day=addDays(weekStart,i),count=lessons.filter(l=>l.lessonDate===day).length;
    return `<button class="day-cell" data-action="${action}" data-id="${day}" aria-pressed="${selected===day}" aria-label="${short(day)} ${count}次课">
      <span>${dayNames[weekday(day)-1]}</span><b>${Number(day.slice(-2))}</b><i>${'<u></u>'.repeat(Math.min(3,count))}</i></button>`;
  })+'</div>';
}

function sample(){
  return `<section class="sample panel" aria-label="二进制互动示例">
    <div class="sample-copy"><span class="sample-label">互动示例　/　计算机组成原理</span>
      <h2>怎样用四个开关表示 10？</h2>
      <p>点击开关或拖动滑块。把亮起的位权相加，就能得到十进制的值。</p>
      ${act('page','lab','试用微实验 '+icon('arrow'),'primary start-lab')}
    </div>
    <div class="sample-board">
      <div class="bit-row">${[8,4,2,1].map(n=>`<button type="button" data-bit="${n}" aria-label="位权 ${n}"><b></b><span>${n}</span></button>`).join('')}</div>
      <div class="sample-range"><span>0</span><input id="sample-number" aria-label="十进制数" type="range" min="0" max="15" value="5"><span>15</span></div>
      <div class="sample-answer"><output for="sample-number"></output><button type="button" class="text-button" id="sample-reset">重置</button></div>
    </div>
  </section>`;
}

export function bindSample(root,state={}){
  const slider=root.querySelector('#sample-number');
  if(!slider)return;
  slider.value=state.sampleValue??5;
  const buttons=root.querySelectorAll('[data-bit]'),answer=root.querySelector('.sample-answer output');
  function update(){
    const n=slider.valueAsNumber,parts=[];state.sampleValue=n;
    for(const b of buttons){
      const on=!!(n&Number(b.dataset.bit));
      if(on)parts.push(b.dataset.bit);
      b.setAttribute('aria-pressed',String(on));
      b.querySelector('b').textContent=on?'1':'0';
    }
    answer.textContent=(n===10?'答对了！ ':'')+(parts.length>1?parts.join(' + ')+' = ':'')+n+'　→　'+n.toString(2).padStart(4,'0')+'₂';
    answer.classList.toggle('solved',n===10);
  }
  for(const b of buttons)b.onclick=()=>{slider.value=slider.valueAsNumber^Number(b.dataset.bit);update();};
  slider.oninput=update;
  root.querySelector('#sample-reset').onclick=()=>{slider.value=5;update();};
  update();
}

function home(state,term,lessons) {
  const {user,data,style}=state, now=today(), selected=state.date||now;
  const week=term?weekOf(term,now):0, inTerm=term&&week>0&&now<=term.endDate;
  const weekStart=inTerm?addDays(term.startDate,(week-1)*7):addDays(now,1-weekday(now));
  const {sorted,history,upcoming:future}=timeline(lessons);
  const current=sorted.filter(l=>l.lessonDate===selected);
  const tasks=sorted.filter(l=>!l.completedAt&&!linkFor(data,l).length&&!history.includes(l));
  const upcoming=future[0];
  const projects=(data.projects||[]).filter(p=>!p.archived);
  const name=user.name.endsWith('老师')?user.name:letter(user.name)+'老师';
  const done=lessons.filter(l=>l.completedAt).length;
  const first=!term;
  const start=first?`<section class="agenda panel first-steps" aria-label="开始使用">
    <div class="section-heading"><h2>今天想做什么？</h2></div>
    <details id="first-guide" class="guide"><summary>快速上手</summary>
      <p>先创建课件或试用实验，保存后关联到教学课次。核对教学班并确认发布，学生就可以领取。</p>
      <button type="button" class="text-button" id="skip-guide">跳过引导</button></details>
    <p class="muted">${data.modelConfigured?'已配置模型，可开始 AI 备课。':'尚未配置模型。空白课件和内置实验均可在本机使用。'+act('page','models','配置模型')}</p>
    <div class="start-options">
      ${act('blank','',icon('courses')+'<span><b>新建空白课件</b><small>本地制作，随时试讲</small></span>'+icon('right'),'start-option')}
      ${act('studio','',icon('studio')+'<span><b>用 AI 备课</b><small>输入教学主题，拟大纲或生成课件</small></span>'+icon('right'),'start-option')}
      ${act('import','',icon('library')+'<span><b>导入已有课件</b><small>打开工坊导出的 JSON 或完整 ZIP</small></span>'+icon('right'),'start-option')}
      ${act('new-semester','',icon('calendar')+'<span><b>创建学期</b><small aria-hidden="true">设置起止日期，安排课程和教学班</small></span>'+icon('right'),'start-option')}
    </div>
  </section>`:'';
  return `<section class="welcome-banner"><div>
    <div class="day-title">${short(now)}　星期${dayNames[weekday(now)-1]}${inTerm?'　/　第 '+week+' 教学周':''}</div>
    <h1>你好，${e(name)}</h1>
    <p>${first?'可以直接试讲，也可以先安排课程和教学班。':!lessons.length?'添加课程和上课时间，安排本学期的第一堂课。':
      '今天有 <strong>'+lessons.filter(l=>l.lessonDate===now).length+'</strong> 次课，本学期已授课 <strong>'+done+'</strong> / '+lessons.length+' 次。'}</p>
    ${act('refresh','','刷新首页')}${first?'':'<button type="button" class="text-button" id="warmup" aria-controls="warmup-panel" aria-expanded="false">课堂热身 · 二进制实验</button>'}</div>${illustration(style)}</section>
    ${first?(projects.length?'':sample())+start:`<div id="warmup-panel" hidden>${sample()}</div><div class="home-grid"><div class="agenda panel">
      <div class="section-heading"><h2>${selected===now?'今日课表':short(selected)+' 的课表'}</h2>${act('page','calendar','教学日历 '+icon('arrow'))}</div>
      ${weekStrip(weekStart,selected,lessons,'day')}
      ${current.length?dayRows(state,current):`<div class="free-day"><h3>${term?'这一天没有排课':'还没有学期'}</h3>
        ${term?act('page','courses','安排课程','secondary'):act('new-semester','','创建学期','primary')}</div>`+
        (upcoming?'<p class="muted">下一次课</p>'+dayRows(state,[upcoming],true):'')}
    </div>
    <div class="todo panel"><div class="section-heading"><h2>备课待办</h2><span>${tasks.length} 项</span></div>
      ${tasks.slice(0,4).map(l=>`<button class="todo-row" data-action="attach" data-id="${l.id}"><i></i><span>${e(l.title)}<small>${e(courseName(data,l))} · ${l.lessonDate?short(l.lessonDate):'第 '+l.weekNo+' 周'}</small></span>${icon('right')}</button>`).join('')||'<p class="muted">暂无待关联课件的课次。</p>'}
      ${tasks.length>4?act('page','classroom','查看全部待上课课次'):''}
      ${upcoming?'<p class="muted">下一课 · '+short(upcoming.lessonDate)+' '+e(upcoming.startTime)+' · '+e(upcoming.title)+'</p>':''}
      ${history.length?act('page','classroom','历史未标记 · '+history.length+' 次'):''}
      ${act('studio','','＋  AI 备课','prep-button secondary')}</div></div>`}
    <div class="recent panel" ${first&&!projects.length?'hidden':''}><div class="section-heading"><h2>最近备课</h2>${act('page','library','全部课件 '+icon('arrow'))}</div>
      ${projects.length?`<div class="recent-row">${projects.slice(0,3).map((p,i)=>projectRow(state,p,true)).join('')}</div>`:
       '<p class="muted">生成的工坊课件会出现在这里。</p>'}</div>${first&&projects.length?sample():''}`;
}

function monthView(state,term,lessons) {
  const now=today();
  const month=state.month||(now<term.startDate?term.startDate:now>term.endDate?term.endDate:now).slice(0,7);
  const start=month+'-01';
  const prev=addDays(start,-1).slice(0,7),next=addDays(start,32).slice(0,7);
  const cells=weekday(start)-1+Number(addDays(next+'-01',-1).slice(-2));
  const days=many(cells,i=>{
    const day=addDays(start,i-weekday(start)+1);
    if(day<start)return '<span></span>';
    const count=lessons.filter(l=>l.lessonDate===day).length;
    return `<button data-action="filter-date" data-id="${day}" aria-pressed="${state.filterDate===day}" ${day<term.startDate||day>term.endDate?'disabled':''} class="month-cell ${now===day?'today':''}">
      ${Number(day.slice(-2))}<small>${count?count+' 课':''}</small></button>`;
  });
  const matches=lessons.filter(l=>l.lessonDate?.startsWith(month)&&(!state.filterDate||l.lessonDate===state.filterDate));
  return `<div class="page-heading"><h1>教学日历</h1>${act('week',state.filterDate?weekOf(term,state.filterDate):state.week||0,'周视图','secondary')}</div>
    <div class="panel"><div class="section-heading"><h2>${month.slice(0,4)} 年 ${Number(month.slice(5))} 月</h2>
      <div class="row-actions">${prev>=term.startDate.slice(0,7)?act('month',prev,'上月'):''}${act('month','','本月')}${next<=term.endDate.slice(0,7)?act('month',next,'下月'):''}</div></div>
      <div class="month-grid">${dayNames.map(d=>'<span>'+d+'</span>').join('')}${days}</div>
      ${state.filterDate?act('filter-date','','查看整月'):''}
      ${dayRows(state,matches,true)||'<p class="muted">暂无已确定日期的课次。</p>'}</div>`;
}

function calendar(state,term,lessons) {
  if(!term)return act('new-semester','','创建学期','primary');
  if(state.calendarMode==='month')return monthView(state,term,lessons);
  const now=today(),week=Math.min(weeksIn(term),Math.max(1,state.week||weekOf(term,now)));
  const start=addDays(term.startDate,(week-1)*7);
  const items=lessons.filter(l=>l.weekNo===week);
  return `<div class="page-heading"><h1>教学日历</h1><div class="row-actions">${act('week',Math.max(1,week-1),icon('left')+' 上一周')}${act('week',0,'本周','secondary')}${act('week',Math.min(weeksIn(term),week+1),'下一周 '+icon('right'))}</div></div>
    <div class="panel"><div class="section-heading"><h2>第 ${week} 教学周</h2><div class="row-actions">${act('month',(state.filterDate||addDays(start,Math.min(3,Math.floor((Date.parse(term.endDate)-Date.parse(start))/86400000)))).slice(0,7),'月视图','secondary')}${act('page','courses','安排课程')}</div></div>
    ${weekStrip(start,state.filterDate||now,items,'filter-date')}
    ${state.filterDate?act('filter-date','','查看整周'):''}
    ${dayRows(state,items.filter(l=>!state.filterDate||l.lessonDate===state.filterDate),true)||'<p class="muted">暂无课次。</p>'}</div>`;
}

export function portal(state) {
  const {data,semesterId,page,style}=state;
  const term=data.semesters.find(t=>t.id===semesterId);
  const courses=data.courses.filter(c=>c.semesterId===semesterId);
  const lessons=data.lessons.filter(l=>courses.some(c=>c.id===l.courseId));
  const sections=[
    ['home','教学首页',['home']],
    ['lab','创作工坊',['lab','studio']],
    ['library','资源中心',['library','experiments','templates','knowledge']],
    ['courses','教学管理',['courses','calendar','students','classroom']],
    ['settings','个人设置',['settings','models']]
  ];
  const active=sections.find(([, ,ids])=>ids.includes(page))||sections[0];
  const tabs=active[2].length<2?'':`<nav class="area-tabs" aria-label="${active[1]}功能">${active[2].map(id=>`<button data-action="page" data-id="${id}" aria-current="${id===page?'page':'false'}">${id==='lab'?'课件画布':id==='settings'?'账户信息':pages[id]}</button>`).join('')}</nav>`;
  let content;
  if(page==='home')content=home(state,term,lessons);
  else if(page==='calendar')content=calendar(state,term,lessons);
  else if(page==='settings'){
    content=`<section class="panel"><div class="section-heading"><h2>账户信息</h2>${act('profile','','编辑个人资料','secondary')}</div><p>${e(state.user.name)}　·　教师</p><p class="muted">修改姓名和登录密码。更改密码后，请重新登录。</p></section>
    <section class="panel"><div class="section-heading"><h2>AI 连接与用量</h2>${act('page','models','配置模型','secondary')}</div><p class="muted">设置模型、测试连接和调整单轮运行上限。</p></section>`;
  }else if(['lab','experiments','templates'].includes(page)){
    const url=new URL('lab/?inside=1',state.workbenchURL);
    url.searchParams.set('owner',state.user.id);
    if(page!=='lab')url.searchParams.set('section',page);
    if(state.blank&&page==='lab')url.searchParams.set('blank','1');
    if(state.projectId)url.searchParams.set('course',state.projectId);
    content=`<iframe class="editor" title="微实验与动态课件" src="${e(url.href)}" allow="fullscreen"></iframe>`;
  }else if(['studio','knowledge','models'].includes(page)){
    const url=new URL(editorUrl(state.workbenchURL,state.projectId,'',state.present));
    url.searchParams.set('inside','1');if(page!=='studio')url.searchParams.set('panel',page);
    content=`<iframe class="editor" title="AI 备课与课堂" src="${e(url.href)}" allow="fullscreen"></iframe>`;
  }else if(page==='students'){
    const classes=data.classes.filter(k=>courses.some(c=>c.id===k.courseId));
    content=`<div class="page-heading"><h1>学生管理</h1>${act('page','courses','前往课程管理','secondary')}</div>
      <div class="panel">${classes.map(k=>`<article class="material-row"><div><h2>${e(k.name)}${k.active?'':'（已归档）'}</h2><p>${e(courseName(data,k))} · ${k.memberCount} 位学生</p></div>${act('members',k.id,'管理学生','secondary')}</article>`).join('')||'请先在课程中创建教学班。'}</div>`;
  }else if(page==='library'||page==='classroom'){
    const classroom=page==='classroom';
    content=`<div class="page-heading"><h1>${pages[page]}</h1>${classroom?act('page','calendar','教学日历','secondary'):act('import','','导入课件','primary')}</div>
      ${classroom?`<section class="panel"><h2>待上课</h2>${dayRows(state,timeline(lessons).sorted.filter(l=>!l.completedAt&&lessonState(l)!=='历史未标记'),true)||'<p>暂无待上课的课次。</p>'}<h2>历史未标记</h2>${dayRows(state,timeline(lessons).history,true)||'<p>暂无历史未标记的课次。</p>'}</section>`:''}
      <div class="asset-tools"><input id="asset-search" type="search" aria-label="搜索全部课件" placeholder="按名称、学科、课程或教学班搜索">${resourceFilters}<span id="asset-result" role="status"></span><button id="clear-search" class="text-button" hidden>清空搜索</button></div>
      <section class="panel" id="project-list"><h2>工坊课件</h2><p class="muted">继续编辑或直接放映。未生成的草稿请到 AI 备课查找。</p>
      ${data.projects.some(p=>!p.ownerId)?'<p class="muted">旧项目待确认归属，同目录教师当前可访问其课件和讲稿。请通过更多操作确认自己的项目。</p>':''}
      ${data.projects.map(p=>projectRow(state,p)).join('')||'<p class="muted">暂无已导出的工坊课件。</p>'}</section>
      <section class="panel" id="material-list"><h2>我的课件库</h2><p class="muted">已导入或关联到课次的独立副本。要让学生领取，请在“我的课程”中选择课次并发布。</p>${materialRows(data.materials,state)}</section>`;
  }else content=teacherView(state);
  return `<aside class="rail"><a class="portal-brand" href="/"><img src="/logo.svg" alt="">知识点工坊</a>
    <button type="button" id="menu-toggle" aria-controls="teacher-menu" aria-expanded="false">教学菜单</button>
    <nav id="teacher-menu" aria-label="教学导航">${sections.map(([id,title])=>`<button data-action="page" data-id="${id}" aria-current="${id===active[0]?'page':'false'}">${icon(id)}${title}</button>`).join('')}</nav>
    <div class="rail-foot">${act('profile','',e(state.user.name),'profile-link')}<small>教师 · v${e(state.version)}</small></div></aside>
    <div class="workspace"><header class="portal-head">
     <div class="term-select">${icon('courses')}<select aria-label="选择学期" id="term-select">${data.semesters.map(t=>`<option value="${t.id}" ${t.id===semesterId?'selected':''}>${e(t.name)}</option>`).join('')||'<option>我的学期</option>'}</select>
     ${act('new-semester','','＋<span class="visually-hidden">创建学期</span>')}</div>
     <div class="account-actions"><select id="portal-style" aria-label="界面风格" title="切换界面风格">${Object.entries({blue:'A　晴空蓝',forest:'B　松林绿',night:'C　星轨靛'}).map(([id,label])=>`<option value="${id}" ${id===style?'selected':''}>${label}</option>`).join('')}</select>
      <button type="button" data-action="profile" class="avatar" aria-label="个人资料" title="个人资料">${e(letter(state.user.name))}</button>${act('logout','','退出')}</div></header>
     ${tabs}<section class="portal-body ${['studio','lab','experiments','templates','knowledge','models'].includes(page)?'studio-page':''}">${content}</section></div>`;
}
