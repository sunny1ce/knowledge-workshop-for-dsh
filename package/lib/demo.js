import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { escapeHtml as e, pageDocument } from './html.js';
import { demoHref } from './demo-path.js';

const require = createRequire(import.meta.url);

export async function renderDemo(course, css) {
  const shaDemos = course.demos.filter(demo => demo.type === 'sha256');
  if (shaDemos.length === 0) {
    const links = course.demos.map(demo =>
      `<li><a href="${demoHref(demo)}">${e(demo.title)}</a><p>${e(demo.expectedResult)}</p></li>`).join('');
    return pageDocument(course.title + ' · 教学演示', css,
      `<main><nav class="topline"><a href="index.html">返回课程材料</a></nav>
      <header><h1>${e(course.title)} · 教学演示</h1></header><ul>${links}</ul></main>`);
  }
  const hashLibrary = await readFile(require.resolve('js-sha256/build/sha256.min.js'), 'utf8');
  const client = await readFile(new URL('../assets/demo-client.js', import.meta.url), 'utf8');
  const data = JSON.stringify(shaDemos).replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const options = shaDemos.map(demo => `<option value="${e(demo.id)}">${e(demo.title)}</option>`).join('');
  const body = `<main>
    <nav class="topline"><a href="index.html">返回课程材料</a><label>选择演示 <select id="demo-select">${options}</select></label></nav>
    ${course.demos.some(demo => demo.type === 'html') ? `<nav aria-label="其他课堂演示"><ul>${course.demos.filter(demo => demo.type === 'html').map(demo => `<li><a href="${demoHref(demo)}">${e(demo.title)}</a></li>`).join('')}</ul></nav>` : ''}
    <header><p class="muted">${e(course.title)}</p><h1 id="demo-title"></h1>
      <p>改动文本，观察 SHA-256 摘要的变化，再与固定的参考值比较。</p></header>
    <section class="experiment" aria-label="SHA-256 文本校验实验">
      <div class="pane"><label for="original">原始文本</label><textarea id="original" readonly></textarea>
        <p class="hash-label">可信参考摘要（由原始样例计算）</p><div id="reference-hash" class="hash"></div></div>
      <div class="pane"><label for="editor">当前文本 · 可以直接编辑</label><textarea id="editor" spellcheck="false"></textarea>
        <p class="hash-label">当前 SHA-256（高亮与参考值不同的位置）</p><div id="current-hash" class="hash"></div></div>
    </section>
    <div class="actions"><button id="modify">载入修改样例</button><button id="reset" class="secondary">复位</button></div>
    <div id="status" class="status" role="status" aria-live="polite"></div>
    <section class="guide"><div><h2>课堂操作</h2><ol id="steps"></ol></div>
      <div><h2>预期观察</h2><p id="expected"></p><h2>讲解要点</h2><p id="explanation"></p></div></section>
    <footer>本实验对输入框显示的 UTF-8 文本计算摘要，换行统一为 LF。真实文件应按原始字节校验。计算全部在浏览器本地完成。</footer>
  </main>`;
  return pageDocument(course.title + ' · 教学演示', css, body,
    `<script id="demo-data" type="application/json">${data}</script><script>${hashLibrary}</script><script>${client}</script>`);
}
