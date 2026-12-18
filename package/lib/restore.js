import { mkdir, writeFile, rm } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { loadCourse } from './course.js';
import { demoHref } from './demo-path.js';

/** Materialize portable course data into a new, independently editable project. */
export async function restoreCourse(source, destination) {
  const course = await loadCourse(source);
  const directory = resolve(destination);
  await mkdir(dirname(directory), { recursive: true });
  try {
    await mkdir(directory);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('恢复目标已存在，请指定新的工程目录。');
    throw error;
  }
  const files = [];
  try {
    for (const demo of course.demos) {
      if (demo.type !== 'html') continue;
      const entry = demoHref(demo);
      await mkdir(dirname(join(directory, entry)), { recursive: true });
      await writeFile(join(directory, entry), demo.html);
      files.push(entry);
      delete demo.html;
      demo.htmlFile = entry;
      for (const resource of demo.resources || []) {
        const path = `demos/${demo.id}/${resource.path}`;
        await mkdir(dirname(join(directory, path)), { recursive: true });
        await writeFile(join(directory, path), Buffer.from(resource.base64, 'base64'));
        files.push(path);
        delete resource.base64;
        resource.file = path;
      }
    }
    await writeFile(join(directory, 'course.json'), JSON.stringify(course, null, 2) + '\n');
    files.push('course.json');
    return { directory, course: join(directory, 'course.json'), files };
  } catch (error) {
    // Only this call's newly-created destination can be removed.
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}
