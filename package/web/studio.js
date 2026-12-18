import { chapters, objects, layerObjects, networkTrace, layerSizes } from './studio-model.js';
import { createSpatialScene } from './studio-scene.js';

export function createStudio({ $, current, toast }) {
  let chapter = 'boundary', scenario = 'web-db', step = 0, expanded = false, selected = 'gateway';
  let activeView = 'scene', hasCourse = false, scene = null, timer = null, allowDatabase = false;
  let focus = false, focusPrevious = false;
  const stage = $('spatial-stage');
  function stop() { clearInterval(timer); timer = null; $('studio-play').textContent = '播放过程'; $('studio-play').setAttribute('aria-pressed', 'false'); }
  function fallback(message = '当前设备未能启动 3D，已切换到可操作的教学关系图。') {
    scene?.setActive(false);
    stage.dataset.renderer = 'fallback'; $('studio-fallback').hidden = false;
    $('studio-canvas').hidden = true; $('renderer-note').textContent = message;
    $('studio-reset-view').disabled = true; $('studio-top-view').disabled = true;
    render();
  }
  function state() {
    let trace = [], sizes = null, error = null;
    if (chapter === 'boundary') trace = networkTrace(scenario, allowDatabase);
    else {
      try { sizes = layerSizes(Number($('payload-bytes').value)); if ($('payload-bytes').value === '') throw new Error('请输入 0–1460 之间的整数字节数。'); }
      catch (reason) { error = reason.message; }
      trace = layerObjects.map((layer, i) => ({ node: layer.id, action: i === 3 ? 'delivered' : 'layer', text: layer.detail }));
    }
    step = Math.min(step, trace.length - 1);
    return { chapter, expanded, selected, trace, sizes, error, event: trace[step], step };
  }
  function render() {
    const value = state(), layerMode = chapter === 'layers';
    stage.dataset.chapter = chapter; stage.dataset.step = String(step); stage.dataset.expanded = String(expanded);
    $('studio-chapter-title').textContent = layerMode ? '一段数据，如何穿过协议栈？' : '一次访问，如何穿过网络边界？';
    $('studio-chapter-description').textContent = chapters.find(item => item.id === chapter).subtitle;
    $('network-parameters').hidden = layerMode; $('layer-parameters').hidden = !layerMode;
    for (const button of document.querySelectorAll('button[data-chapter]')) { const on = button.dataset.chapter === chapter; button.setAttribute('aria-selected', String(on)); button.classList.toggle('active', on); }
    $('studio-expand').textContent = expanded ? '合拢结构' : '展开结构'; $('studio-expand').setAttribute('aria-pressed', String(expanded));
    $('studio-previous').disabled = step === 0 || Boolean(value.error);
    $('studio-next').disabled = step === value.trace.length - 1 || Boolean(value.error);
    $('studio-play').disabled = Boolean(value.error);
    $('process-step').textContent = `${step + 1} / ${value.trace.length}`;
    $('process-range').max = String(value.trace.length - 1); $('process-range').value = String(step); $('process-range').disabled = Boolean(value.error);
    $('process-result').textContent = value.error || (layerMode ? `应用数据 ${value.sizes.payload} B → TCP ${value.sizes.tcp} B → IPv4 ${value.sizes.ip} B → 以太网帧 ${value.sizes.frame} B${value.sizes.padding ? `（含 ${value.sizes.padding} B 填充）` : ''}` : value.event.text);
    $('process-result').dataset.state = value.error ? 'invalid' : value.event.action;
    $('payload-bytes').setAttribute('aria-invalid', String(Boolean(value.error)));
    const options = layerMode ? layerObjects : objects;
    if (!options.some(object => object.id === selected)) selected = options[0].id;
    const selector = $('object-select');
    const signature = options.map(object => object.id).join(',');
    if (selector.dataset.signature !== signature) { selector.replaceChildren(...options.map(object => new Option(object.label, object.id))); selector.dataset.signature = signature; }
    selector.value = selected;
    const object = options.find(item => item.id === selected);
    $('object-title').textContent = object.label; $('object-description').textContent = object.detail;
    $('object-zone').textContent = layerMode ? `第 ${options.indexOf(object) + 1} 层` : object.zone;
    $('studio-step-label').textContent = layerMode ? layerObjects[step].label : value.event.action === 'denied' ? '策略拦截' : value.event.action === 'delivered' ? '到达目标' : value.event.action === 'allowed' ? '策略放行' : '发起请求';
    const fallbackList = $('fallback-objects');
    fallbackList.replaceChildren(...options.map(item => {
      const button = document.createElement('button'); button.textContent = item.label;
      button.className = item.id === selected ? 'active' : ''; button.setAttribute('aria-pressed', String(item.id === selected));
      button.onclick = () => { selected = item.id; render(); }; return button;
    }));
    if (value.error) stop();
    if (stage.dataset.renderer === 'webgl') scene?.update({ ...value, selected });
  }
  function setChapter(id) {
    stop(); chapter = id; step = 0; expanded = false; selected = id === 'boundary' ? 'gateway' : 'application'; render(); scene?.resetView();
  }
  for (const button of document.querySelectorAll('button[data-chapter]')) button.onclick = () => setChapter(button.dataset.chapter);
  for (const list of document.querySelectorAll('.chapter-tabs,.studio-view-tabs')) list.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = [...list.querySelectorAll('[role=tab]')].filter(tab => !tab.disabled);
    const index = tabs.indexOf(document.activeElement); if (index < 0) return;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    event.preventDefault(); tabs[next].focus(); tabs[next].click();
  });
  $('object-select').onchange = event => { selected = event.target.value; render(); };
  $('studio-scenario').onchange = event => { stop(); scenario = event.target.value; step = 0; render(); };
  $('allow-database').onchange = event => { stop(); allowDatabase = event.target.checked; step = 0; render(); };
  $('payload-bytes').oninput = () => { stop(); render(); };
  $('studio-previous').onclick = () => { stop(); step = Math.max(0, step - 1); render(); };
  $('studio-next').onclick = () => { stop(); step++; render(); };
  $('process-range').oninput = event => { stop(); step = Number(event.target.value); render(); };
  $('studio-expand').onclick = () => { expanded = !expanded; render(); };
  $('studio-reset-view').onclick = () => scene?.resetView();
  $('studio-top-view').onclick = () => scene?.resetView('top');
  $('studio-reset').onclick = () => {
    stop(); step = 0; expanded = false; scenario = 'web-db'; selected = chapter === 'boundary' ? 'gateway' : 'application';
    allowDatabase = false; $('allow-database').checked = false; $('studio-scenario').value = scenario; $('payload-bytes').value = '100'; render(); scene?.resetView();
  };
  $('studio-play').onclick = () => {
    if (timer) { stop(); return; }
    if (step >= state().trace.length - 1) step = 0;
    render(); $('studio-play').textContent = '暂停播放'; $('studio-play').setAttribute('aria-pressed', 'true');
    timer = setInterval(() => { step++; render(); if (step >= state().trace.length - 1) stop(); }, 1200);
  };
  function showView(view) {
    if (view === 'course' && !hasCourse) { toast('先选择或生成一版课程材料，也可以先体验立体探索。'); return; }
    activeView = view; stop();
    $('workspace-title').textContent = view === 'scene' ? '网络安全立体课堂' : current()?.title || '课程材料';
    document.body.dataset.studioView = view;
    $('view-scene').setAttribute('aria-selected', String(view === 'scene')); $('view-course').setAttribute('aria-selected', String(view === 'course'));
    $('scene-workspace').hidden = view !== 'scene';
    $('course-workspace').hidden = view !== 'course';
    scene?.setActive(view === 'scene' && !document.hidden && stage.dataset.renderer === 'webgl');
  }
  $('view-scene').onclick = () => showView('scene'); $('view-course').onclick = () => showView('course');
  function setChat(open) {
    if (matchMedia('(max-width: 760px)').matches) document.body.classList.toggle('preview-mode', !open);
    document.body.classList.toggle('chat-collapsed', !open);
    $('toggle-chat').setAttribute('aria-expanded', String(open));
    $('toggle-chat').setAttribute('aria-label', open ? '收起备课' : '展开备课');
    $('toggle-chat').querySelector('span').textContent = open ? '收起备课' : '展开备课';
  }
  function mobilePanel(preview) {
    document.body.classList.toggle('preview-mode', preview);
    $('show-chat').classList.toggle('selected', !preview); $('show-preview').classList.toggle('selected', preview);
    if (!preview) setChat(true);
  }
  $('toggle-chat').onclick = () => {
    if (focus) { focus = false; document.body.classList.remove('studio-focused'); $('focus-studio').setAttribute('aria-pressed', 'false'); $('focus-studio').setAttribute('aria-label', '课堂专注'); $('focus-studio').querySelector('span').textContent = '课堂专注'; setChat(true); }
    else setChat(document.body.classList.contains('chat-collapsed'));
  };
  $('focus-studio').onclick = () => {
    focus = !focus;
    if (focus) { focusPrevious = document.body.classList.contains('chat-collapsed'); setChat(false); }
    else setChat(!focusPrevious);
    document.body.classList.toggle('studio-focused', focus); $('focus-studio').setAttribute('aria-pressed', String(focus));
    $('focus-studio').querySelector('span').textContent = focus ? '退出专注' : '课堂专注';
    $('focus-studio').setAttribute('aria-label', focus ? '退出专注' : '课堂专注');
  };
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && focus && !document.querySelector('dialog[open]')) $('focus-studio').click(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); scene?.setActive(!document.hidden && activeView === 'scene' && stage.dataset.renderer === 'webgl'); });
  window.addEventListener('pagehide', () => { stop(); scene?.dispose(); });
  render(); showView('scene');
  $('toggle-chat').setAttribute('aria-label', '收起备课'); $('focus-studio').setAttribute('aria-label', '课堂专注');
  if (matchMedia('(max-width: 760px)').matches) {
    document.body.classList.add('preview-mode'); $('show-preview').classList.add('selected'); $('show-chat').classList.remove('selected');
  }
  try {
    scene = createSpatialScene($('studio-canvas'), { select: id => { selected = id; render(); }, cameraChanged: value => stage.dataset.camera = value, unavailable: fallback });
    stage.dataset.renderer = 'webgl'; $('renderer-note').textContent = '拖动旋转 · 滚轮缩放 · 点击对象观察'; render();
  } catch { fallback(); }
  return {
    showScene: () => showView('scene'),
    mobilePanel,
    showCourse: () => { hasCourse = true; showView('course'); },
    updateCourse() { $('workspace-title').textContent = activeView === 'scene' ? '网络安全立体课堂' : current()?.title || '课程材料'; },
    clearCourse() { hasCourse = false; $('view-course').disabled = true; showView('scene'); },
    ready() { hasCourse = true; $('view-course').disabled = false; }
  };
}
