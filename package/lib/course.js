import { readFile } from 'node:fs/promises';
import Ajv from 'ajv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCompleteHtml } from './demo-check.js';
import postcss from 'postcss';
import {visualFitIssues} from './slide-fit.js';
import {validateGraph} from './slide-graph.js';
import {validateMatrix} from './slide-matrix.js';
import {validateModules,loadModules} from './module-contract.js';

const schema = JSON.parse(await readFile(new URL('../schemas/course.schema.json', import.meta.url), 'utf8'));
const checkSchema = new Ajv({ allErrors: true, allowUnionTypes:true }).compile(schema);

function validateText(value, path = '') {
  // Demo source is saved as HTML, not embedded in PowerPoint XML.
  if (/^\/demos\/\d+\/html$/.test(path)) return;
  if (/^\/demos\/\d+\/resources\/\d+\/base64$/.test(path)) return;
  if (typeof value === 'string') {
    if (value === '' && /^\/slides\/\d+\/notes$/.test(path)) return;
    if (!value.trim() && !/^\/demos\/\d+\/(originalText|modifiedText)$/.test(path)) {
      throw new Error(`${locationLabel(path)} 需要填写可见内容，当前仅有空白。`);
    }
    // XML 1.0 excludes these characters, including lone UTF-16 surrogates.
    const invalid = value.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF\p{Surrogate}]/u);
    if (invalid) {
      const code = invalid[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
      throw new Error(`${path} 包含课件无法保存的字符 U+${code}，请改为可见的转义写法。`);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) validateText(child, `${path}/${key}`);
  }
}

function validateResources(demo) {
  const paths = new Set(['index.html']);
  for (const resource of demo.resources || []) {
    const segments = resource.path.split('/');
    if (segments.some(segment => !segment || segment === '.' || segment === '..' ||
        /[<>:"\\|?*\u0000-\u001f]/.test(segment) || /[. ]$/.test(segment) ||
        /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(segment))) {
      throw new Error(`演示 ${demo.id} 的资源路径不合法：${resource.path}。请使用普通文件名和 / 分隔的相对路径。`);
    }
    const path = resource.path.toLowerCase();
    for (const existing of paths) {
      if (existing === path || existing.startsWith(path + '/') || path.startsWith(existing + '/')) {
        throw new Error(`演示 ${demo.id} 的资源路径冲突：${resource.path}。`);
      }
    }
    paths.add(path);
    if (resource.base64 !== undefined &&
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(resource.base64)) {
      throw new Error(`演示 ${demo.id} 的资源 ${resource.path} 包含无效 base64。`);
    }
  }
}

function requireUnique(items, label) {
  const ids = new Set();
  for (const item of items) {
    if (ids.has(item.id)) throw new Error(`${label}标识重复：${item.id}`);
    ids.add(item.id);
  }
  return ids;
}

function locationLabel(path) {
  const match = path.match(/^\/slides\/(\d+)(?:\/([^/]+))?/);
  const field = match?.[2] || path.split('/')[1];
  const label = { title: '标题', bullets: '教学要点', notes: '讲者备注', minutes: '授课时间', objectives: '学习目标', audience: '授课对象', prerequisites: '前置知识', teaching: '教师讲稿' }[field] || '';
  return (match ? `第 ${Number(match[1]) + 2} 页` : '') + label + '（' + (path || '/') + '）';
}

function formatSchemaError({instancePath, keyword, params}) {
  const path = instancePath + (params.missingProperty ? '/' + params.missingProperty : '');
  const reason = {
    required: '缺少必填字段', minLength: '请填写内容', maxLength: `最多填写 ${params.limit} 个字符`,
    minItems: /\/bullets$/.test(path) ? '请至少填写一条教学要点，或添加实验、测验' : `至少需要 ${params.limit} 项`,
    maxItems: `最多支持 ${params.limit} 项`, additionalProperties: `含不支持的字段 ${params.additionalProperty}`,
    minimum: `数值不能小于 ${params.limit}`, maximum: `数值不能大于 ${params.limit}`,
    enum: `可选值为 ${params.allowedValues?.join('、')}`, type: '字段类型有误',
    oneOf: /^\/demos\/\d+$/.test(path)?'演示内容只能选择一种来源，请在 html 和 htmlFile 中保留一项（oneOf）':'请只选一种有效格式（oneOf）'
  }[keyword];
  return locationLabel(path) + (reason || '请检查字段内容和格式');
}

/** Validate both the file format and relationships before any export writes. */
export function validateCourse(course) {
  if (!checkSchema(course)) {
    const details = [...new Set(checkSchema.errors.filter(error => error.keyword !== 'if').map(formatSchemaError))];
    throw new Error(`课程格式有误：\n${details.join('\n')}`);
  }
  validateText(course);
  if(course.browserCss!==undefined){
    if(/<\/style\b/i.test(course.browserCss))throw new Error('browserCss 只能包含 CSS，不能包含 HTML 结束标签。');
    try{postcss.parse(course.browserCss,{from:undefined});}catch{throw new Error('browserCss 样式语法无效，请检查括号和声明。');}
  }
  requireUnique(course.slides, '页面');
  const demoIds = requireUnique(course.demos, '演示');
  validateModules(course,requireUnique,validateResources);
  const minutes = course.slides.reduce((total, slide) => total + slide.minutes, 0);
  if (minutes !== course.durationMinutes) {
    throw new Error(`页面课时合计 ${minutes} 分钟，与课程 ${course.durationMinutes} 分钟不一致。`);
  }
  const referenced = new Set();
  for (const slide of course.slides) {
    if(slide.visual?.type==='graph')validateGraph(slide.visual);
    if(slide.visual?.type==='matrix')validateMatrix(slide.visual);
    if(slide.visual?.type==='code'){
      const lines=slide.visual.code.replace(/\r\n?/g,'\n').split('\n');
      if(lines.length>12||lines.some(line=>[...line].length>80))throw new Error(`页面 ${slide.id} 的代码示例最多12行，每行80字符；请拆页或将完整代码放入Demo。`);
    }
    if(slide.visual?.type==='sequence'){
      const actors=new Set(slide.visual.items.flatMap(item=>[item.from,item.to]));
      if(actors.size>4||slide.visual.items.some(item=>item.from===item.to))throw new Error(`页面 ${slide.id} 的时序图需要2–4个参与者，每条消息的发送者和接收者必须不同。`);
    }
    const visualIssues=visualFitIssues(slide);
    if(visualIssues.length)throw new Error(`页面 ${slide.id} 的 ${visualIssues[0].field}：${visualIssues[0].message}`);
    if (!slide.demoId) continue;
    if (!demoIds.has(slide.demoId)) {
      throw new Error(`页面 ${slide.id} 引用了不存在的演示 ${slide.demoId}。`);
    }
    referenced.add(slide.demoId);
  }
  for (const demo of course.demos) {
    if (!referenced.has(demo.id)) throw new Error(`演示 ${demo.id} 尚未被页面引用。`);
    if (demo.type === 'sha256') {
      const original = demo.originalText.replace(/\r\n?/g, '\n');
      const modified = demo.modifiedText.replace(/\r\n?/g, '\n');
      if (original === modified) {
        throw new Error(`演示 ${demo.id} 的修改样例需与原文不同。`);
      }
    }
    if (demo.type === 'html') {
      if (demo.html !== undefined && !isCompleteHtml(demo.html)) {
        throw new Error(`演示 ${demo.id} 需要完整的 HTML 文档，包含真实的 <html> 与 </html> 标签。`);
      }
      validateResources(demo);
    }
  }
  return course;
}

export async function loadCourse(filePath) {
  let text;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (error) {
    throw new Error(`无法读取课程文件（${error.code || '读取失败'}），请检查路径。`);
  }
  let course;
  try {
    course = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('课程文件应为合法的 UTF-8 JSON，请检查引号和逗号。');
  }
  validateCourse(course);
  const sourcePath = filePath instanceof URL ? fileURLToPath(filePath) : resolve(filePath);
  await loadModules(course.modules,dirname(sourcePath));
  for (const demo of course.demos) {
    if (demo.type !== 'html') continue;
    if (demo.htmlFile !== undefined) {
      try {
        demo.html = (await readFile(resolve(dirname(sourcePath), demo.htmlFile), 'utf8')).replace(/^\uFEFF/, '');
      } catch (error) {
        throw new Error(`演示 ${demo.id} 的 htmlFile 无法读取（${error.code || '读取失败'}），请检查相对课程 JSON 的路径。`);
      }
      delete demo.htmlFile;
    }
    for (const resource of demo.resources || []) {
      if (resource.file === undefined) continue;
      try {
        resource.base64 = (await readFile(resolve(dirname(sourcePath), resource.file))).toString('base64');
      } catch (error) {
        throw new Error(`演示 ${demo.id} 的资源 ${resource.path} 无法读取（${error.code || '读取失败'}），请检查 file 路径。`);
      }
      delete resource.file;
    }
  }
  return validateCourse(course);
}
