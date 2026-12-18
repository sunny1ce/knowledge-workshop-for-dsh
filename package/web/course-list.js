export function runWarning(run, now=Date.now()) {
  if(run.status!=='running')return '';
  const start=Date.parse(run.startedAt);
  const elapsed=(now-start)/1000;
  const last=Date.parse(run.events?.at(-1)?.at)||start;
  const quiet=Math.floor((now-Math.max(last,Date.parse(run.firstReplyAt)||start,Date.parse(run.lastActivityAt)||start))/60000);
  const notes=[];
  if(quiet>=5)notes.push('已有 '+quiet+' 分钟未记录新的回复或工具活动。模型可能仍在处理，请检查进度。');
  const limit=run.limits?.maxDurationSeconds;
  if(limit&&elapsed>=limit*.75)notes.push('距本轮时间上限约 '+Math.max(0,Math.ceil(limit-elapsed))+' 秒。');
  if(!limit&&elapsed>=600)notes.push('本轮已运行 '+Math.floor(elapsed/60)+' 分钟，未设上限，继续运行可能增加费用。');
  if(run.budgetWarning)notes.push(run.budgetWarning);
  if(notes.length&&!run.task?.readOnly)notes.push('停止后会保留源文件，并尝试恢复可预览草稿。');
  return notes.join(' ');
}

export function createCourseList({ $, api, escape, localTime, state, selectCourse, showError, openCourseDialog }) {
  const coursePicker=document.createElement('section');coursePicker.id='course-picker';coursePicker.className='course-picker';coursePicker.setAttribute('aria-label','选择课程');
  coursePicker.innerHTML='<h2>选择课程</h2><details id="storage-notices" hidden><summary></summary><ul></ul></details><div id="course-choices" class="course-choices"></div><p id="course-picker-empty" hidden>暂无匹配课程</p><div class="course-picker-actions"><button id="picker-new-course" type="button" class="primary">创建新课程</button></div>';
  document.querySelector('.conversation').prepend(coursePicker);
  coursePicker.querySelector('.course-picker-actions').append($('sample-tcp'));
  document.body.dataset.courseState='choosing';
  let coursePickerKey='';
  coursePicker.onclick=event=>{const button=event.target.closest('[data-open-course]');if(button)selectCourse(button.dataset.openCourse).catch(showError);};
  $('picker-new-course').onclick=()=>openCourseDialog(false);

  let noticesKey = '';
  function renderNotices(notices = []) {
    const key = JSON.stringify(notices);
    if (noticesKey === key) return;
    noticesKey = key;
    const panel = $('storage-notices');
    panel.hidden = !notices.length;
    panel.querySelector('summary').textContent = '课程文件提示（' + notices.length + '）';
    panel.querySelector('ul').replaceChildren(...notices.map(({ id, status }) => {
      const item = document.createElement('li');
      const message = {
        recovered: '已从上一版恢复，请核对最近的改动。',
        unreadable: '文件无法读写，已跳过。请检查文件占用和访问权限后重启。',
        unavailable: '状态和备份均不可用，已跳过。请停止服务后从备份还原课程目录。'
      }[status];
      item.textContent = message + ' 课程目录 ' + id;
      return item;
    }));
  }

  const versionCount = course => course.versionCount ?? course.versions.length;
  async function loadCourseList(currentId) {
    const result = await api('courses?view=summary' + (currentId ? '&current=' + encodeURIComponent(currentId) : ''));
    renderNotices(result.storageNotices);
    return result;
  }
  function renderList() {
    const { current, courses, subjectTools } = state();
    const search = $('search').value.trim().toLowerCase();
    const filter = $('course-filter').value;
    const items = courses.filter(course => subjectTools.matches(course)&&(filter === 'archived' ? course.archived : !course.archived && (filter !== 'favorite' || course.favorite)) && course.title.toLowerCase().includes(search)).sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt.localeCompare(a.updatedAt));
    $('course-list').innerHTML = items.length ? items.map(course => `<button class="course-item${course.id === current?.id ? ' active' : ''}" data-course="${course.id}" aria-pressed="${course.id === current?.id}"><strong>${course.favorite ? '<span aria-label="已收藏">★ </span>' : ''}${escape(course.title)}</strong><small>${course.run?.status === 'running' ? '正在生成…' : versionCount(course) + ' 个版本'}　${escape(localTime(course.updatedAt))}<span class="course-subject">${escape(subjectTools.label(course))}</span></small></button>`).join('') : `<p class="no-courses">${search ? '没有找到相关课程' : filter === 'archived' ? '暂无归档课程' : filter === 'favorite' ? '在课程管理中收藏常用课程' : '点击 ＋ 新建一门课程'}</p>`;
    coursePicker.hidden=Boolean(current);
    if(!current){
      const key=JSON.stringify(items.map(course=>[course.id,course.title,versionCount(course),course.updatedAt,course.subjectId]));
      if(key!==coursePickerKey){coursePickerKey=key;$('course-choices').innerHTML=items.map(course=>`<button type="button" class="course-choice" data-open-course="${course.id}"><strong>${escape(course.title)}</strong><small>${versionCount(course)} 个版本<span>${escape(localTime(course.updatedAt))}</span></small><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`).join('');}
      $('course-picker-empty').hidden=Boolean(items.length);
    }
  }
  return { coursePicker, renderList, loadCourseList };
}
