import { join } from 'node:path';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { loadCourse } from '../course.js';
import { restoreCourse } from '../restore.js';
import { validateBrief, briefFromCourse, validatePortable, restorePortable } from './teaching.js';
import { readJson, writeJson } from './store.js';

const sampleFiles = { tcp: 'tcp-handshake.json', layers: 'css3d-encapsulation.json', network: 'network-3d.json', identity: 'identity-3d.json' };
const now = () => new Date().toISOString();
const badInput = message => Object.assign(new Error(message), { status: 400 });

export function createCourseService({ store, packageRoot, subjects, assignSubject, addVersion }) {
  const { root } = store;
  async function createFromPortable(portable, { title, brief, plan = null, label = '导入原版', templateBytes, ownership, derivedFrom } = {}) {
    validatePortable(portable);
    if (title !== undefined && (typeof title !== 'string' || !title.trim() || title.trim().length > 120)) throw badInput('课程名称应为 1–120 字。');
    const teachingBrief = brief ? validateBrief(brief) : briefFromCourse(portable);
    const course = await store.create(title?.trim() || portable.title, { publish: false, ownership });
    try {
      course.brief = teachingBrief;
      if(derivedFrom)course.derivedFrom=derivedFrom;
      course.customTitle = Boolean(title);
      const source = await restorePortable(store, course, portable, plan);
      if(templateBytes)await writeFile(join(store.source(course.id),'school-template.pptx'),templateBytes,{flag:'wx'});
      await addVersion(course, source, label);
      course.messages.push({ id: randomUUID(), role: 'assistant', at: now(), text: '已恢复独立的可编辑课程。可以调整教学要求，再通过对话修改；原课程与版本保留。' });
      await store.save(course);
      store.publish(course);
      return course;
    } catch (error) {
      // This UUID directory was allocated by this call and has never been published.
      await rm(join(root, 'courses', course.id), { recursive: true, force: true });
      throw error;
    }
  }

  async function createCourse(data,ownership) {
    if (data.sample && !Object.hasOwn(sampleFiles, data.sample)) throw badInput('示例不存在。');
    const title = typeof data.title === 'string' ? data.title.trim() : '新建课程';
    if (title.length > 120) throw badInput('课程名称最多 120 字。');
    const subjectId = subjects.validate(data.subjectId);
    const course = await store.create(title || '新建课程',{ownership});
    course.subjectId = subjectId;
    course.subjectAssignment = subjectId ? 'manual' : null;
    assignSubject(course);
    await store.save(course);
    if (data.sample) {
      try {
        const source = join(packageRoot, 'examples', sampleFiles[data.sample]);
        const loaded = await loadCourse(source);
        course.brief = briefFromCourse(loaded);
        const portable = join(root, 'courses', course.id, 'import.json');
        await writeJson(portable, loaded);
        // Restore into a new source subtree; preserve a genuinely editable project.
        const editable = join(store.source(course.id), 'imported');
        await restoreCourse(portable, editable);
        const editableCourse = await readJson(join(editable, 'course.json'));
        for (const demo of editableCourse.demos) {
          if (demo.htmlFile) demo.htmlFile = 'imported/' + demo.htmlFile;
          for (const resource of demo.resources || []) if (resource.file) resource.file = 'imported/' + resource.file;
        }
        await writeJson(join(store.source(course.id), 'course.json'), editableCourse);
        const planNames = { tcp: 'tcp.json', layers: 'layers.json', network: 'network-3d.json', identity: 'identity-3d.json' };
        await writeFile(join(store.source(course.id), 'verification.json'), await readFile(join(packageRoot, 'examples/verification', planNames[data.sample])));
        await addVersion(course, join(store.source(course.id), 'course.json'), '示例原版');
        course.messages.push({ id: randomUUID(), role: 'assistant', at: now(), text: '已导入可操作的教学示例与可编辑源文件。可以先预览，再告诉我希望调整的内容。' });
        await store.save(course);
      } catch (error) {
        course.run = { status: 'failed', message: '示例导入失败：' + error.message, events: [] };
        await store.save(course);
        throw error;
      }
    }
    if (assignSubject(course)) await store.save(course);
    return course;
  }
  return { createFromPortable, createCourse };
}
