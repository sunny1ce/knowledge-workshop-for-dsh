import { copyFile, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

export async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

async function replace(path, write) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    await write(temp);
    await rename(temp, path);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

export function writeJson(path, value) {
  return replace(path, temp => writeFile(temp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 }));
}

export function courseSummary(course) {
  const { id, title, updatedAt, favorite, archived, subjectId, versions, run } = course;
  return {
    id, title, updatedAt, favorite, archived, subjectId: subjectId ?? null,
    createdAt:course.createdAt,latestVersionId:versions.at(-1)?.id||null,
    latestVerification:versions.at(-1)?.verification?.status||null,
    ownerId:course.ownerId||null,visibility:course.ownerId?course.visibility||'private':'legacy',derivedFrom:course.derivedFrom||null,
    versionCount: versions.length, run: run ? { status: run.status } : null
  };
}

const record = x => x && typeof x === 'object' && !Array.isArray(x);
function validHeader(c, id) {
  return record(c) && c.id === id && typeof c.title === 'string' && typeof c.updatedAt === 'string'
    && (c.run == null || (record(c.run) && typeof c.run.status === 'string'));
}

async function readState(path, id) {
  // Only missing or malformed data should trigger recovery. Never replace a file on a transient I/O error.
  const c = await readJson(path, null).catch(error => {
    if (error instanceof SyntaxError) return null;
    throw error;
  });
  if (!validHeader(c, id) || !Array.isArray(c.messages) || !c.messages.every(record)
    || !Array.isArray(c.versions) || !c.versions.every(v => record(v) && typeof v.id === 'string')
    || [c.references, c.runHistory].some(items => items != null && (!Array.isArray(items) || !items.every(record)))) return null;
  c.brief ||= {};
  c.references ||= [];
  c.archived = Boolean(c.archived);
  c.favorite = Boolean(c.favorite);
  return c;
}

export async function fingerprint(path) {
  const info = await stat(path, { bigint: true });
  return [info.size, info.mtimeNs, info.ctimeNs].join('-');
}

export async function readIndex(dir, id) {
  const index = await readJson(join(dir, 'summary.json'));
  if (index?.format !== 1 || index.pending || !validHeader(index.summary, id)
    || !Number.isSafeInteger(index.summary.versionCount) || index.summary.versionCount < 0
    || index.stamp !== await fingerprint(join(dir, 'state.json'))) return null;
  return index.summary;
}

export async function writeIndex(dir, course, stamp) {
  const pending = course.run?.status === 'running' || course.versions.some(v => v.verification?.status === 'running');
  await writeJson(join(dir, 'summary.json'), { format: 1, stamp, pending, summary: courseSummary(course) });
}

export async function loadState(dir, id) {
  const file = join(dir, 'state.json');
  const current = await readState(file, id);
  if (current) return { course: current, recovered: false };
  const backup = await readState(join(dir, 'state.backup.json'), id);
  if (!backup) return null;
  await copyFile(file, join(dir, 'state.damaged-' + randomUUID() + '.json')).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  await writeJson(file, backup);
  return { course: backup, recovered: true };
}

export async function ensureBackup(dir) {
  // A course created before summary indexes existed may never have been edited.
  try {
    await copyFile(join(dir, 'state.json'), join(dir, 'state.backup.json'), constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}

export async function saveState(dir, course, previousStamp) {
  const file = join(dir, 'state.json');
  const backup = join(dir, 'state.backup.json');
  if (previousStamp) {
    if (await fingerprint(file) !== previousStamp) throw Error('课程文件已被其他程序修改，请重启工作台再试。');
    await replace(backup, temp => copyFile(file, temp));
  } else {
    await writeJson(backup, course);
  }
  await writeJson(file, course);
  return fingerprint(file);
}

export function interruptJobs(course) {
  let changed = false;
  if (course.run?.status === 'running') {
    course.run.status = 'interrupted';
    course.run.message = '服务在生成过程中退出。可以发送消息继续。';
    changed = true;
  }
  for (const version of course.versions) {
    if (version.verification?.status === 'running') {
      version.verification.status = 'interrupted';
      version.verification.message = '服务在验收时退出，可以重新检查本版。';
      changed = true;
    }
  }
  return changed;
}
