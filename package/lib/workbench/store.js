import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { courseSummary, ensureBackup, fingerprint, interruptJobs, loadState, readIndex, saveState, writeIndex } from './course-state.js';
export { readJson, writeJson } from './course-state.js';

export async function openStore(root, { prepare } = {}) {
  const base = join(root, 'courses');
  await mkdir(base, { recursive: true });
  const summaries = new Map(), loaded = new Map(), loading = new Map();
  const queue = new Map(), stamps = new Map(), notices = [];
  const source = id => join(base, id, 'source');
  const publish = course => {
    loaded.set(course.id, course);
    summaries.set(course.id, courseSummary(course));
  };
  async function index(course) {
    // State is authoritative. A missing cache gets rebuilt on the next start.
    await writeIndex(join(base, course.id), course, stamps.get(course.id)).catch(() => {});
  }
  function save(course) {
    const copy = structuredClone(course);
    const id = copy.id;
    const next = (queue.get(id) || Promise.resolve()).catch(() => {}).then(async () => {
      stamps.set(id, await saveState(join(base, id), copy, stamps.get(id)));
      await index(copy);
    });
    queue.set(id, next);
    return next;
  }
  async function readCourse(id, rebuild) {
    try {
      return await loadCourse(id, rebuild);
    } catch (error) {
      if (!['EACCES', 'EPERM', 'EISDIR', 'ENOTDIR', 'EBUSY', 'EIO'].includes(error.code)) throw error;
      // Leave inaccessible files untouched. Other courses can still be opened.
      summaries.delete(id);
      queue.delete(id);
      notices.push({ id, status: 'unreadable' });
      return null;
    }
  }
  async function loadCourse(id, rebuild) {
    const dir = join(base, id);
    const result = await loadState(dir, id);
    if (!result) {
      summaries.delete(id);
      notices.push({ id, status: 'unavailable' });
      return null;
    }
    const { course, recovered } = result;
    if (recovered) notices.push({ id, status: 'recovered' });
    stamps.set(id, await fingerprint(join(dir, 'state.json')));
    const interrupted = interruptJobs(course);
    const changed = await prepare?.(course, source(id));
    if (changed || interrupted) await save(course);
    else if (rebuild || recovered) {
      await ensureBackup(dir);
      await index(course);
    }
    return course;
  }
  for (const entry of await readdir(base, { withFileTypes: true })) {
    const id = entry.name;
    if (!entry.isDirectory() || !/^[\da-f-]{36}$/.test(id)) continue;
    const summary = await readIndex(join(base, id), id).catch(() => null);
    if (summary) summaries.set(id, summary);
    else {
      // Migrate older folders one at a time without retaining all histories.
      const course = await readCourse(id, true);
      if (course) summaries.set(id, courseSummary(course));
    }
  }

  async function get(id) {
    if (!summaries.has(id)) return null;
    if (loaded.has(id)) return loaded.get(id);
    if (!loading.has(id)) {
      const job = readCourse(id, false).then(course => {
        if (course) publish(course);
        return course;
      }).finally(() => loading.delete(id));
      loading.set(id, job);
    }
    return loading.get(id);
  }
  return {
    root, source, notices, get, save, publish,
    list: () => Array.from(summaries, ([id, summary]) => loaded.has(id) ? courseSummary(loaded.get(id)) : summary),
    async all() {
      const courses = [];
      for (const id of summaries.keys()) {
        const course = await get(id);
        if (course) courses.push(course);
      }
      return courses;
    },
    exports: id => join(root, 'courses', id, 'exports'),
    async create(title, { publish: visible = true, ownership={} } = {}) {
      const course = { ...ownership, id: randomUUID(), title, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), messages: [], versions: [], references: [], sessionId: null, run: null, brief: {}, archived: false, favorite: false };
      await mkdir(join(root, 'courses', course.id, 'source'), { recursive: true });
      await save(course);
      if (visible) publish(course);
      return course;
    },
    flush: () => Promise.all([...queue.values()])
  };
}
