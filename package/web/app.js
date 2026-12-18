import { createCourseList, runWarning } from './course-list.js';
import { createTeacherTools } from './teacher.js';
import { createStudio } from './studio.js';
import { createAgentTools, filePayload } from './agent-tools.js';
import { createResizableLayout, createConversationResizer } from './layout.js';
import { createErrorDialog } from './feedback.js';
import { renderAssistantMarkdown } from './vendor/chat-markdown.js';
import {createSubjectTools} from './subjects.js';
const $ = id => document.getElementById(id);
let courses = [], current = null, settings = {}, selectedVersion = null, previewUrl = '', previewCourseId = null, previewVersionId = null, rename = false;
let busy = false, polling = false, selecting = false, toastTimer, lastMessages = '', lastRun = '', selectionRequest = 0;
let verificationKey = '', testSequence = 0;
let continuationDraft = null;
let connectionFailed = false;
const showError = createErrorDialog();
const historicalRunErrors=new Set();
const runErrorKey=(run,courseId)=>`run/${courseId}/${run.id||run.startedAt}/${run.status}`;
const dismissedRuns=new Set();
const runNoticeKey=()=>current?.run?`workshop-dismissed-run/${current.id}/${current.run.id||current.run.startedAt||'legacy'}/${current.run.status}`:null;
function runDismissed(){const key=runNoticeKey();if(!key)return false;if(dismissedRuns.has(key))return true;try{return sessionStorage.getItem(key)==='1';}catch{return false;}}
const dismissRun=document.createElement('button');dismissRun.id='dismiss-run';dismissRun.type='button';dismissRun.className='quiet dismiss-run';dismissRun.setAttribute('aria-label','关闭运行提示');dismissRun.title='关闭运行提示';dismissRun.textContent='×';
document.querySelector('.run-summary').append(dismissRun);
const restoreRun=document.createElement('button');restoreRun.id='restore-run';restoreRun.type='button';restoreRun.className='quiet';restoreRun.textContent='查看运行状态';restoreRun.hidden=true;document.querySelector('.course-heading-actions').prepend(restoreRun);
dismissRun.onclick=()=>{const key=runNoticeKey();if(!key||current.run.status==='running')return;dismissedRuns.add(key);try{sessionStorage.setItem(key,'1');}catch{}renderConversation();};
restoreRun.onclick=()=>{const key=runNoticeKey();dismissedRuns.delete(key);try{sessionStorage.removeItem(key);}catch{}renderConversation();};
const expandInput=document.createElement('button');expandInput.id='expand-input';expandInput.type='button';expandInput.className='quiet';expandInput.textContent='展开输入框';expandInput.setAttribute('aria-expanded','false');expandInput.setAttribute('aria-controls','prompt');document.querySelector('.composer-tools').insertBefore(expandInput,$('send'));
expandInput.onclick=()=>{const expanded=$('composer').classList.toggle('input-expanded');expandInput.textContent=expanded?'收起输入框':'展开输入框';expandInput.setAttribute('aria-expanded',String(expanded));};
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const localTime = value => new Date(value).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const { coursePicker, renderList, loadCourseList } = createCourseList({
  $, api, escape, localTime, state: () => ({ current, courses, subjectTools }), selectCourse, showError, openCourseDialog
});
const subjectTools=createSubjectTools({$,api,escape,current:()=>current,updateCourse,renderConversation,renderList,showError,toast});
const teacher = createTeacherTools({ $, api, escape, current: () => current, selectedVersion: () => selectedVersion, previewRoot: () => previewCourseId === current?.id && previewVersionId === selectedVersion ? previewUrl : '', loading: () => selecting, updateCourse, selectCourse, toast, showError, viewMode, saveDraft, renderConversation,subjectForNew:subjectTools.selected });
const studio = createStudio({ $, current: () => current, toast });
const agentTools = createAgentTools({ $, api, escape, current:()=>current, selectedVersion:()=>selectedVersion, updateCourse, selectCourse, renderConversation, toast, showError, saveDraft });
const citations = sources => sources?.length ? `<details class="source-citations"><summary>本轮检索资料 · ${sources.length} 个片段</summary>${sources.map(s=>`<p><strong>${escape(s.title)} · 修订 ${s.revision}</strong><br><code>${escape(s.citation)}</code><br>${escape(s.snippet)}<br>来源：${escape(s.source || '本机资料')} · ${escape(s.version || '未标版本')}</p>`).join('')}</details>` : '';
const workloadPicker = document.createElement('div'); workloadPicker.className = 'workload-picker';
workloadPicker.innerHTML = '<label for="agent-workload">运行档位</label><select id="agent-workload"><option value="standard">标准任务</option><option value="complex">复杂任务</option></select><p id="workload-note" hidden></p><p id="continuation-note" hidden></p>';
$('request-options').append(workloadPicker);
const stageActions = document.createElement('div'); stageActions.className = 'stage-actions';
stageActions.innerHTML = '<p id="budget-warning" role="status" hidden></p><details id="checkpoint-details" hidden><summary>阶段成果与待办</summary><div id="checkpoint-copy"></div></details><button type="button" class="quiet" id="continue-stage" hidden>从本阶段继续</button> <button type="button" class="quiet" id="repair-stage" hidden>仅修复失败部分</button> <button type="button" class="quiet" id="preview-recovered" hidden>预览已恢复课件</button><p id="resume-cost" hidden>继续或修复会先填入草稿，发送后可能产生额外模型费用。</p>';
const runProgress = document.createElement('div');
runProgress.id = 'run-progress';
document.querySelector('.run-summary').after(runProgress);
$('run-panel').append(stageActions);
const complexSettings = document.createElement('details'); complexSettings.className = 'agent-limits';
complexSettings.innerHTML = '<summary>复杂任务运行上限</summary><p>仅在输入框选择“复杂任务”后使用此档。不会自动扩大标准任务额度；较长任务可能增加Token费用。</p><div class="brief-grid"><label>复杂任务最长时长（秒）<input id="complex-seconds" type="number" min="30" max="1800" step="1" required></label><label>复杂任务处理步骤上限<input id="complex-steps" type="number" min="2" max="100" step="1" required></label><label>复杂任务工具调用上限<input id="complex-tools" type="number" min="1" max="150" step="1" required></label><label>复杂任务连续失败上限<input id="complex-failures" type="number" min="2" max="5" step="1" required></label></div>';
$('settings-advanced').append(complexSettings);
const responseSettings=document.createElement('div');responseSettings.className='response-settings';
responseSettings.innerHTML='<label for="response-mode">响应模式</label><select id="response-mode"><option value="fast">快速响应</option><option value="deep">深入推理</option></select><label class="checkbox"><input id="run-limits-enabled" type="checkbox">启用自定义运行上限</label>';
$('settings-advanced-heading').after(responseSettings);
const updateLimitFields=()=>{for(const panel of document.querySelectorAll('#settings-advanced .agent-limits'))panel.hidden=!$('run-limits-enabled').checked;};
$('run-limits-enabled').onchange=updateLimitFields;
if (document.body.classList.contains('focus-site')) document.body.classList.add('layout-ready');
else createResizableLayout({ toast });
createConversationResizer();
let followMessages = true;
$('messages').addEventListener('scroll', () => {
  followMessages = $('messages').scrollHeight - $('messages').scrollTop - $('messages').clientHeight < 90;
});
const messageResize = new ResizeObserver(() => {
  if (followMessages) $('messages').scrollTop = $('messages').scrollHeight;
});
messageResize.observe($('messages'));
function renderWorkload() {
  const readOnly = ['answer','plan','diagnose'].includes($('agent-task').value);
  $('agent-workload').disabled = !settings.runLimitsEnabled || readOnly || selecting || busy || current?.run?.status === 'running' || current?.archived;
  workloadPicker.classList.toggle('unlimited',!settings.runLimitsEnabled);
  if (readOnly) $('agent-workload').value = 'standard';
  const limits = $('agent-workload').value === 'complex' ? settings.complexLimits : settings.limits;
  $('workload-note').textContent = settings.runLimitsEnabled && !readOnly && limits ? `${limits.maxDurationSeconds} 秒 · ${limits.maxSteps} 步 · ${limits.maxToolCalls} 次工具` : '';
  $('workload-note').hidden = !$('workload-note').textContent;
  $('agent-workload').title = $('agent-workload').value === 'complex' ? '复杂任务可能增加 API 费用' : '标准任务';
  $('continuation-note').hidden = continuationDraft?.courseId !== current?.id || !continuationDraft;
  $('continuation-note').textContent = continuationDraft ? '阶段续作草稿，发送后可能产生额外模型费用' : '';
}
$('agent-workload').onchange = renderWorkload;
$('agent-task').addEventListener('change', () => { if (continuationDraft && $('agent-task').value !== current?.run?.task?.id) continuationDraft = null; renderWorkload(); });
async function api(path, data, method = data === undefined ? 'GET' : 'POST') {
  let response;
  try { response = await fetch('/api/' + path, { method, headers: { 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) }); }
  catch {
    throw new Error('暂时无法连接工作台。输入内容已保留，请恢复连接后先核对任务状态，避免重复发送。');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '请求失败，请重试。');
  return result;
}
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 6500); }
function draftKey(id = current?.id) { return 'workshop-draft-' + (id || 'new'); }
function saveDraft() {
  try {
    const key=draftKey(), value=$('prompt').value;
    localStorage.setItem(key,value);
    if (value && continuationDraft?.courseId===current?.id && continuationDraft) sessionStorage.setItem(key+'/resume',JSON.stringify({...continuationDraft,value}));
    else sessionStorage.removeItem(key+'/resume');
  } catch {}
}
function getDraft() { try { return localStorage.getItem(draftKey()) || ''; } catch { return ''; } }
function updateConnection() {
  let personalLink=document.getElementById('personal-space');
  if(settings.app?.campusUrl && window.self === window.top){if(!personalLink){personalLink=document.createElement('a');personalLink.id='personal-space';personalLink.className='quiet';personalLink.setAttribute('aria-label','个人教学空间');personalLink.innerHTML='<span class="personal-space-full">个人教学空间</span><span class="personal-space-short" aria-hidden="true">教学空间</span>';personalLink.target='_self';personalLink.rel='noopener noreferrer';(document.getElementById('system-tools')||$('settings-open').parentElement).prepend(personalLink);}personalLink.href=settings.app.campusUrl;}
  const versionBadge=document.getElementById('app-version');
  if(versionBadge&&settings.app?.version){versionBadge.textContent='v'+settings.app.version;versionBadge.title='Scula 新版工作台 · '+settings.app.version;versionBadge.hidden=false;}
  const ready = settings.hasApiKey && settings.runtimeReady;
  $('connection').textContent = ready ? '模型已配置' : settings.runtimeReady ? '待连接模型' : '待准备引擎';
  $('connection').classList.toggle('ready', Boolean(ready));
}
function updateCourse(course) {
  const index = courses.findIndex(item => item.id === course.id);
  if (index === -1) courses.unshift(course); else courses[index] = course;
  courses.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (current?.id === course.id) current = course;
  renderList();
}
function renderConversation() {
  if (!current) return;
  let followLatest = false;
  studio.updateCourse();
  $('course-title').textContent = current.title;
  $('rename-course').hidden = false;
  const messagesKey = JSON.stringify(current.messages);
  if (lastMessages !== messagesKey) {
    followLatest = true;
    lastMessages = messagesKey;
    $('messages').innerHTML = current.messages.length ? current.messages.map(message => `<article class="message ${message.role}" aria-label="${message.role === 'user' ? '教师消息' : 'Agent 消息'}"><span class="message-avatar" aria-hidden="true">${message.role === 'user' ? '师' : 'AI'}</span><div class="message-label"><b>${message.role === 'user' ? '教师' : '教学 Agent'}</b><time>${escape(localTime(message.at))}</time></div><div class="message-body${message.role === 'assistant' ? ' markdown-body' : ''}">${message.role === 'assistant' ? renderAssistantMarkdown(message.text) : escape(message.text)}</div>${citations(message.sources)}</article>`).join('') : '<div class="welcome"><h2>开始对话</h2></div>';
    $('messages').scrollTop = $('messages').scrollHeight;
  }
  const run = current.run;
  let partial = $('partial-reply');
  if (run?.partialText && !['completed', 'staged'].includes(run.status)) {
    const nearBottom = $('messages').scrollHeight - $('messages').scrollTop - $('messages').clientHeight < 90;
    if (!partial) {
      partial = document.createElement('article'); partial.id = 'partial-reply'; partial.className = 'message assistant partial-reply';
      partial.setAttribute('aria-label', 'Agent 进行中的回复');
      partial.innerHTML = '<span class="message-avatar" aria-hidden="true">AI</span><div class="message-label"><b>教学 Agent</b><span>回复中</span></div><div class="message-body markdown-body"></div>';
      $('messages').append(partial);
    }
    if(partial.dataset.text!==run.partialText){partial.querySelector('.message-body').innerHTML=renderAssistantMarkdown(run.partialText);partial.dataset.text=run.partialText;}
    partial.querySelector('.message-label span').textContent = run.status === 'running' ? '回复中' : '已保留回复';
    if (nearBottom) $('messages').scrollTop = $('messages').scrollHeight;
    if (nearBottom) followLatest = true;
  } else partial?.remove();
  const dismissed=Boolean(run&&run.status!=='running'&&runDismissed());
  $('run-panel').hidden = !run || dismissed;
  $('restore-run').hidden=!dismissed;
  $('dismiss-run').hidden=!run||run.status==='running';
  // Elapsed and idle time change even when the server sends identical run data.
  const warning = run ? runWarning(run) || run.budgetWarning || '' : '';
  const banner = $('budget-warning');
  if (banner.textContent !== warning) banner.textContent = warning;
  banner.hidden = !warning;
  if (run && lastRun !== JSON.stringify(run)) {
    lastRun = JSON.stringify(run);
    const names = { running: '正在备课', completed: '本轮已完成', staged:'本阶段已保存', failed: '需要处理', cancelled: '已停止', interrupted: '任务已中断', limited: '已达运行上限' };
    $('run-state').textContent = names[run.status] || run.status;
    if(run.status==='completed'&&['generate','light','complex'].includes(run.scope?.requestedTask || run.task?.id)&&!run.recoveredVersionId){
      if(run.scope?.decision==='review')$('run-state').textContent='仅完成主题理解，未生成课件';
    }
    $('run-message').textContent = run.message;
    if(run.status==='completed'&&['generate','light','complex'].includes(run.task?.id)&&!current.versions.length)
      $('run-message').textContent='仅收到回复，未生成可下载课件。请检查模型回复及任务类型。';
    const failed = ['failed', 'interrupted', 'limited'].includes(run.status);
    $('run-message').hidden = failed;
    $('run-show-error').hidden = !failed;
    if (failed&&!historicalRunErrors.has(runErrorKey(run,current.id))) reportRunError(run, current.id, true);
    $('run-task').textContent = run.task ? `${run.task.label}${run.task.readOnly ? ' · 只读' : ''}${run.model ? ' · '+run.model : ''}${run.limits ? ` · 最长 ${run.limits.maxDurationSeconds} 秒 / ${run.limits.maxSteps} 步 / ${run.limits.maxToolCalls} 次工具` : ' · 不限运行额度'}${run.responseMode==='deep'?' · 深入推理':run.responseMode==='fast'?' · 快速响应':''}` : '';
    if (run.workload === 'complex') $('run-task').textContent += ' · 复杂任务';
    if (run.tokenBudget) $('run-task').textContent = $('run-task').textContent.replace('不限运行额度','未设时长与步骤上限') + ' · 每轮预算 '+run.tokenBudget+' Token';
    $('checkpoint-details').hidden = !run.checkpoint && !run.checkpointIssue;
    const checkpoint = run.checkpoint;
    $('checkpoint-copy').textContent = checkpoint ? `阶段自述，非自动验收证据。\n已完成：\n${checkpoint.completed.map(s=>'• '+s).join('\n')}\n待完成：\n${checkpoint.remaining.map(s=>'• '+s).join('\n')}\n下一步：${checkpoint.nextAction}` : run.checkpointIssue || '';
    $('continue-stage').hidden = !['limited','staged','cancelled','interrupted','failed'].includes(run.status) || run.task?.readOnly !== false;
    $('repair-stage').hidden = $('continue-stage').hidden || run.artifacts?.state === 'empty';
    $('resume-cost').hidden = $('continue-stage').hidden;
    $('preview-recovered').hidden = !run.recoveredVersionId || !current.versions.some(v=>v.id===run.recoveredVersionId);
    $('cancel-run').hidden = run.status !== 'running';
    $('run-details').hidden = !run.events?.length;
    $('run-events').innerHTML = (run.events || []).map(event => `<li>${escape(localTime(event.at))}　${escape(event.message)}</li>`).join('');
  }
  if (run) {
    const elapsed = Math.max(0, Math.floor((Date.parse(run.finishedAt || current.updatedAt) - Date.parse(run.startedAt)) / 1000));
    const seconds = run.status === 'running' ? Math.max(0, Math.floor((Date.now() - Date.parse(run.startedAt)) / 1000)) : elapsed;
    $('run-metrics').textContent = `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒 · ${run.stepCount || 0} 个处理步骤 · ${run.toolCount || 0} 次工具调用`;
    $('run-metrics').hidden = !run.startedAt;
    const usage = run.metrics?.usage, a = run.artifacts;
    const active = run.status === 'running';
    const progress = [run.task?.label, run.phase, `${Math.floor(seconds/60)} 分 ${seconds%60} 秒`];
    if (!run.task?.readOnly) {
      const state = {empty:'尚未生成课件文件',partial:'部分文件待补齐或修复',draft:'完整草稿待导出',exported:'已导出，可预览'};
      progress.push(state[a?.state] || (active ? '等待保存课件' : ''));
      if (a?.pages) progress.push(`已保存 ${a.pages} 页（${a.files.join('、')}）`);
      if (active) progress.push('可停止并保留已保存成果');
      if (!active && !$('continue-stage').hidden) progress.push(run.checkpoint?.remaining?.length ? '待完成：' + run.checkpoint.remaining.join('、') : a?.state==='exported' ? '请核对教学内容和验收结果' : '请核对剩余内容与导出状态');
    }
    runProgress.textContent = progress.filter(Boolean).join(' · ');
    if(run.processing){
      const t=run.processing;
      runProgress.textContent+=' · '+t.branch+(t.pages?.length?' · 第 '+t.pages.join('、')+' 页':'')+' · 检索 '+t.retrievalMs+' ms'+(t.modelMs!=null?' · 模型及工具 '+t.modelMs+' ms':'')+(t.exportMs!=null?' · 导出 '+t.exportMs+' ms':'');
    }
    if (usage) {
      const cost = usage.complete&&run.metrics.estimatedCost;
      if (usage.recordedSteps) runProgress.textContent += ` · 已记录 ${usage.inputTokens} 输入 / ${usage.outputTokens} 输出 Token`;
      $('run-metrics').textContent += ` · 已记录模型请求 ${run.metrics.modelRequests ?? usage.recordedSteps} 次 · Token 输入 ${usage.inputTokens} / 输出 ${usage.outputTokens} / 缓存读 ${usage.cacheReadTokens} / 写 ${usage.cacheWriteTokens} · ${cost ? '估算 '+cost.amount.toFixed(6)+' '+cost.currency : '费用未知'}`;
    }
  }
  $('references').innerHTML = current.references.map(ref => `<span class="reference" title="${escape(ref.name)}">资料：${escape(ref.name)}</span>`).join('');
  const running = run?.status === 'running';
  $('continue-stage').disabled = running || busy || selecting || current.archived;
  $('repair-stage').disabled = $('continue-stage').disabled;
  $('source-recovery').hidden = !current.sourceAvailable;
  $('recover-source').disabled = running || busy || selecting || current.archived;
  $('recover-source').title = current.recovery?.message || '恢复本地成果';
  $('agent-task').disabled = running || busy || selecting || current.archived;
  $('send').disabled = running || busy || selecting;
  $('send').textContent = running ? '生成中…' : '发送要求 ↑';
  $('attach').disabled = running || busy || selecting;
  teacher.render();
  agentTools.render();
  renderWorkload();
  if (followLatest) {
    const courseId = current.id;
    requestAnimationFrame(() => { if (current?.id === courseId) { followMessages = true; $('messages').scrollTop = $('messages').scrollHeight; } });
  }
  document.dispatchEvent(new Event('workshop:updated'));
}
function reportRunError(run, courseId, automatic = false) {
  const index=current?.versions?.findIndex(v=>v.id===run.recoveredVersionId)??-1;
  const version=current?.versions?.[index],limited=run.status==='limited';
  const actions=[],active=()=>current?.id===courseId&&current.run?.id===run.id;
  let summary='';
  if(limited){
    if(version){
      const pages=[...new Set((version.warnings||[]).map(w=>w.page).filter(Number.isInteger))];
      summary=(current.recovery?.status==='unchanged'?'本次修改未完成，未生成新版，已有版本保留':'已恢复 '+(run.artifacts?.pages||'已有')+' 页正文')+'，可立即试放 V'+(index+1)+'。静态导出成功。'+
        (version.verification?.message||'浏览器验收尚未执行。')+(pages.length?' 待核对第 '+pages.join('、')+' 页。':' 教学内容请逐页复核。');
      actions.push(['试放 V'+(index+1),async()=>{
        if(!active())return;
        await $('preview-recovered').onclick();
        if(active())$('enter-classroom')?.click();
      }],[version.warnings?.length?'查看 '+version.warnings.length+' 条待核对项':'查看验收情况',async()=>{
        if(!active())return;
        await $('preview-recovered').onclick();
        if(active()){
          $('enter-classroom')?.click();
          if(selectedVersion!==version.id)return;
          const tools=$('classroom-tools'),details=$('verification-details'),hints=$('static-hints');
          if(tools)tools.open=true;
          if(!details.hidden)details.open=true;
          if(hints)hints.open=true;
          else if(details.hidden)$('verification-note').textContent='尚未执行验收，本版没有静态提示。';
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if(!active()||selectedVersion!==version.id)return;
          const target=hints?.querySelector('li')||(!details.hidden&&details.querySelector('summary'))||$('verification-status');
          target.tabIndex=-1;
          target.focus({preventScroll:true});
          target.scrollIntoView({block:'center',behavior:'instant'});
        }
      }]);
    }else if(run.artifacts?.state==='empty')summary='本轮尚未生成可试放的草稿。';
    else if(current.recovery?.status==='unavailable')summary='本轮草稿恢复失败，请检查本地文件。'+(current.versions.length?'仍可从版本列表打开之前的课件。':'本轮没有可试放版本。');
    else summary=run.artifacts?.state==='partial'?'已保留部分文件，尚无可试放版本。':'本轮尚无可试放版本。';
    summary+=' '+(run.metrics?.usage?.complete?'用量记录完整。':'用量记录不完整，费用未知。')+' 查看和试放不会调用模型。续作发送后可能收费。 ';
    actions.push(['拟定续作要求',()=>{if(active())draftContinuation(false);}]);
  }
  showError(summary+(run.message || run.error?.message || '任务未完成。'), {
    actions,
    title: run.status === 'limited' ? '已达运行上限' : run.status === 'interrupted' ? '任务已中断' : '备课失败',
    detail: run.error?.detail || '',
    ...(automatic ? {key: runErrorKey(run,courseId)} : {})
  });
}
$('run-show-error').onclick = () => { if (current?.run) reportRunError(current.run, current.id); };
async function renderVersions(force = false) {
  if(force)$('saved-revision')?.remove();
  if (!current) return;
  const versions = current.versions;
  const old = selectedVersion;
  if (force || !versions.some(version => version.id === selectedVersion)) selectedVersion = versions.at(-1)?.id || null;
  const selector = $('version');
  selector.innerHTML = versions.length ? [...versions].reverse().map((version, index) => `<option value="${version.id}">${escape(version.label)}${index === 0 ? ' · 最新' : ''}</option>`).join('') : '<option>尚无版本</option>';
  selector.disabled = !versions.length;
  selector.value = selectedVersion || selector.options[0]?.value;
  if (selectedVersion && (old !== selectedVersion || force || previewCourseId !== current.id)) await loadPreview();
  else if (!selectedVersion) clearPreview();
  if (selectedVersion) await loadVerification();
  teacher.render();
  document.dispatchEvent(new Event('workshop:updated'));
}
function clearPreview() {
  studio.clearCourse();
  previewVersionId = null; $('preview-loading').hidden = true;
  verificationKey = ''; $('verification-panel').hidden = true;
  $('material-actions').hidden = true;
  previewUrl = ''; previewCourseId = current?.id;
  $('preview').hidden = true; $('preview').removeAttribute('src');
  $('preview-empty').hidden = false; $('downloads').hidden = true; $('open-preview').hidden = true;
  $('preview-kind').disabled = true; $('preview-kind').innerHTML = '<option>选择教学材料</option>';
}
function showStaticHints(warnings = []) {
  $('static-hints')?.remove();
  if (!warnings.length) return;
  const details = document.createElement('details');
  details.id = 'static-hints';
  const heading = document.createElement('summary');
  heading.textContent = '查看课件与演示建议（' + warnings.length + '）';
  const list = document.createElement('ul');
  const priority=w=>/算式|算术|计算错误|arithmetic|等式/.test((w.code||'')+w.message)?0:1;
  for (const issue of [...warnings].sort((a,b)=>priority(a)-priority(b))) {
    const item = document.createElement('li');
    if (Number.isInteger(issue.page) && issue.page > 0) {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'quiet';
      jump.textContent = '查看第 ' + issue.page + ' 页';
      jump.onclick = () => teacher.navigate('presentation.html#slide-' + issue.page);
      item.append(jump);
    } else {
      item.append(issue.demoId ? '演示 ' + issue.demoId : '课程');
    }
    item.append(' · ' + (issue.message || issue.code || issue));
    if(issue.excerpt)item.append(' 原文「'+issue.excerpt+'」');
    if(issue.suggestion)item.append(' '+issue.suggestion);
    list.append(item);
  }
  details.append(heading, list);
  $('verification-panel').append(details);
}
async function loadPreview() {
  const id = current.id, versionId = selectedVersion;
  previewVersionId = null; previewUrl = '';
  $('preview').hidden = true; $('preview-empty').hidden = true; $('preview-loading').hidden = false;
  $('downloads').hidden = true; $('open-preview').hidden = true; $('verification-panel').hidden = true;
  teacher.render();
  try {
  const { version } = await api(`courses/${id}/versions/${versionId}`);
  if (id !== current?.id || versionId !== selectedVersion) return;
  previewUrl = version.url; previewCourseId = id; previewVersionId = versionId;
  studio.ready();
  const options = [['presentation.html', '浏览器课件'], ...version.demos.map(demo => [demo.entry, demo.title]), ['teaching-notes.html', '教师讲稿'], ['index.html', '课程总览']];
  $('preview-kind').innerHTML = options.map(([value, label]) => `<option value="${escape(value)}">${escape(label)}</option>`).join('');
  $('preview-kind').disabled = false;
  for (const [id, file] of [['download-pptx', 'slides.pptx'], ['download-notes', 'teaching-notes.md'], ['download-source', 'course.json'], ['download-zip', 'course.zip']]) {
    $(id).href = previewUrl + file; $(id).setAttribute('download', file); $(id).target = '_blank'; $(id).rel = 'noopener noreferrer';
  }
  $('downloads').hidden = false;
  showStaticHints(version.warnings);
  $('version-note').textContent = `${version.label} · ${localTime(version.createdAt)}${version.delivery === 'recovered' ? ' · 中断后恢复的草稿' : ''}${version.warnings?.length ? ' · 静态检查提示 ' + version.warnings.length + ' 项' : ' · 静态检查通过'}`;
  selectPreview();
  teacher.render();
  await loadVerification(true);
  } finally {
    if (id === current?.id && versionId === selectedVersion) {
      $('preview-loading').hidden = true;
      if (!previewUrl) $('preview-empty').hidden = false;
      document.dispatchEvent(new Event('workshop:updated'));
    }
  }
}
async function loadVerification(force = false) {
  if (!current || !selectedVersion || !previewUrl || previewVersionId !== selectedVersion) return;
  const courseId = current.id, versionId = selectedVersion;
  const selected = current.versions.find(version => version.id === versionId);
  const key = `${courseId}/${versionId}/${JSON.stringify(selected?.verification)}`;
  if (!force && key === verificationKey) return;
  const result = await api(`courses/${courseId}/versions/${versionId}/verification`);
  if (courseId !== current?.id || versionId !== selectedVersion) return;
  verificationKey = key;
  renderVerification(result, courseId, versionId);
}
function renderVerification({ verification: state, report, error, plan, diagnostics }, courseId, versionId) {
  const scope = state.scope === 'interaction' ? '交互验收' : '页面检查';
  const names = { pending: '尚未验收', unavailable: '旧版本尚未验收', running: '正在浏览器中验收…', passed: scope + '通过', failed: scope + '未通过', interrupted: '上次验收已中断' };
  $('verification-panel').hidden = false;
  $('verification-panel').dataset.status = state.status;
  $('verification-status').textContent = names[state.status] || '尚未验收';
  $('verify-version').disabled = state.status === 'running';
  $('verify-version').textContent = state.status === 'running' ? '验收中…' : '验收本版';
  $('verification-note').textContent = state.message || '';
  if (['failed', 'interrupted'].includes(state.status)) {
    const detail = report ? [...report.tests.filter(test => test.status !== 'passed').map(test => `${test.name}\n${test.error || test.pageErrors?.join('\n') || '未通过'}`),...(report.layout?.issues||[]).map(issue=>`课件第 ${issue.page||'?'} 页${issue.width?`（${issue.width}px）`:''}：${issue.message}`)].join('\n\n') : error || '';
    showError(state.message || error || '验收未通过。', {title: scope + '未通过', detail, key: `verification/${courseId}/${versionId}/${JSON.stringify(state)}`});
  }
  $('verification-details').hidden = !report && !error && !state.planError;
  $('verification-download').hidden = !report && !error;
  const results = $('verification-results');
  results.innerHTML = report ? report.tests.map(test => `<div class="verification-case"><strong>${test.status === 'passed' ? '通过' : '失败'} · ${escape(test.name)}</strong><p>${test.retained ? '保留本版上次通过记录' : test.status === 'passed' ? `${test.steps.length} 个操作与断言通过` : '请核对页面、操作目标与预期结果，技术信息见诊断详情。'}</p></div>`).join('') : `<p class="error-text">${escape(error || '')}</p>`;
  const labels={passed:'已通过',suggestion:'存在建议',failed:'需要修复',pending:'尚未检查',unavailable:'无法运行',review:'待教师确认'};
  const overview=document.createElement('div');
  for (const layer of report?.layers || []) {
    const section=document.createElement('section');
    section.innerHTML='<h4>'+escape(layer.title)+' · '+escape(labels[layer.status] || '尚未检查')+'</h4>';
    if(layer.message){const note=document.createElement('p');note.textContent=layer.message;section.append(note);}
    if(layer.id==='files'&&layer.status==='failed'){
      const repair=document.createElement('a');
      repair.href='/focus/lab/?'+new URLSearchParams({course:courseId,version:versionId});
      repair.textContent='在创作工坊打开本版，核对后重新导出';
      repair.target='_blank';repair.rel='noopener';section.append(repair);
    }
    for (const issue of layer.issues) {
      const row=document.createElement('p');
      if(Number.isInteger(issue.page) && issue.page>0) {
        const jump=document.createElement('button');jump.type='button';jump.className='quiet';jump.textContent='第 '+issue.page+' 页';
        jump.onclick=()=>teacher.navigate('presentation.html#slide-'+issue.page);row.append(jump);
      }
      row.append(' '+issue.message+' '+(issue.suggestion||''));section.append(row);
    }
    overview.append(section);
  }
  results.prepend(overview);
  if(report?.tests.some(test=>test.status==='failed') && !state.planError){
    const retry=document.createElement('button');retry.type='button';retry.textContent='仅重验失败用例';
    retry.onclick=()=>runVerification({failedOnly:true});results.append(retry);
  }
  if(typeof plan==='string' && state.status!=='running') {
    const edit=document.createElement('details');
    edit.innerHTML='<summary>修复本版验收计划</summary><p>仅更新本版检查，保留原始计划和课件。</p><textarea aria-label="验收计划 JSON" rows="8" spellcheck="false"></textarea><button type="button">保存计划并重验</button>';
    const input=edit.querySelector('textarea');input.value=plan;input.style.width='100%';
    edit.querySelector('button').onclick=()=>runVerification({plan:input.value});results.append(edit);
  }
  for (const diagnostic of report?.diagnostics || diagnostics || []) {
    const detail=document.createElement('details');
    detail.innerHTML='<summary>诊断详情 · '+escape(diagnostic.message)+'</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+escape(diagnostic.detail)+'</pre>';
    results.append(detail);
  }
  if(report?.layout){const layout=report.layout;$('verification-results').insertAdjacentHTML('beforeend',`<section class="verification-layout"><h4>课件版式 · ${layout.status==='passed'?'通过':'需调整'}</h4><p>${escape(String(layout.pages))} 页，桌面与小屏；检查可见性、溢出、文字字号与图解重叠。</p>${layout.issues.length?'<ul>'+layout.issues.map(issue=>`<li>${escape(`第 ${issue.page||'?'} 页${issue.width?`（${issue.width}px）`:''}：${issue.message}`)}</li>`).join('')+'</ul>':''}</section>`);}
  $('verification-download').href = `/api/courses/${courseId}/versions/${versionId}/verification?download=1`;
}
function selectPreview() {
  if (!previewUrl) return;
  studio.showCourse();
  const url = new URL($('preview-kind').value, previewUrl).href;
  $('preview').src = url; $('preview').hidden = false;
  $('preview-empty').hidden = true;
  $('open-preview').href = url; $('open-preview').hidden = false;
}
async function selectCourse(id) {
  if(current)saveDraft();
  const request = ++selectionRequest;
  selecting = true; $('prompt').disabled = true; $('send').disabled = true; $('attach').disabled = true;
  coursePicker.setAttribute('aria-busy','true');
  teacher.render();
  try {
    const { course } = await api('courses/' + id);
    if (request !== selectionRequest) return;
    current = course; selectedVersion = null; lastMessages = ''; lastRun = '';
    if(current.run&&['failed','interrupted','limited'].includes(current.run.status))historicalRunErrors.add(runErrorKey(current.run,current.id));
    document.body.dataset.courseState='selected';coursePicker.hidden=true;
    $('prompt').value = getDraft();
    const query=new URLSearchParams(location.search);
    if(query.get('design')==='demo'){
      if(!$('prompt').value)$('prompt').value='请为《'+current.title+'》设计一个适合新手的模块化交互实验。按步骤分配到动态课件，包含操作提示、预期观察、反例和复位，保留可编辑 PPTX。';
      query.delete('design');history.replaceState(null,'',location.pathname+'?'+query);
    }
    $('agent-task').value = 'auto'; $('agent-workload').value='standard'; continuationDraft=null;
    try {
      const saved=JSON.parse(sessionStorage.getItem(draftKey()+'/resume') || 'null');
      if (saved && saved.courseId===current.id && saved.runId===current.run?.id && saved.value===$('prompt').value) {
        continuationDraft={courseId:current.id,runId:saved.runId};
        $('agent-task').value=current.run.task.id;
        $('agent-workload').value=current.run.workload || 'standard';
      }
    } catch {}
    teacher.selected();
    updateCourse(course); renderConversation(); await renderVersions(true);
  } finally {
    if (request === selectionRequest) { selecting = false;coursePicker.removeAttribute('aria-busy'); if (current) renderConversation(); else { $('prompt').disabled = true; $('send').disabled = true; $('attach').disabled = true; } }
  }
}
async function importSample(sample) {
  if (busy) return;
  busy = true;
  toast('正在导入教学示例并导出材料…');
  try { const { course } = await api('courses', { sample,subjectId:subjectTools.selected() }); updateCourse(course); await selectCourse(course.id); toast('示例已就绪。可操作演示，也可以继续提出修改要求。'); }
  catch (error) { showError(error); }
  finally { busy = false; renderConversation(); }
}
function viewMode(preview) { studio.mobilePanel(preview); }
function openCourseDialog(isRename) { rename = isRename;subjectTools.prepareCreation(rename); $('course-dialog-title').textContent = rename ? '重命名课程' : '新建课程'; $('new-title').value = rename ? current.title : ''; $('course-dialog').showModal(); $('new-title').focus(); }
async function openSettings() {
  testSequence++; $('connection-test-result').hidden = true;
  settings = await api('settings'); updateConnection();
  $('run-limits-enabled').checked=Boolean(settings.runLimitsEnabled);$('response-mode').value=settings.responseMode||'fast';updateLimitFields();
  $('base-url').value = settings.baseURL; $('model').value = settings.model;
  agentTools.configure(settings);
  for (const [id, key] of [['limit-seconds', 'maxDurationSeconds'], ['limit-steps', 'maxSteps'], ['limit-tools', 'maxToolCalls'], ['limit-failures', 'maxRepeatedFailures']]) $(id).value = settings.limits[key];
  for (const [id, key] of [['complex-seconds', 'maxDurationSeconds'], ['complex-steps', 'maxSteps'], ['complex-tools', 'maxToolCalls'], ['complex-failures', 'maxRepeatedFailures']]) $(id).value = settings.complexLimits[key];
  $('api-key').value = ''; $('clear-key').checked = false; $('settings-error').textContent = '';
  $('key-status').textContent = settings.hasApiKey ? '已配置密钥。留空可保留现有密钥。' : '尚未配置密钥。';
  $('runtime-status').textContent = settings.runtimeReady ? '备课引擎已准备完成。' : '首次使用：在项目目录终端运行 npm run setup:dsh 安装引擎，完成后重新打开此窗口。';
  $('settings-dialog').showModal();
}
$('settings-open').onclick = () => openSettings().catch(error => showError(error));
$('settings-close').onclick = () => $('settings-dialog').close();
const settingsData = () => ({ ...agentTools.settingsData(), runLimitsEnabled:$('run-limits-enabled').checked, responseMode:$('response-mode').value, baseURL: $('base-url').value, model: $('model').value.trim(), apiKey: $('api-key').value, clearApiKey: $('clear-key').checked,
  limits: { maxDurationSeconds: Number($('limit-seconds').value), maxSteps: Number($('limit-steps').value), maxToolCalls: Number($('limit-tools').value), maxRepeatedFailures: Number($('limit-failures').value) },
  complexLimits: { maxDurationSeconds: Number($('complex-seconds').value), maxSteps: Number($('complex-steps').value), maxToolCalls: Number($('complex-tools').value), maxRepeatedFailures: Number($('complex-failures').value) } });
for (const id of ['base-url', 'model', 'api-key', 'clear-key']) $(id).addEventListener('input', () => { testSequence++; $('connection-test-result').hidden = true; });
$('test-connection').onclick = async () => {
  if (!$('settings-form').reportValidity()) return;
  const sequence = ++testSequence;
  $('test-connection').disabled = true; $('test-connection').textContent = '测试中…';
  $('connection-test-result').hidden = false; $('connection-test-result').classList.remove('error-text');
  $('connection-test-result').textContent = '正在通过备课引擎连接模型，最长约 90 秒…';
  try {
    const result = await api('settings/test', settingsData());
    if (sequence === testSequence) $('connection-test-result').textContent = `连接成功，耗时 ${(result.durationMs / 1000).toFixed(1)} 秒。配置测试通过，点击保存后用于备课。`;
  } catch (error) {
    if (sequence === testSequence) { $('connection-test-result').hidden = true; $('connection-test-result').textContent = ''; showError(error, {title:'连接测试失败'}); }
  } finally { $('test-connection').disabled = false; $('test-connection').textContent = '测试连接'; }
};
$('settings-form').onsubmit = async event => {
  event.preventDefault();
  const button = event.submitter; button.disabled = true;
  try {
    settings = await api('settings', settingsData(), 'PUT');
    $('api-key').value = ''; $('settings-dialog').close(); updateConnection(); renderWorkload(); toast('模型设置已保存。');
  } catch (error) { showError(error); }
  finally { button.disabled = false; }
};
$('new-course').onclick = () => openCourseDialog(false);
$('rename-course').onclick = () => openCourseDialog(true);
$('course-close').onclick = () => $('course-dialog').close();
$('course-form').onsubmit = async event => {
  event.preventDefault(); event.submitter.disabled = true;
  try {
    const { course } = await api(rename ? 'courses/' + current.id : 'courses', { title: $('new-title').value.trim(),...(!rename?{subjectId:subjectTools.creationSubject()}:{} ) }, rename ? 'PATCH' : 'POST');
    updateCourse(course); await selectCourse(course.id); $('course-dialog').close(); viewMode(false); $('prompt').focus();
  } catch (error) { showError(error); }
  finally { event.submitter.disabled = false; }
};
$('course-list').onclick = event => { const button = event.target.closest('[data-course]'); if (button) selectCourse(button.dataset.course).catch(error => showError(error)); };
$('search').oninput = renderList;
$('course-filter').onchange = renderList;
$('sample-tcp').onclick = () => importSample('tcp');
$('sample-layers').onclick = () => importSample('layers');
$('sample-network').onclick = () => importSample('network');
$('prompt').oninput = () => { saveDraft(); if (!$('prompt').value.trim()) {teacher.clearContext(); continuationDraft=null; renderWorkload();} };
$('prompt').onkeydown = event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) { event.preventDefault(); $('composer').requestSubmit(); } };
async function previewRevision(courseId,versionId,text){
  const {revisionPlan}=await import('./revision-plan.js');
  const {source}=await api('courses/'+courseId+'/versions/'+versionId+'/source');
  let selection=[],plan=revisionPlan(source,text);
  if(current?.id!==courseId)return true;
  const modal=document.createElement('dialog');
  modal.className='error-dialog revision-dialog';
  const add=(tag,value,parent=modal)=>{const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;};
  add('h2','核对本地修改');
  add('p',text);
  const edit=add('a','打开画布，手选页面和字段');
  edit.href='/focus/lab/?'+new URLSearchParams({course:courseId,version:versionId});edit.target='_blank';edit.rel='noopener';
  const context=(h,node)=>{
    node.append(h.left);add('mark',h.original,node);node.append(' → ');add('strong',h.after,node);node.append(h.right);
  };
  if(plan.choices.length){
    add('p','找到 '+plan.choices.length+' 处，请选择修改范围');
    const first=add('button','仅首次'),all=add('button','全部 '+plan.choices.length+' 处');
    const list=add('div','');list.style.cssText='max-height:32vh;overflow:auto';
    const boxes=plan.choices.map(h=>{
      const line=add('label','',list);line.style.display='block';
      const box=add('input','',line);box.type='checkbox';box.value=h.key;
      line.append(h.label);context(h,add('p','',line));return box;
    });
    list.onchange=()=>{selection=boxes.filter(b=>b.checked).map(b=>b.value);renderPlan();};
    first.onclick=()=>{boxes.forEach((b,i)=>b.checked=i===0);list.onchange();};
    all.onclick=()=>{boxes.forEach(b=>b.checked=true);list.onchange();};
  }
  const summary=add('div','');summary.style.cssText='max-height:28vh;overflow:auto';
  const cancel=add('button','取消'),apply=add('button','保存'),model=add('button','交给 AI 处理全部要求（可能收费）');
  apply.className='revision-confirm';
  function renderPlan(){
    plan=revisionPlan(source,text,selection);summary.replaceChildren();
    add('strong','本次修改 '+plan.changes.length+' 处',summary);
    for(const change of plan.changes)add('p',change,summary);
    if(plan.details?.length===1)context(plan.details[0],add('p','',summary));
    if(plan.changes.length&&!plan.swapped){
      const order=source.slides.map((s,i)=>'第 '+(i+2)+' 页'+({quiz:'迁移题',summary:'总结'}[s.kind]||'')).filter(x=>!x.endsWith('页'));
      add('p','保持不变 · 原页序'+(order.length?'（'+order.join('、')+'）':'')+(plan.details.every(h=>h.path==='title')?'、全部正文与讲稿':'、其他未列出的内容'),summary);
    }
    if(plan.unresolved.length)add('p','需要确认 · 请核对页码、字段与次数：'+plan.unresolved.join('、'),summary);
    if(!plan.changes.length&&!plan.choices.length)add('p','无法安全定位。可取消后在画布中手选页面和字段。',summary);
    add('p','另存新版本，保留原版，不调用模型。',summary);
    apply.disabled=!plan.changes.length||plan.choices.length>0&&!selection.length;
    apply.textContent=(plan.unresolved.length||plan.transition?'仅保存已确认的 ':'保存 ')+plan.changes.length+' 处修改';
    model.disabled=!!plan.blocked||!!plan.locked;
  }
  renderPlan();
  const action=await new Promise(resolve=>{
    cancel.onclick=()=>modal.close();apply.onclick=()=>modal.close('apply');model.onclick=()=>modal.close('model');
    modal.onclose=()=>{resolve(modal.returnValue);modal.remove();};
    document.body.append(modal);modal.showModal();
  });
  if(current?.id!==courseId||current.versions.at(-1)?.id!==versionId)throw Error('项目版本已变化，请重新核对。');
  if(action==='model')return false;
  if(action!=='apply')return true;
  const {course}=await api('courses/'+courseId+'/canvas',{revision:{text,selection},course:plan.course,baseVersion:versionId,fromVersion:versionId,note:'本地修改 · '+plan.changes.length+' 项 · 模型请求 0 次'});
  if(current?.id===courseId){
    updateCourse(course);
    $('prompt').value=[...plan.unresolved,plan.transition?'请只同步修改调序后的讲稿衔接，核对第 '+plan.contextPages.join(' 页、第 ')+' 页。保留正文、页序和时长，答案仅教师可见。':''].filter(Boolean).join('\n');
    saveDraft();renderConversation();await renderVersions(true);
    const previous=document.createElement('details');
    previous.id='saved-revision';
    add('summary','已保存 '+plan.changes.length+' 处修改 · 查看原指令、对比或恢复',previous);
    add('p',text,previous);
    for(const [label,action] of [['对比上一版','compare'],['恢复为新版本','restore']]){
      const link=add('a',label,previous);link.target='_blank';link.rel='noopener';
      link.href='/focus/lab/?'+new URLSearchParams({course:courseId,version:versionId,action});
    }
    $('saved-revision')?.remove();$('composer').after(previous);
    toast(plan.transition?'已保存本地改动。讲稿衔接要求已放入输入框，核对后再发送。':'已另存为新版本，修改 '+plan.changes.length+' 处，'+(plan.swapped?'页序已调整。':'页序未变。'));
  }
  return true;
}
$('composer').onsubmit = async event => {
  event.preventDefault();
  const text = $('prompt').value.trim();
  if (!text || busy || selecting || current?.archived || current?.run?.status === 'running') return;
  const originatingId = current?.id;
  const expectedRunId = current?.run?.id || null;
  const task = $('agent-task').value;
  const workload = $('agent-workload').value;
  const resumeRunId = continuationDraft && continuationDraft.courseId === originatingId ? continuationDraft.runId : null;
  const contextVersionId = teacher.context();
  const originalDraft = $('prompt').value;
  busy = true; $('send').disabled = true;
  try {
    if(originatingId&&!resumeRunId&&!contextVersionId&&selectedVersion&&
       ['auto','revise'].includes(task)&&/交换|调换|互换|改为|替换为|改成|换成/.test(text)){
      if(selectedVersion!==current.versions.at(-1)?.id)throw Error('正在查看历史版本，请先选择最新版，再核对修改。');
      if(await previewRevision(originatingId,selectedVersion,text))return;
    }
    settings = await api('settings'); updateConnection();
    let targetId = originatingId;
    if (!targetId) {
      const { course } = await api('courses', { title: text.slice(0, 28) });
      targetId = course.id; updateCourse(course);
      if (!current) { await selectCourse(targetId); $('prompt').value = originalDraft; }
    }
    const { course } = await api(`courses/${targetId}/messages`, { text, task, workload, expectedRunId, ...(resumeRunId ? {resumeRunId} : {}), ...(contextVersionId ? { contextVersionId } : {}) });
    try { if (localStorage.getItem(draftKey(originatingId || 'new')) === originalDraft) localStorage.removeItem(draftKey(originatingId || 'new')); } catch {}
    if (current?.id === targetId && $('prompt').value === originalDraft) { $('prompt').value = ''; continuationDraft=null; saveDraft(); teacher.clearContext(); }
    updateCourse(course); renderConversation();
  } catch (error) { showError(error); }
  finally { busy = false; renderConversation(); if (!current) $('send').disabled = false; }
};
$('cancel-run').onclick = async () => { try { await api(`courses/${current.id}/cancel`, {}); toast('正在停止任务…'); } catch (error) { showError(error); } };
$('preview-recovered').onclick = async () => {
  if (!current?.run?.recoveredVersionId) return;
  selectedVersion = current.run.recoveredVersionId;
  $('version').value = selectedVersion;
  try { await loadPreview(); viewMode(true); } catch (error) { showError(error); }
};
$('continue-stage').onclick = () => draftContinuation(false);
$('repair-stage').onclick = () => draftContinuation(true);
function draftContinuation(repair) {
  if (!current || selecting || busy || current.archived || current.run?.status === 'running') return;
  if ($('prompt').value.trim()) {toast('输入框已有草稿，请先保存或清空，再起草阶段续作。');return;}
  continuationDraft = {courseId:current.id,runId:current.run.id};
  $('agent-task').value=current.run.task.id; $('agent-workload').value=current.run.workload || 'standard';
  $('prompt').value=repair ? '请只修复上阶段失败的部分。先核对已保存文件和失败原因，保留其他页面、图解和讲稿，不扩展内容。' : '请从上阶段保存的成果继续，只补齐待办和必要检查，不重头生成。由工作台自动导出，浏览器验收通过“验收本版”执行。';
  const targetIndex=current.versions.findIndex(v=>v.id===current.run.recoveredVersionId);
  if(targetIndex>=0)$('prompt').value+=' 以 V'+(targetIndex+1)+' 为基准。';
  if(!repair&&current.run.checkpoint?.remaining?.length)$('prompt').value+=' 仅处理以下事项：'+current.run.checkpoint.remaining.join('、');
  else if(!repair&&current.run.status==='limited'){
    const version=current.versions.find(v=>v.id===current.run.recoveredVersionId);
    const pages=[...new Set((version?.warnings||[]).map(w=>w.page).filter(Number.isInteger))];
    $('prompt').value+=pages.length?' 只核对第 '+pages.join(' 页、第 ')+' 页的静态检查提示，保留其他页面。':
      version?' 仅复核当前版本的教学内容并列出问题，不修改文件。':' 只恢复上一轮尚未完成的课件内容，不增加新任务。';
  }
  teacher.clearContext(); saveDraft(); renderWorkload(); $('prompt').focus();
};
$('recover-source').onclick = async () => {
  if (!current || busy || selecting || current.run?.status === 'running') return;
  const courseId = current.id;
  busy = true; renderConversation();
  try {
    const { course } = await api(`courses/${courseId}/recover`, {});
    updateCourse(course);
    if (current?.id === courseId) { renderConversation(); await renderVersions(true); }
    toast(course.recovery.message);
  } catch (error) { showError(error); }
  finally { busy = false; renderConversation(); }
};
$('version').onchange = async () => { selectedVersion = $('version').value; try { await loadPreview(); } catch (error) { showError(error); } };
$('preview-kind').onchange = selectPreview;
$('verify-version').onclick = () => runVerification({});
async function runVerification(options) {
  if (!current || !selectedVersion || $('verify-version').disabled) return;
  const courseId = current.id, versionId = selectedVersion;
  $('verify-version').disabled = true;
  try {
    const { verification } = await api(`courses/${courseId}/versions/${versionId}/verify`, options);
    if (courseId !== current?.id || versionId !== selectedVersion) return;
    const version = current.versions.find(item => item.id === versionId);
    version.verification = verification;
    renderVerification({ verification }, courseId, versionId); verificationKey = '';
  } catch (error) { showError(error); if (courseId === current?.id && versionId === selectedVersion) $('verify-version').disabled = false; }
};
$('show-chat').onclick = () => viewMode(false); $('show-preview').onclick = () => viewMode(true);
$('attach').onclick = () => { if (!current) { toast('请先新建课程，再添加参考资料。'); return; } $('reference-file').click(); };
$('reference-file').onchange = async event => {
  const file = event.target.files[0]; if (!file) return;
  const targetId = current?.id;
  if (!targetId) return;
  try {
    const payload = await filePayload(file);
    if (/\.(png|jpe?g|webp)$/i.test(file.name)) {
      const caption = window.prompt('图片的教学用途或说明（没有视觉模型时将依据这段文字，不会声称识别图片）：', '');
      if (caption === null) return;
      payload.caption = caption;
    }
    const { course } = await api(`courses/${targetId}/references`, payload); updateCourse(course); renderConversation(); toast('参考资料已添加。文档按提取文字读取，图片是否可识别取决于本轮模型能力。');
  } catch (error) { showError(error); } finally { event.target.value = ''; }
};
async function refresh() {
  if (polling || busy || document.hidden) return;
  polling = true;
  const request = selectionRequest;
  try {
    const currentId = current?.id;
    const result = await loadCourseList(currentId);
    if (request !== selectionRequest || currentId !== current?.id) return;
    courses = result.courses; renderList(); updateConnection();
    const updated = result.currentCourse;
    if (updated && updated.id === currentId) {
      const newer = updated.versions.at(-1)?.id !== current.versions.at(-1)?.id;
      current = updated; renderConversation(); await renderVersions(newer);
    }
    connectionFailed = false;
  } catch (error) { $('connection').textContent = '服务连接中断'; $('connection').classList.remove('ready'); if (!connectionFailed) { connectionFailed = true; showError(error, {title:'服务连接中断'}); } }
  finally { polling = false; }
}
let progressTimer,progressPending=false,eventStream;
function queueProgress(){
  progressPending=true;
  if(progressTimer)return;
  progressTimer=setTimeout(async()=>{progressTimer=null;if(!progressPending||document.hidden)return;if(polling||busy){queueProgress();return;}progressPending=false;await refresh();if(progressPending)queueProgress();},100);
}
async function init() {
  try {
    [settings, { courses }] = await Promise.all([api('settings'), loadCourseList(), subjectTools.load()]); updateConnection(); renderList();
    try{localStorage.removeItem('workshop-current');}catch{}
    teacher.render();agentTools.render();
    $('prompt').disabled=true;$('send').disabled=true;$('attach').disabled=true;
    viewMode(false);
    if (location.hash === '#explore') studio.showScene();
    const target = new URLSearchParams(location.search);
    const id = target.get('course');
    if(target.get('design')==='demo'&&!id)openCourseDialog(false);
    if (id && courses.some(course => course.id === id)) {
      await selectCourse(id);
      if (current?.id === id) {
        const version = target.get('version');
        if (version && version !== selectedVersion) {
          if (!current.versions.some(v => v.id === version)) throw Error('所选版本不可用，请重新选择。');
          selectedVersion = version;
          $('version').value = version;
          await loadPreview();
        }
        if (target.get('classroom') === '1') $('enter-classroom')?.click();
        if(target.get('fromCanvas')==='1'){
          const key='canvas-ai-'+id;
          const handoff=JSON.parse(sessionStorage.getItem(key)||'null');
          if(handoff&&['plan','generate','revise'].includes(handoff.task)){
            $('agent-task').value=handoff.task;
            $('prompt').value=handoff.prompt;saveDraft();sessionStorage.removeItem(key);
            $('prompt').focus();
          }
        }
      }
    }
    if(target.get('panel')==='models')$('settings-open').click();
    if(target.get('panel')==='knowledge')$('agent-center-open').click();
    renderWorkload();
  } catch (error) { showError(error); }
  if(typeof EventSource!=='undefined'){
    eventStream=new EventSource('/api/events');
    eventStream.addEventListener('progress',queueProgress);
    eventStream.onopen=queueProgress;
  }
  setInterval(refresh, eventStream?8000:1500);
  setInterval(()=>{if(!document.hidden && current?.run?.status==='running') renderConversation();},1000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)queueProgress();});
  window.addEventListener('pagehide',()=>{eventStream?.close();clearTimeout(progressTimer);},{once:true});
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
}
init();
export const workbench = {
  get course(){return current;},
  get selectedVersion(){return selectedVersion;},
  get preview(){return {url:previewUrl,courseId:previewCourseId,versionId:previewVersionId};},
  api,selectCourse,updateCourse,renderConversation,renderVersions,showError,importSample
};
