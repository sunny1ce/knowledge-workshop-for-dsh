(() => {
  'use strict';
  const demos = JSON.parse(document.getElementById('demo-data').textContent);
  const byId = id => document.getElementById(id);
  const select = byId('demo-select');
  const editor = byId('editor');
  const original = byId('original');
  let current;
  let reference;
  // Textareas use LF line endings. Hash the displayed UTF-8 text consistently.
  const textForDisplay = text => text.replace(/\r\n?/g, '\n');

  function update() {
    const digest = sha256(editor.value);
    const match = digest === reference;
    byId('current-hash').replaceChildren(...Array.from(digest, (character, index) => {
      const span = document.createElement('span');
      span.textContent = character;
      if (character !== reference[index]) span.className = 'different';
      return span;
    }));
    const status = byId('status');
    status.dataset.match = String(match);
    status.textContent = match
      ? '匹配参考值。当前文本与本实验的原始样例摘要一致。'
      : '与参考值不匹配。检查刚才对文本做了哪些改动。';
  }

  function load(id) {
    current = demos.find(demo => demo.id === id) || demos[0];
    select.value = current.id;
    byId('demo-title').textContent = current.title;
    original.value = textForDisplay(current.originalText);
    editor.value = original.value;
    reference = sha256(original.value);
    byId('reference-hash').textContent = reference;
    byId('steps').replaceChildren(...current.steps.map(step => {
      const item = document.createElement('li');
      item.textContent = step;
      return item;
    }));
    byId('expected').textContent = current.expectedResult;
    byId('explanation').textContent = current.explanation;
    update();
  }

  byId('modify').addEventListener('click', () => {
    editor.value = textForDisplay(current.modifiedText);
    update();
  });
  byId('reset').addEventListener('click', () => {
    editor.value = original.value;
    update();
  });
  editor.addEventListener('input', update);
  select.addEventListener('change', () => {
    location.hash = select.value;
    load(select.value);
  });
  window.addEventListener('hashchange', () => load(location.hash.slice(1)));
  load(location.hash.slice(1));
})();
