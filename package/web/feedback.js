const storageKey = 'workshop-seen-errors-v1';

export function createErrorDialog() {
  const dialog = document.getElementById('error-dialog');
  const queue = [];
  let seen = [];
  try { const saved = JSON.parse(sessionStorage.getItem(storageKey)); if (Array.isArray(saved)) seen = saved.filter(value => typeof value === 'string').slice(-60); } catch {}
  function displayNext() {
    if (dialog.open || !queue.length) return;
    const {message, title, detail, key, actions} = queue.shift();
    document.getElementById('error-title').textContent = title;
    document.getElementById('error-message').textContent = message;
    const details = document.getElementById('run-error');
    details.hidden = !detail; details.open = false;
    document.getElementById('run-error-detail').textContent = detail;
    dialog.querySelectorAll('[data-run-action]').forEach(el=>el.remove());
    for(const [label,fn] of actions){
      const b=document.createElement('button');b.type='button';b.className='secondary';b.dataset.runAction='';b.textContent=label;
      b.onclick=()=>{dialog.close();fn();};document.getElementById('error-confirm').before(b);
    }
    dialog.showModal();
    if (key) {
      seen = [...seen, key].slice(-60);
      try { sessionStorage.setItem(storageKey, JSON.stringify(seen)); } catch {}
    }
  }
  for (const id of ['error-close', 'error-confirm']) document.getElementById(id).onclick = () => dialog.close();
  dialog.addEventListener('close', () => queueMicrotask(displayNext));
  let validating = false;
  document.addEventListener('invalid', event => {
    event.preventDefault();
    if (validating) return;
    validating = true;
    const field = event.target;
    const label = field.labels?.[0]?.textContent.trim() || '输入内容';
    queueMicrotask(() => { validating = false; showError(`${label}：${field.validationMessage}`, {title:'请检查输入'}); });
  }, true);
  function showError(error, {title = '操作失败', detail = '', key, actions=[]} = {}) {
    if (key && (seen.includes(key) || queue.some(item => item.key === key))) return;
    const message = typeof error === 'string' ? error : error?.message || '操作未完成，请重试。';
    queue.push({message, title, detail, key, actions});
    displayNext();
  }
  return showError;
}
