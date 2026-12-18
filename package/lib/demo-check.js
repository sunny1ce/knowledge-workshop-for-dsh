import { parse } from 'parse5';
import { Script } from 'node:vm';
import postcss from 'postcss';
import valueParser from 'postcss-value-parser';
import { posix } from 'node:path';

export function htmlNodes(html) {
  const document = parse(html, { sourceCodeLocationInfo: true });
  const nodes = [];
  function visit(node) {
    nodes.push(node);
    for (const child of node.childNodes || []) visit(child);
    if (node.content) visit(node.content);
  }
  visit(document);
  return nodes;
}

export function isCompleteHtml(html) {
  return htmlNodes(html).some(node =>
    node.tagName === 'html' && node.sourceCodeLocation?.startTag && node.sourceCodeLocation?.endTag);
}

const attributes = node => Object.fromEntries((node.attrs || []).map(attr => [attr.name, attr.value]));
const contents = node => (node.childNodes || []).map(child => child.value || '').join('');
const classicTypes = new Set(['', 'text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript']);
const origin = 'https://workshop.invalid/demos/current/';
const demoRoot = new URL(origin).pathname;

function decodeCss(value) {
  // CSS Syntax escape rules, including a single optional whitespace after hex.
  return value.replace(/\\(?:([0-9a-f]{1,6})(?:\r\n|[ \n\r\t\f])?|(\r\n|[\n\r\f])|([\s\S]))/gi,
    (match, hex, newline, character) => {
      if (newline) return '';
      if (!hex) return character;
      const code = Number.parseInt(hex, 16);
      return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)
        ? '\uFFFD' : String.fromCodePoint(code);
    });
}

function inspectDemo(demo) {
  const issues = [];
  const files = new Map((demo.resources || []).filter(item => item.base64 !== undefined)
    .map(item => [item.path, Buffer.from(item.base64, 'base64')]));
  const add = (severity, code, path, message) => issues.push({ demoId: demo.id, severity, code, path, message });
  const unresolved = (demo.resources || []).filter(item => item.file !== undefined);
  for (const item of unresolved) add('error', 'unloaded-resource', item.path, `资源 ${item.path} 尚未加载，请通过 loadCourse 读取课程。`);
  if (demo.htmlFile !== undefined) {
    add('error', 'unloaded-html', 'index.html', 'HTML 尚未加载，请通过 loadCourse 读取课程。');
    return issues;
  }

  function reference(raw, from, base) {
    if (!raw?.trim() || raw.startsWith('#') || /^(data|blob):/i.test(raw)) return;
    let url;
    try {
      url = new URL(raw, base || new URL(from, origin));
    } catch {
      add('error', 'invalid-resource', from, `资源地址无法解析：${raw}`);
      return;
    }
    if (url.origin !== new URL(origin).origin) {
      add('warning', 'remote-resource', from, `资源需要额外运行环境或联网：${raw}`);
      return;
    }
    if (!url.pathname.startsWith(demoRoot)) {
      add('error', 'resource-outside-demo', from, `资源引用超出 Demo 目录：${raw}。请使用与 resources.path 对应的相对地址。`);
      return;
    }
    let path;
    try {
      path = decodeURIComponent(url.pathname.slice(demoRoot.length));
    } catch {
      add('error', 'invalid-resource', from, `资源路径编码有误：${raw}`);
      return;
    }
    if (path === 'index.html' || files.has(path)) return path;
    add('error', 'missing-resource', from, `缺少资源 ${raw}（解析为 ${path}），请加入演示的 resources。`);
    return path;
  }

  function script(source, path, type = '') {
    if (type === 'module') {
      add('warning', 'module-runtime', path, 'ES 模块的导入与执行需要浏览器验收，直接 file:// 打开可能受限制。');
    } else if (classicTypes.has(type.toLowerCase().trim())) {
      try {
        new Script(source, { filename: path });
      } catch (error) {
        add('error', 'script-syntax', path, `脚本语法错误：${error.message}`);
      }
    }
  }

  function cssValue(value, from, base) {
    valueParser(value).walk(node => {
      if (node.type !== 'function' || node.value.toLowerCase() !== 'url') return;
      const value = valueParser.stringify(node.nodes).trim().replace(/^(['"])([\s\S]*)\1$/, '$2');
      reference(decodeCss(value), from, base);
      return false;
    });
  }

  function css(source, path, base) {
    try {
      const tree = postcss.parse(source, { from: path });
      tree.walkDecls(declaration => cssValue(declaration.value, path, base));
      tree.walkAtRules('import', rule => {
        const first = valueParser(rule.params).nodes.find(node => node.type !== 'space' && node.type !== 'comment');
        if (first?.type === 'string') reference(decodeCss(first.value), path, base);
        else cssValue(rule.params, path, base);
      });
    } catch (error) {
      add('error', 'css-syntax', path, `样式语法错误：${error.reason || error.message}`);
    }
  }

  const scriptsChecked = new Set();
  function html(source, path) {
    const nodes = htmlNodes(source);
    let base;
    const baseNode = nodes.find(node => node.tagName === 'base' && attributes(node).href);
    if (baseNode) {
      try { base = new URL(attributes(baseNode).href, new URL(path, origin)); }
      catch { add('error', 'invalid-base', path, 'base 标签的 href 无法解析。'); }
    }
    for (const node of nodes) {
      const attrs = attributes(node);
      if (node.tagName === 'script') {
        const type = (attrs.type || '').trim().toLowerCase();
        if (attrs.src) {
          const file = reference(attrs.src, path, base);
          if (file && files.has(file)) {
            scriptsChecked.add(file);
            script(files.get(file).toString('utf8'), file, type);
          }
        } else {
          script(contents(node), `${path}:script@${node.sourceCodeLocation?.startLine || '?'}`, type);
        }
      } else if (['img', 'audio', 'video', 'source', 'track', 'iframe', 'embed', 'input'].includes(node.tagName)) {
        reference(attrs.src, path, base);
      }
      if (node.tagName === 'video') reference(attrs.poster, path, base);
      if (node.tagName === 'object') reference(attrs.data, path, base);
      if (node.tagName === 'link' && /\b(stylesheet|icon|preload|modulepreload)\b/i.test(attrs.rel || '')) {
        reference(attrs.href, path, base);
      }
      if (['image', 'use'].includes(node.tagName)) reference(attrs.href, path, base);
      if (attrs.srcset) add('warning', 'srcset-runtime', path, '响应式图片 srcset 的候选地址需要浏览器检查。');
      if (node.tagName === 'style') css(contents(node), path, base);
      if (attrs.style) css(`element{${attrs.style}}`, path, base);
      for (const [attribute, value] of Object.entries(attrs)) {
        if (attribute.startsWith('on')) script(`function handler(event){\n${value}\n}`, `${path}:${attribute}`);
      }
    }
  }

  html(demo.html, 'index.html');
  for (const [path, buffer] of files) {
    const extension = posix.extname(path).toLowerCase();
    if (extension === '.css') css(buffer.toString('utf8'), path);
    if (extension === '.html' || extension === '.htm') html(buffer.toString('utf8'), path);
  }
  for (const [path, buffer] of files) {
    if (scriptsChecked.has(path)) continue;
    if (posix.extname(path).toLowerCase() === '.js') {
      // A JavaScript file can be imported by a module; its execution mode is unknown here.
      add('warning', 'script-runtime', path, '资源脚本未由 script 标签直接引用，其动态加载或模块用途需要浏览器检查。');
    }
  }
  const seen = new Set();
  return issues.filter(issue => {
    const key = JSON.stringify(issue);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Parse and compile only. Never execute teacher or generated code. */
export function checkCourse(course) {
  const demos = course.demos.map(demo => ({
    id: demo.id, issues: demo.type === 'html' ? inspectDemo(demo) : []
  }));
  const used = new Set([...course.slides.flatMap(s=>s.blocks?.map(b=>b.moduleId)||[]),...course.demos.flatMap(d=>d.modules||[])]);
  for (const m of course.modules||[]) {
    const issues = m.source ? inspectDemo({...m.source,id:m.id,type:'html'}) : [];
    if (!used.has(m.id)) issues.push({severity:'warning',code:'unused-module',demoId:m.id,path:'modules',message:'未使用的模块 '+m.title});
    demos.push({id:m.id,issues});
  }
  const issues = demos.flatMap(demo => demo.issues);
  const errors = issues.filter(issue => issue.severity === 'error');
  const warnings = issues.filter(issue => issue.severity === 'warning');
  return { ok: errors.length === 0, errors, warnings, demos };
}
