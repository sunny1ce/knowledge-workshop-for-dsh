export function createAgentTools({ $, api, escape, current, selectedVersion, updateCourse, selectCourse, renderConversation, toast, showError, saveDraft }) {
  let documents = [], domains = [], editing = null, revisionDocument = null, sequence = 0, draftRevision = 0, extractionRequest = 0, searchRequest = 0;
  const dialog = document.createElement('dialog');
  dialog.id = 'agent-center'; dialog.className = 'agent-center';
  dialog.innerHTML = `<div class="dialog-heading"><div><h2>学科资料与质量</h2><p>引用有来源，交付有证据。</p></div><button type="button" class="icon-button" id="agent-center-close" aria-label="关闭学科中心">×</button></div>
  <nav class="agent-center-tabs" aria-label="学科中心"><button data-panel="knowledge">全文资料库</button><button data-panel="insights">运行统计</button><button data-panel="review">教师评价</button><button data-panel="recommend">教学建议</button></nav>
  <p id="center-error" role="alert" class="error-text"></p>
  <section id="center-knowledge"><div class="knowledge-search"><label for="knowledge-query">搜索全文</label><input id="knowledge-query" placeholder="例如 AES 轮变换"><button id="knowledge-search">搜索</button><button id="knowledge-new">新增资料</button></div><p class="field-note">资料全文保存在本机。来源与许可由录入者核对，外部网址不会自动下载；检索片段会随模型请求发送。</p><div id="knowledge-hits"></div><div id="knowledge-list"></div>
  <form id="knowledge-form" hidden><h3 id="knowledge-form-title">新增资料</h3><div class="brief-grid"><label>资料标题<input id="knowledge-title" maxlength="180" required></label><label>学科方向<select id="knowledge-domain" aria-label="学科方向"></select></label><label>资料类别<select id="knowledge-kind" aria-label="资料类别"><option value="reference">权威参考</option><option value="course">课程资料</option><option value="experiment">实验资源</option></select></label><label>文档版本<input id="knowledge-version" maxlength="120"></label></div><label>来源 URL<input id="knowledge-source" type="url" placeholder="https://…"></label><div class="brief-grid"><label>发布或适用日期<input id="knowledge-date" type="date"></label><label>许可与使用范围<input id="knowledge-license" maxlength="400" placeholder="例如：教师自编，仅本校教学"></label></div><label>导入正文（PDF / Word / TXT / MD / HTML / JSON）<input type="file" id="knowledge-file" accept=".pdf,.docx,.txt,.md,.html,.htm,.json"></label><label>资料正文<textarea id="knowledge-text" rows="9" maxlength="400000" required></textarea></label><p id="knowledge-extraction" class="field-note"></p><div class="center-actions"><button class="primary" type="submit">保存资料版本</button><button type="button" id="knowledge-cancel">取消编辑</button></div></form>
  <div id="knowledge-history" hidden><label>历史修订<select id="knowledge-revision" aria-label="历史修订"></select></label><pre id="knowledge-history-text"></pre></div></section>
  <section id="center-insights" hidden><p class="field-note">仅统计升级后保存的轮次；完成率不代表教学正确性。Token和费用缺失时显示未计量，不当作零。</p><div class="brief-grid" id="usage-filters"><label>备课项目<select id="usage-course"></select></label><label>模型<select id="usage-model"></select></label><label>任务类型<select id="usage-task"></select></label><label>起始日期<input type="date" id="usage-from"></label><label>截止日期<input type="date" id="usage-until"></label></div><div id="insights-content"></div><a id="usage-download" href="/api/insights?download=1" download>导出运行记录 JSON</a></section>
  <section id="center-review" hidden><p id="review-target" class="field-note"></p><div id="review-evidence"></div><form id="review-form"><div class="brief-grid"><label>专业准确性<select id="review-accuracy" aria-label="专业准确性">${ratingOptions()}</select></label><label>教学适配<select id="review-pedagogy" aria-label="教学适配">${ratingOptions()}</select></label><label>操作易用性<select id="review-usability" aria-label="操作易用性">${ratingOptions()}</select></label></div><label>教师意见<textarea id="review-comment" rows="4" maxlength="3000" placeholder="指出概念、证据、交互或教学安排需要改进的地方"></textarea></label><label class="checkbox"><input id="review-approved" type="checkbox">我已核对本版教学内容，认可用于试讲</label><p class="field-note">教师认可与自动验收分别记录，不改变浏览器验收结果。</p><button class="primary" type="submit">保存本版评价</button></form></section>
  <section id="center-recommend" hidden><p id="recommend-basis" class="field-note"></p><div id="recommend-content"></div></section>`;
  document.body.append(dialog);
  const button = document.createElement('button'); button.id = 'agent-center-open'; button.className = 'quiet'; button.textContent = '学科中心';
  $('system-tools').insertBefore(button, $('settings-open'));
  const routeFields = document.createElement('details'); routeFields.className = 'agent-models';
  routeFields.innerHTML = `<summary>任务模型与用量估算</summary><p class="field-note">留空沿用默认模型。所有模型使用上面的 Messages 地址和同一密钥；模型切换采用独立会话并携带最近对话摘要。</p><div class="brief-grid">${[['answer','问答模型'],['plan','设计模型'],['light','轻量课件模型'],['generate','标准课件模型'],['complex','复杂课件模型'],['revise','修改模型'],['diagnose','诊断模型']].map(([id,label])=>`<label>${label}<input id="model-${id}" maxlength="120" placeholder="沿用默认模型"></label>`).join('')}</div><label>支持图像的模型（每行一个）<textarea id="vision-models" rows="2" placeholder="按服务商实际能力填写"></textarea></label><p class="field-note">图片通过 DSH read_image 读取。不要为不支持图片的模型启用；无视觉能力时使用教师说明。</p><label>价格估算配置 JSON<textarea id="pricing-json" rows="5" spellcheck="false" placeholder='{"deepseek-flash":{"input":0,"output":0,"cachedInput":0,"currency":"CNY","inputAccounting":"total"}}'></textarea></label><p class="field-note">单价单位：每百万Token。inputAccounting按服务商口径填total（输入含缓存）或uncached（输入不含缓存）；未指定不估算费用。有缓存写入时填写 cacheWrite 单价。轻量和复杂课件未指定模型时沿用标准课件模型。按本轮单价快照估算，未配置或用量不完整时不估算，不代表服务商账单。</p><label>每轮 Token 预算<input type="number" id="token-budget" min="1" step="1" placeholder="留空不限制"></label><p class="field-note">按已上报的输入与输出之和计量。到达 80% 时提醒，达到预算后停止后续请求。正在执行的请求可能超出预算，服务商未上报用量时无法触发。</p>`;
  $('settings-advanced').append(routeFields);
  const reviewButton = document.createElement('button'); reviewButton.type = 'button'; reviewButton.className = 'quiet'; reviewButton.id = 'review-version'; reviewButton.textContent = '评价本版';
  $('material-actions').append(reviewButton);
  let reviewTarget = null;
  const error = e => showError(e);
  const safe = fn => async (...args) => { $('center-error').textContent = ''; try { await fn(...args); } catch (e) { error(e); } };
  async function open(panel = 'knowledge') {
    sequence++;
    $('center-error').textContent = '';
    if (!dialog.open) dialog.showModal();
    for (const id of ['knowledge', 'insights', 'review', 'recommend']) $('center-' + id).hidden = id !== panel;
    for (const b of dialog.querySelectorAll('[data-panel]')) b.setAttribute('aria-pressed', String(b.dataset.panel === panel));
    if (panel === 'knowledge') await loadLibrary();
    if (panel === 'insights') await loadInsights();
    if (panel === 'review') await loadReview();
    if (panel === 'recommend') await loadRecommendations();
  }
  button.onclick = safe(() => open());
  dialog.addEventListener('close', () => { sequence++; reviewTarget = null; });
  $('agent-center-close').onclick = () => dialog.close();
  dialog.querySelector('nav').onclick = safe(event => { const b = event.target.closest('[data-panel]'); if (b) return open(b.dataset.panel); });
  reviewButton.onclick = safe(() => open('review'));
  async function loadLibrary() {
    const request = sequence;
    const data = await api('library');
    if (request !== sequence || !dialog.open) return;
    documents = data.documents; domains = data.domains;
    const selectedDomain = $('knowledge-domain').value;
    $('knowledge-domain').innerHTML = domains.map(d => `<option value="${d.id}">${escape(d.title)}</option>`).join('');
    if (domains.some(domain => domain.id === selectedDomain)) $('knowledge-domain').value = selectedDomain;
    $('knowledge-list').innerHTML = documents.length ? documents.map(doc => `<article class="center-card"><div><strong>${escape(doc.title)}</strong><span>${escape(domains.find(d=>d.id===doc.domain)?.title)} · ${escape(doc.version || '未标版本')} · 修订 ${doc.number} · ${doc.active ? '启用' : '停用'}</span><small>${escape(doc.source || '未填写外部来源')} · ${doc.characters} 字 · ${escape(new Date(doc.updatedAt).toLocaleDateString("zh-CN",{timeZone:"Asia/Shanghai"}))}</small></div><div class="center-actions"><button data-edit-doc="${doc.id}">编辑</button><button data-history-doc="${doc.id}">历史</button><button data-active-doc="${doc.id}">${doc.active ? '停用' : '启用'}</button></div></article>`).join('') : '<p class="field-note">尚无全文资料。先录入有权使用的正文与来源，再检索。</p>';
  }
  function edit(doc = null) {
    draftRevision++; extractionRequest++;
    $('knowledge-form').querySelector('[type=submit]').disabled = false;
    editing = doc?.id || null;
    const revision = doc?.revisions.at(-1);
    $('knowledge-form').hidden = false;
    $('knowledge-form-title').textContent = doc ? '保存为新的资料修订' : '新增资料';
    for (const [id, key] of [['title','title'],['text','text'],['source','source'],['version','version'],['license','license'],['date','publishedAt']]) $('knowledge-' + id).value = revision?.[key] || '';
    $('knowledge-domain').value = doc?.domain || 'cryptography'; $('knowledge-kind').value = doc?.kind || 'reference';
    $('knowledge-extraction').textContent = ''; $('knowledge-file').value = '';
    $('knowledge-title').focus();
  }
  $('knowledge-new').onclick = () => edit();
  const starter = document.createElement('button'); starter.type='button';starter.id='knowledge-starter';starter.textContent='导入学科入门资料';
  document.querySelector('.knowledge-search').append(starter);
  starter.onclick=safe(async()=>{starter.disabled=true;try{const result=await api('library/starter',{});await loadLibrary();toast(result.message);}finally{starter.disabled=false;}});
  $('knowledge-cancel').onclick = () => { draftRevision++; extractionRequest++; $('knowledge-form').hidden = true; editing = null; };
  $('knowledge-list').onclick = safe(async event => {
    const b = event.target.closest('button'); if (!b) return;
    if (b.dataset.activeDoc) { const doc = documents.find(d=>d.id === b.dataset.activeDoc); await api('library/' + doc.id, { active: !doc.active }, 'PATCH'); await loadLibrary(); }
    if (b.dataset.editDoc || b.dataset.historyDoc) {
      const request = sequence;
      const { document: doc } = await api('library/' + (b.dataset.editDoc || b.dataset.historyDoc));
      if (request !== sequence || !dialog.open) return;
      if (b.dataset.editDoc) edit(doc);
      else { revisionDocument = doc; $('knowledge-history').hidden = false; $('knowledge-revision').innerHTML = [...doc.revisions].reverse().map(r=>`<option value="${r.number}">修订 ${r.number} · ${escape(r.version)} · ${escape(new Date(r.updatedAt).toLocaleDateString("zh-CN",{timeZone:"Asia/Shanghai"}))}</option>`).join(''); showHistory(); }
    }
  });
  function showHistory() { const r = revisionDocument?.revisions.find(r=>r.number===Number($('knowledge-revision').value)); $('knowledge-history-text').textContent = r ? `${r.title}\n版本：${r.version}\n来源：${r.source}\n许可：${r.license}\n\n${r.text}` : ''; }
  $('knowledge-revision').onchange = showHistory;
  $('knowledge-search').onclick = safe(async () => {
    const request = ++searchRequest, panelRequest = sequence;
    const { hits } = await api('library/search?q=' + encodeURIComponent($('knowledge-query').value));
    if (request !== searchRequest || panelRequest !== sequence || !dialog.open) return;
    $('knowledge-hits').innerHTML = hits.length ? hits.map(hit=>`<article class="center-card"><strong>${escape(hit.title)} · 修订 ${hit.revision}</strong><code>${escape(hit.citation)}</code><p>${escape(hit.snippet)}</p></article>`).join('') : '<p>没有匹配片段。</p>';
  });
  $('knowledge-form').onsubmit = safe(async event => {
    event.preventDefault(); const b = event.submitter; b.disabled = true;
    const revision = draftRevision;
    try { await api('library' + (editing ? '/' + editing : ''), { title:$('knowledge-title').value,text:$('knowledge-text').value,domain:$('knowledge-domain').value,kind:$('knowledge-kind').value,version:$('knowledge-version').value,source:$('knowledge-source').value,license:$('knowledge-license').value,publishedAt:$('knowledge-date').value }, editing ? 'PUT' : 'POST'); if (revision === draftRevision) $('knowledge-form').hidden = true; await loadLibrary(); toast('资料修订已保存。之后的检索使用最新启用版本，历史引用保留。'); }
    finally { b.disabled = false; }
  });
  $('knowledge-file').onchange = safe(async event => {
    const file = event.target.files[0]; if (!file) return;
    const request = ++extractionRequest, revision = draftRevision;
    const button = $('knowledge-form').querySelector('[type=submit]'); button.disabled = true;
    $('knowledge-extraction').textContent = '正在本地提取正文…';
    try {
      const data = await filePayload(file);
      const result = await api('library/extract', data);
      if (request !== extractionRequest || revision !== draftRevision) return;
      $('knowledge-text').value = result.text;
      if (!$('knowledge-title').value) $('knowledge-title').value = file.name;
      $('knowledge-extraction').textContent = result.extraction;
    } catch (error) { if (request === extractionRequest && revision === draftRevision) { $('knowledge-extraction').textContent = ''; throw error; } }
    finally { if (request === extractionRequest && revision === draftRevision) button.disabled = false; }
  });
  let insightRequest = 0;
  $('usage-filters').onchange = safe(()=>loadInsights(true));
  async function loadInsights(filtered = false) {
    const request = sequence;
    const serial = ++insightRequest;
    const params = new URLSearchParams();
    if (filtered) {
      for (const field of ['course','task','model']) if ($('usage-'+field).value) params.set(field,$('usage-'+field).value);
      for (const field of ['from','until']) {
        const date = $('usage-'+field).value;
        if (!date) continue;
        const local = new Date(date+'T00:00:00');
        if (field==='until') local.setDate(local.getDate()+1);
        params.set(field,local.toISOString());
      }
    }
    const data = await api('insights?'+params);
    if (request !== sequence || !dialog.open || serial !== insightRequest) return;
    if (!filtered) {
      for (const [field,values] of [['course',data.runs.map(r=>[r.courseId,r.courseTitle])],['task',data.runs.map(r=>[r.task?.id,r.task?.label])],['model',data.runs.map(r=>[r.model,r.model])]]) {
        $('usage-'+field).innerHTML = '<option value="">全部</option>'+[...new Map(values)].filter(([key])=>key).map(([key,name])=>`<option value="${escape(key)}">${escape(name)}</option>`).join('');
      }
      $('usage-from').value = $('usage-until').value = '';
    }
    $('usage-download').href = '/api/insights?download=1&'+params;
    const duration = ms => ms === null ? '—' : (ms / 1000).toFixed(1) + '秒';
    $('insights-content').innerHTML = `<div class="center-table"><table><thead><tr><th>任务</th><th>轮次</th><th>完成率</th><th>平均耗时</th><th>首段回复</th></tr></thead><tbody>${data.groups.map(g=>`<tr><td>${escape(g.task)}</td><td>${g.count}</td><td>${g.successRate === null ? '—' : (g.successRate * 100).toFixed(0)+'%'}</td><td>${duration(g.averageDurationMs)}</td><td>${duration(g.averageFirstReplyMs)}</td></tr>`).join('')}</tbody></table></div><p class="field-note">${escape(data.note)}</p>`;
    const usageText = usage => usage ? `Token 输入 ${usage.inputTokens ?? '未知'} / 输出 ${usage.outputTokens ?? '未知'} / 缓存读取 ${usage.cacheReadTokens ?? '未知'} / 写入 ${usage.cacheWriteTokens ?? '未知'}` : 'Token 未计量';
    const money = costs => Object.entries(costs).map(([currency,value])=>value.toFixed(6)+' '+escape(currency)).join('、');
    const counts = data.sessions.reduce((totals,s)=>({sends:totals.sends+s.sends,requests:totals.requests+s.modelRequests,tools:totals.tools+s.tools}),{sends:0,requests:0,tools:0});
    const summary = `<p>教师发送 ${counts.sends} 次 · 已记录模型请求 ${counts.requests} 次 · 工具调用 ${counts.tools} 次</p>`;
    const sessions = data.sessions.filter(s=>s.sends>1).map(s=>`<article class="center-card"><strong>${escape(s.courseTitle)} · ${escape(s.task)} · ${s.sends} 阶段合计</strong><span>${duration(s.durationMs)} · ${s.steps} 步 · 已记录 ${s.modelRequests} 次模型请求 · ${s.tools} 次工具调用</span><p>${usageText(s.usage)} · ${money(s.costs) ? (s.unpriced?'仅部分可估算 ':'估算 ')+money(s.costs) : '费用未知'}</p></article>`).join('');
    const statuses = {completed:'已完成',staged:'待续作',failed:'失败',limited:'达到上限',cancelled:'已停止',interrupted:'已中断'};
    const records = data.runs.slice(0,60).map(run=>{
      const cost=run.metrics?.estimatedCost,usage=run.metrics?.usage;
      return `<article class="center-card"><strong>${escape(run.courseTitle)} · ${escape(run.task?.label)} · ${escape(statuses[run.status] || run.status)}</strong><span>${escape(new Date(run.startedAt).toLocaleString())} · ${escape(run.model)} · ${duration(run.metrics?.durationMs ?? null)} · ${run.stepCount || 0} 步 · 已记录 ${run.metrics?.modelRequests ?? usage?.recordedSteps ?? 0} 次模型请求 · ${run.toolCount || 0} 次工具调用 · 重复工具 ${(100*(run.metrics?.repeatedToolRate || 0)).toFixed(0)}%</span><p>${usage?.complete ? '' : '用量不完整 · '}${usageText(usage)} · ${cost ? '估算 '+cost.amount.toFixed(6)+' '+escape(cost.currency) : '费用未知'}</p></article>`;
    }).join('');
    $('insights-content').insertAdjacentHTML('beforeend',summary+sessions+records+(data.runs.length>60?'<p>显示最近 60 轮，导出记录包含全部筛选结果。</p>':''));
  }
  async function loadReview() {
    const course = current(), versionId = selectedVersion(); reviewTarget = null;
    const request = sequence;
    const controls = [...$('review-form').querySelectorAll('input,select,textarea,button')];
    controls.forEach(control => control.disabled = true);
    $('review-form').hidden = !course || !versionId;
    $('review-evidence').textContent = '';
    if (!course || !versionId) { $('review-target').textContent = '请先选择课程和交付版本，再评价。'; return; }
    const target = { courseId: course.id, versionId };
    $('review-target').textContent = '正在加载本版评价…';
    const data = await api(`courses/${course.id}/versions/${versionId}/review`);
    if (request !== sequence || !dialog.open || current()?.id !== target.courseId || selectedVersion() !== target.versionId) return;
    reviewTarget = target;
    $('review-target').textContent = `${course.title} · ${course.versions.find(v=>v.id===versionId)?.label}。评价只绑定本版。`;
    $('review-evidence').innerHTML = `<div class="center-card"><strong>证据检查</strong><p>已导出：静态检查通过${data.warnings.length ? '，有'+data.warnings.length+'项提示' : ''}。浏览器验收：${escape(data.verification?.status || '未执行')}。</p><p>请另行核对标准版本、算法参考值、教学简化、授权环境和学习目标。规则与页面检查不能自动证明专业正确。</p></div>`;
    for (const key of ['accuracy','pedagogy','usability']) $('review-'+key).value = data.review?.[key] || 4;
    $('review-comment').value = data.review?.comment || ''; $('review-approved').checked = data.review?.approved || false;
    controls.forEach(control => control.disabled = false);
  }
  $('review-form').onsubmit = safe(async event => {
    event.preventDefault(); const target = reviewTarget; if (!target) return;
    const b = event.submitter; b.disabled = true;
    try { await api(`courses/${target.courseId}/versions/${target.versionId}/review`, { accuracy:Number($('review-accuracy').value),pedagogy:Number($('review-pedagogy').value),usability:Number($('review-usability').value),comment:$('review-comment').value,approved:$('review-approved').checked }, 'PUT'); const { course } = await api('courses/' + target.courseId); updateCourse(course); renderConversation(); toast('本版教师评价已保存，下轮相关修订会参考。'); }
    finally { b.disabled = false; }
  });
  let recommendations = [];
  let recommendationCourseId = null;
  const identityDemo = document.createElement('button');identityDemo.type='button';identityDemo.className='quiet';identityDemo.id='sample-identity';identityDemo.textContent='体验3D最小权限实验';
  $('center-recommend').append(identityDemo);
  identityDemo.onclick=safe(async()=>{identityDemo.disabled=true;try{const {course}=await api('courses',{sample:'identity'});updateCourse(course);await selectCourse(course.id);dialog.close();}finally{identityDemo.disabled=false;}});
  async function loadRecommendations() {
    const course = current();
    const request = sequence;
    recommendationCourseId = null; recommendations = []; $('recommend-content').textContent = '';
    if (!course) { $('recommend-basis').textContent = '先新建或选择课程，再依据教学要求推荐。'; $('recommend-content').textContent = ''; return; }
    const data = await api(`courses/${course.id}/recommendations`);
    if (request !== sequence || !dialog.open || current()?.id !== course.id) return;
    recommendations = data.suggestions; recommendationCourseId = course.id;
    $('recommend-basis').textContent = `依据：${data.basedOn.join('、')}。${data.note}`;
    $('recommend-content').innerHTML = recommendations.map((r,i)=>`<article class="center-card"><strong>${escape(r.title)}</strong><p>${escape(r.reason)}</p><div class="center-actions"><button data-recommend="${i}">起草教学要求</button>${r.sample ? `<button data-sample="${escape(r.sample)}">体验独立实验</button>` : ''}</div></article>`).join('');
  }
  $('recommend-content').onclick = safe(async event => {
    const b = event.target.closest('button'); if (!b) return;
    if (b.dataset.recommend !== undefined) { const course = current(); if (!course || course.id !== recommendationCourseId || course.archived || course.run?.status==='running') throw new Error('课程状态已变化，请重新加载教学建议。'); $('prompt').value = recommendations[Number(b.dataset.recommend)].prompt; $('agent-task').value='auto'; saveDraft(); dialog.close(); $('prompt').focus(); }
    if (b.dataset.sample) { b.disabled = true; try { const { course } = await api('courses', { sample:b.dataset.sample }); updateCourse(course); await selectCourse(course.id); dialog.close(); } finally { b.disabled=false; } }
  });
  return {
    configure(settings) { $('token-budget').value=settings.tokenBudget || ''; for (const id of ['answer','plan','light','generate','complex','revise','diagnose']) $('model-'+id).value=settings.taskModels?.[id] || ''; $('vision-models').value=(settings.visionModels||[]).join('\n'); $('pricing-json').value=JSON.stringify(settings.pricing||{},null,2); },
    settingsData() { let pricing; try { pricing=JSON.parse($('pricing-json').value || '{}'); } catch { throw new Error('价格估算配置必须是有效JSON。'); } return { tokenBudget:$('token-budget').value ? Number($('token-budget').value) : null, taskModels:Object.fromEntries(['answer','plan','light','generate','complex','revise','diagnose'].map(id=>[id,$('model-'+id).value.trim()])),visionModels:$('vision-models').value.split(/\s+/).filter(Boolean),pricing }; },
    render() { $('review-version').disabled = !selectedVersion(); }
  };
}
function ratingOptions() { return [5,4,3,2,1].map(n=>`<option value="${n}">${n} 分</option>`).join(''); }
export async function filePayload(file) {
  const binary = /\.(pdf|docx|png|jpe?g|webp)$/i.test(file.name);
  if (file.size > (binary ? 8000000 : 4000000)) throw new Error(binary ? '二进制文件最大8MB。' : '文本文件最大4MB。');
  if (!binary) return { name:file.name,text:await file.text() };
  const data = new Uint8Array(await file.arrayBuffer());
  let text=''; for(let i=0;i<data.length;i+=16384)text+=String.fromCharCode(...data.subarray(i,i+16384));
  return { name:file.name,base64:btoa(text) };
}
