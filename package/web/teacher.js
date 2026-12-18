/** Teacher-facing workflows. Opening an action drafts text; only the composer sends it. */
export function createTeacherTools({ $, api, escape, current, selectedVersion, previewRoot, loading, updateCourse, selectCourse, toast, showError, viewMode, saveDraft, renderConversation,subjectForNew=()=>null }) {
  let briefTarget = null, manageTarget = null, forkTarget = null, outlineTarget = null;
  let promptContext = null, importing = false;
  const briefFields = ['audience', 'prerequisites', 'durationMinutes', 'objectives', 'demoPreference', 'equipment','visualTheme'];
  if(!$('brief-visualTheme')){const label=document.createElement('label');label.innerHTML='课件视觉风格<select id="brief-visualTheme"><option value="">沿用当前风格</option><option value="academic">学术简洁</option><option value="bright">明亮投屏</option><option value="dark">深色实验</option></select>';$('brief-form').insertBefore(label,$('brief-error'));}
  const tasks = {
    outline: '请根据本课教学要求，先分析学生的学习难点，拟定课程大纲。列出每个环节的目标、用时、演示与学生操作，等我确认后再制作。',
    generate: '请根据本课教学要求直接制作完整课程。先说明采用的教学安排，再分阶段保存课程源文件、教师讲稿与独立交互 Demo。每个演示围绕本课观察目标设计界面，提供可调参数、过程控制、复位与解释；编写验收计划和阶段待办。已有未改动的验证结果可复用，导出和整套浏览器验收由工作台执行。',
    exercise: '请为本课补充循序渐进的随堂练习，包括基础判断、操作实验和一个反例。给出答案、讲解与常见误区，并同步更新对应课件和讲稿。',
    demo: '请先分析现有演示还缺少哪些教学观察与操作，再丰富 Demo。根据主题选择合适的 3D、Canvas、SVG、时序或对照实验，增加参数探索、逐步回放和边界反例；不要统一套用布局。同步课件、讲稿与验收计划。'
  };
  function draft(text, contextVersionId = null) {
    if (current()?.archived) return toast('请先恢复课程，再继续备课。');
    if (current()?.run?.status === 'running') return toast('请等待当前任务结束后再添加备课要求。');
    const existing = $('prompt').value.trim();
    $('prompt').value = existing ? existing + '\n\n' + text : text;
    promptContext = contextVersionId ? { courseId: current()?.id, versionId: contextVersionId } : promptContext;
    saveContext(); saveDraft(); viewMode(false); $('prompt').focus();
    toast('已填入备课草稿，可调整后发送。');
  }
  function saveContext() { try { localStorage.setItem('workshop-context-' + current()?.id, JSON.stringify(promptContext)); } catch {} }
  function navigate(entry) {
    const base = previewRoot();
    if (!base) return;
    const url = new URL(entry, base);
    $('preview').src = url.href; $('open-preview').href = url.href;
    const plain = entry.split('#')[0];
    if ([...$('preview-kind').options].some(option => option.value === plain)) $('preview-kind').value = plain;
    $('outline-dialog').close(); viewMode(true);
  }
  $('edit-brief').onclick = () => {
    const course = current(); if (!course) return;
    briefTarget = course.id;
    for (const field of briefFields) $('brief-' + field).value = course.brief?.[field] ?? '';
    $('brief-error').textContent = '';
    $('brief-dialog').showModal();
  };
  $('brief-close').onclick = () => $('brief-dialog').close();
  $('brief-form').onsubmit = async event => {
    event.preventDefault();
    const targetId = briefTarget, button = event.submitter;
    const brief = Object.fromEntries(briefFields.filter(field => field !== 'durationMinutes').map(field => [field, $('brief-' + field).value.trim()]));
    if(!brief.visualTheme)delete brief.visualTheme;
    const duration = $('brief-durationMinutes').value;
    if (duration) brief.durationMinutes = Number(duration);
    button.disabled = true;
    try { const { course } = await api(`courses/${targetId}/brief`, brief, 'PUT'); updateCourse(course); render(); $('brief-dialog').close(); toast('教学要求已保存，下次对话会自动使用。'); }
    catch (error) { showError(error); }
    finally { button.disabled = false; }
  };
  $('quick-tasks').onclick = event => {
    const button = event.target.closest('[data-task]');
    if (button) draft(tasks[button.dataset.task]);
  };
  $('manage-course').onclick = () => {
    const course = current(); if (!course) return;
    manageTarget = { id: course.id, favorite: course.favorite, archived: course.archived };
    $('manage-title').textContent = course.title;
    $('favorite-course').textContent = course.favorite ? '取消收藏' : '收藏课程';
    $('archive-course').textContent = course.archived ? '恢复课程' : '归档课程';
    $('manage-error').textContent = ''; $('manage-dialog').showModal();
  };
  $('manage-close').onclick = () => $('manage-dialog').close();
  async function updateFlags(id, changes) {
    const { course } = await api('courses/' + id, changes, 'PATCH');
    updateCourse(course); renderConversation(); return course;
  }
  $('favorite-course').onclick = async event => {
    const target = manageTarget; event.target.disabled = true;
    try { await updateFlags(target.id, { favorite: !target.favorite }); $('manage-dialog').close(); toast(target.favorite ? '已取消收藏。' : '已收藏课程。'); }
    catch (error) { showError(error); }
    finally { event.target.disabled = false; }
  };
  $('archive-course').onclick = async event => {
    const target = manageTarget; event.target.disabled = true;
    try { await updateFlags(target.id, { archived: !target.archived }); $('manage-dialog').close(); toast(target.archived ? '课程已恢复。' : '课程已归档，可在已归档课程中恢复。'); }
    catch (error) { showError(error); }
    finally { event.target.disabled = false; }
  };
  $('restore-course').onclick = async event => {
    const id = current()?.id; event.target.disabled = true;
    try { await updateFlags(id, { archived: false }); $('course-filter').value = 'active'; updateCourse(current()); toast('课程已恢复。'); }
    catch (error) { showError(error); }
    finally { event.target.disabled = false; }
  };
  $('fork-version').onclick = () => {
    const course = current(), versionId = selectedVersion();
    if (!course || !versionId) return;
    const version = course.versions.find(item => item.id === versionId);
    forkTarget = { courseId: course.id, versionId };
    $('fork-source').textContent = `${course.title} · ${version.label}`;
    $('fork-title').value = course.title.slice(0, 110) + '（副本）';
    $('fork-error').textContent = ''; $('fork-dialog').showModal();
  };
  $('fork-close').onclick = () => $('fork-dialog').close();
  $('fork-form').onsubmit = async event => {
    event.preventDefault(); const target = forkTarget, button = event.submitter; button.disabled = true;
    try {
      const { course } = await api(`courses/${target.courseId}/versions/${target.versionId}/fork`, { title: $('fork-title').value.trim() });
      $('course-filter').value = 'active'; updateCourse(course); await selectCourse(course.id); $('fork-dialog').close(); toast('独立副本已创建，可以调整要求后继续修改。');
    } catch (error) { showError(error); }
    finally { button.disabled = false; }
  };
  $('import-course').onclick = () => $('import-course-file').click();
  $('import-course-file').onchange = async event => {
    const input = event.target, file = input.files[0]; if (!file || importing) return;
    importing = true; $('import-course').disabled = true;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('课程 JSON 最大 10 MB。请使用导出包中的内嵌课程源文件。');
      let portable;
      try { portable = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); } catch { throw new Error('课程文件应为合法的 UTF-8 JSON。'); }
      toast('正在恢复课程源码并导出材料…');
      const { course } = await api('courses/import', { course: portable,subjectId:subjectForNew() });
      $('course-filter').value = 'active'; updateCourse(course); await selectCourse(course.id); toast('课程已导入，可继续编辑和备课。');
    } catch (error) { showError(error); }
    finally { importing = false; input.value = ''; $('import-course').disabled = false; }
  };
  $('open-outline').onclick = async () => {
    const course = current(), versionId = selectedVersion(); if (!course || !versionId) return;
    const target = { courseId: course.id, versionId, latest: versionId === course.versions.at(-1)?.id };
    outlineTarget = target;
    $('outline-meta').textContent = course.versions.find(item => item.id === versionId).label;
    $('outline-content').textContent = '正在读取课程大纲…';
    $('outline-guidance').textContent = target.latest ? '按页查看课件、演示与讲稿，也可以为指定页起草修改要求。' : '这是历史版本。要修改它，请先从本版另建课程。';
    $('outline-dialog').showModal();
    try {
      const { outline } = await api(`courses/${target.courseId}/versions/${target.versionId}/outline`);
      if (outlineTarget !== target || !$('outline-dialog').open) return;
      $('outline-meta').textContent += ` · ${outline.durationMinutes} 分钟 · ${outline.slides.length + 1} 页`;
      const pageActions = (slide, cover = false) => `<div class="outline-actions"><button data-entry="${escape(slide.href)}" aria-label="查看第 ${slide.page} 页">查看课件</button>${!cover ? `<button data-entry="${escape(slide.notesHref)}">讲稿</button>${slide.demo ? `<button data-entry="${escape(slide.demo.entry)}">操作演示</button>` : ''}<button data-edit="${slide.page}" ${!target.latest || current()?.archived ? 'disabled' : ''} aria-label="修改第 ${slide.page} 页">修改此页</button>` : ''}</div>`;
      $('outline-content').innerHTML = `<section class="outline-goals"><h3>${escape(outline.title)}</h3><ul>${outline.objectives.map(goal => `<li>${escape(goal)}</li>`).join('')}</ul></section><article class="outline-row"><span class="outline-page">1</span><div><h3>学习目标封面</h3>${pageActions(outline.cover, true)}</div></article>` + outline.slides.map(slide => `<article class="outline-row"><span class="outline-page">${slide.page}</span><div><h3>${escape(slide.title)}<small>${slide.minutes} 分钟</small></h3><ul>${slide.bullets.map(line => `<li>${escape(line)}</li>`).join('')}</ul>${slide.demo ? `<p class="outline-demo">课堂演示：${escape(slide.demo.title)}</p>` : ''}<details><summary>讲解要点</summary><p>${escape(slide.notes)}</p>${slide.demo ? `<p>预期观察：${escape(slide.demo.expectedResult)}</p>` : ''}</details>${pageActions(slide)}</div></article>`).join('');
      target.outline = outline;
    } catch (error) { if (outlineTarget === target) { $('outline-content').textContent = ''; showError(error); } }
  };
  $('outline-close').onclick = () => $('outline-dialog').close();
  $('outline-content').onclick = event => {
    const button = event.target.closest('button'); if (!button || !outlineTarget) return;
    if (current()?.id !== outlineTarget.courseId || selectedVersion() !== outlineTarget.versionId) return toast('课程或版本已切换，请重新打开大纲。');
    if (button.dataset.entry) navigate(button.dataset.entry);
    if (button.dataset.edit) {
      if (outlineTarget.versionId !== current().versions.at(-1)?.id) return toast('本版已成为历史版本，请先另建课程。');
      const slide = outlineTarget.outline.slides.find(item => item.page === Number(button.dataset.edit));
      $('outline-dialog').close();
      draft(`请修改当前课程第 ${slide.page} 页“${slide.title}”（页面 ID：${slide.id}）${slide.demo ? `及关联演示“${slide.demo.title}”（Demo ID：${slide.demo.id}）` : ''}。保留其他已确认内容，同步讲稿和验收计划。具体修改要求：`, outlineTarget.versionId);
    }
  };
  function render() {
    const course = current(), locked = loading() || course?.run?.status === 'running' || course?.archived;
    $('teaching-brief').hidden = !course; $('manage-course').hidden = !course;
    $('archived-banner').hidden = !course?.archived;
    $('prompt').disabled = Boolean(loading() || course?.archived);
    $('edit-brief').disabled = Boolean(locked);
    $('manage-course').disabled = loading() || course?.run?.status === 'running';
    $('rename-course').disabled = Boolean(locked);
    for (const button of $('quick-tasks').querySelectorAll('button')) button.disabled = Boolean(locked);
    if (course) {
      const brief = course.brief || {};
      $('brief-summary').textContent = [brief.audience, brief.durationMinutes ? brief.durationMinutes + ' 分钟' : null, brief.objectives ? '已保存教学目标' : null].filter(Boolean).join(' · ');
      $('brief-summary').hidden = !$('brief-summary').textContent;
      if (course.archived) { $('send').disabled = true; $('attach').disabled = true; }
    }
    const hasVersion = Boolean(course && selectedVersion());
    $('material-actions').hidden = !hasVersion;
    $('open-outline').disabled = !previewRoot();
    $('fork-version').disabled = !previewRoot();
    $('old-version-note').hidden = !hasVersion || selectedVersion() === course.versions.at(-1)?.id;
  }
  return { render, navigate, selected() { promptContext = null; try { promptContext = JSON.parse(localStorage.getItem('workshop-context-' + current()?.id)); } catch {} if (!$('prompt').value.trim()) { promptContext = null; saveContext(); } render(); },
    context() { return promptContext && promptContext.courseId === current()?.id ? promptContext.versionId : null; },
    clearContext() { promptContext = null; saveContext(); } };
}
