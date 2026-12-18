import { lstat, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { loadCourse } from '../course.js';
import { assertCyberMaterial } from './scope.js';
import { writeJson } from './store.js';

export function toolPhase(event, task) {
  const name = String(event.name || event.toolName || event.tool || '');
  const path = String(event.input?.path || event.input?.file_path || event.input?.file || '');
  if (/verif|check|test/i.test(name + ' ' + path)) return '检查课件内容';
  if (/write|edit|patch/i.test(name)) {
    if (/demo|module|\.html|\.js|\.svg/i.test(path)) return '制作图解与实验';
    if (/notes|script|讲稿/i.test(path)) return '编写教师讲稿';
    return '编写教学内容';
  }
  if (task.id === 'diagnose') return '检查已有成果';
  if (task.id === 'plan') return '组织课程结构';
  return /read|search|skill/i.test(name) ? '查阅相关资料' : '处理教学要求';
}

// Only inspect known outputs while the model runs. Never surface file contents or tool inputs.
export async function inspectDraft(cwd, key, { final = false, onValid } = {}) {
  const files = [], path = join(cwd,'course.json');
  let state = 'empty', pages = 0;
  const info = await lstat(path).catch(() => null);
  if (info) {
    state = 'partial';
    if (info.isFile() && (final || info.size <= 4 * 1024 * 1024)) {
      try {
        const data = await loadCourse(path);
        assertCyberMaterial(data);
        if (key?.length >= 8 && JSON.stringify(data).includes(key)) throw Error('credential');
        pages = data.slides.length;
        files.push('course.json');
        state = 'draft';
        onValid?.(data);
      } catch { /* A write may be in progress. Wait for validation before counting pages. */ }
    }
  }
  if (final && state === 'empty') {
    const entries = await readdir(cwd, {withFileTypes:true}).catch(() => []);
    if (entries.some(entry => !['references','subject-classification.json','workshop-progress.json'].includes(entry.name))) state = 'partial';
  }
  return {state, pages, files};
}

// Bind a page-only revision to the original slide IDs, including on interrupted writes.
export async function protectOtherPages(cwd, text, selection) {
  const index = /^slides\[(\d+)\]/.exec(selection?.source?.field || '')?.[1];
  const pages = new Set(index !== undefined ? [Number(index)] : [...text.matchAll(/第\s*(\d+)\s*页/g)].map(m=>Number(m[1])-2));
  if (!pages.size || (index === undefined && /整套|全课|所有页|全部页面|第\s*\d+\s*[-至到、]/.test(text))) return null;
  const path = join(cwd,'course.json');
  const read = async () => JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/,''));
  const original = await read().catch(()=>null);
  if (!Array.isArray(original?.slides)) return null;
  const slideId=/页面\s*ID[：:]\s*([\w-]+)/i.exec(text)?.[1];
  if(index===undefined&&slideId&&original.slides.some(s=>s.id===slideId)){
    pages.clear();pages.add(original.slides.findIndex(s=>s.id===slideId));
  }
  return async () => {
    const changed = await read().catch(()=>null);
    if (!Array.isArray(changed?.slides)) return;
    if(changed.id!==original.id){
      await writeJson(path,original);
      throw Error('局部修改返回了另一份课件，已保留原课件。请指定当前页重试。');
    }
    const byId = new Map(changed.slides.map(slide=>[slide?.id,slide]));
    const slides = original.slides.map((slide,i)=>pages.has(i) ? byId.get(slide.id) || slide : slide);
    if (JSON.stringify(slides) !== JSON.stringify(changed.slides)) {
      changed.slides = slides;
      changed.durationMinutes = slides.reduce((sum,slide)=>sum + slide.minutes,0);
      await writeJson(path,changed);
    }
  };
}
