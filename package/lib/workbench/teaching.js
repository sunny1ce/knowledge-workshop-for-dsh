import {assertInline} from '../module-contract.js';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validateCourse } from '../course.js';
import { restoreCourse } from '../restore.js';
import { checkCourse } from '../demo-check.js';
import { writeJson } from './store.js';
import { demoHref } from '../demo-path.js';
import {courseThemes} from '../course-themes.js';

const problem = message => Object.assign(new Error(message), { status: 400 });
const fields = { audience: 300, prerequisites: 2000, objectives: 3000, demoPreference: 2000, equipment: 1000, visualTheme:20 };
export function validateBrief(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw problem('教学要求需要是一个对象。');
  if (Object.keys(data).some(key => !(key in fields) && key !== 'durationMinutes')) throw problem('教学要求包含不支持的字段。');
  const brief = {};
  for (const [field, limit] of Object.entries(fields)) {
    if (data[field] === undefined) continue;
    if (typeof data[field] !== 'string' || data[field].length > limit || data[field].includes('\0')) throw problem(`教学要求 ${field} 应为不超过 ${limit} 字的文本。`);
    brief[field] = data[field].trim();
  }
  if (data.durationMinutes !== undefined && data.durationMinutes !== null) {
    if (!Number.isInteger(data.durationMinutes) || data.durationMinutes < 1 || data.durationMinutes > 1440) throw problem('课时应为 1–1440 分钟的整数。');
    brief.durationMinutes = data.durationMinutes;
  }
  if(brief.visualTheme&&!courseThemes.some(theme=>theme.id===brief.visualTheme))throw problem('请选择有效的课件视觉风格。');
  return brief;
}
export function briefFromCourse(course) {
  return validateBrief({ audience: course.audience, prerequisites: course.prerequisites, durationMinutes: course.durationMinutes,
    objectives: course.objectives.join('\n'), demoPreference: '', equipment: '',...(course.appearance?{visualTheme:course.appearance.theme}:{}) });
}
export function teachingContext(brief = {}) {
  const labels = { audience: '授课对象', prerequisites: '学生基础', durationMinutes: '课时（分钟）', objectives: '教学目标', demoPreference: '演示与交互偏好', equipment: '授课设备与环境',visualTheme:'课件视觉风格' };
  const rows = Object.entries(labels).filter(([key]) => brief[key]).map(([key, label]) => `${label}：${key==='visualTheme'?(courseThemes.find(t=>t.id===brief[key])?.name||brief[key])+'（appearance.theme='+brief[key]+'）':brief[key]}`);
  return rows.length ? ['本课已保存的教学要求（本次教师消息有新要求时以本次消息为准）：', ...rows].join('\n') : '';
}
export function validatePortable(course) {
  validateCourse(course);
  assertInline(course.modules);
  for (const demo of course.demos) {
    if (demo.htmlFile !== undefined || (demo.resources || []).some(resource => resource.file !== undefined)) throw problem('请导入导出包中的 course.json：HTML 和资源需内嵌，不能引用本机文件路径。');
  }
  const checks = checkCourse(course);
  if (!checks.ok) throw problem('课程演示静态检查失败：' + JSON.stringify(checks.errors).slice(0, 2000));
  return course;
}
/** Restore only portable data to a newly allocated course; no user path is accepted. */
export async function restorePortable(store, course, portable, plan = null) {
  const source = store.source(course.id);
  const input = join(store.root, 'courses', course.id, 'import.json');
  await writeJson(input, portable);
  const editable = join(source, 'imported');
  await restoreCourse(input, editable);
  const restored = JSON.parse(await readFile(join(editable, 'course.json'), 'utf8'));
  for (const demo of restored.demos) {
    if (demo.htmlFile) demo.htmlFile = 'imported/' + demo.htmlFile;
    for (const resource of demo.resources || []) if (resource.file) resource.file = 'imported/' + resource.file;
  }
  await writeJson(join(source, 'course.json'), restored);
  if (plan !== null) await writeFile(join(source, 'verification.json'), plan);
  return join(source, 'course.json');
}
export function courseOutline(course) {
  return { title: course.title, audience: course.audience, durationMinutes: course.durationMinutes, objectives: course.objectives,
    cover: { page: 1, title: course.title, href: 'presentation.html#slide-1' },
    slides: course.slides.map((slide, index) => {
      const demo = course.demos.find(item => item.id === slide.demoId);
      return { ...slide, page: index + 2, href: `presentation.html#slide-${index + 2}`, notesHref: `teaching-notes.html#page-${index + 2}`,
        demo: demo ? { id: demo.id, title: demo.title, entry: demoHref(demo), steps: demo.steps, expectedResult: demo.expectedResult } : null };
    }) };
}
