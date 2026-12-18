#!/usr/bin/env node
import { loadCourse } from '../lib/course.js';
import { exportCourse } from '../lib/export.js';
import { checkCourse } from '../lib/demo-check.js';
import { readFile, writeFile, realpath, rename, rm, mkdir } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

const usage = `知识点工坊
  knowledge-workshop validate <课程.json>
  knowledge-workshop check <课程.json>
  knowledge-workshop export <课程.json> --out <输出目录>
  knowledge-workshop prepare-3d <引擎输出目录>
  knowledge-workshop serve <课程目录> [--port <端口>]
  knowledge-workshop restore <课程.json> --out <新工程目录>
  knowledge-workshop verify <导出目录> --plan <验证计划.json> [--report <报告.json>]

使用本地源码时，将 knowledge-workshop 替换为 node bin/workshop.mjs。
每次导出建立一个新版本目录，并返回入口文件的绝对路径。`;

async function main(args) {
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    console.log(usage);
    return;
  }
  const [command, coursePath, flag, output] = args;
  if (command === 'restore') {
    if (args.length !== 4 || !coursePath || flag !== '--out' || !output) throw new Error(usage);
    const { restoreCourse } = await import('../lib/restore.js');
    console.log(JSON.stringify(await restoreCourse(coursePath, output), null, 2));
    return;
  }
  if (command === 'verify') {
    if (![4, 6].includes(args.length) || !coursePath || flag !== '--plan' || !output ||
        (args.length === 6 && (args[4] !== '--report' || !args[5]))) throw new Error(usage);
    const plan = JSON.parse((await readFile(output, 'utf8')).replace(/^\uFEFF/, ''));
    const reportPath = args[5] ? resolve(args[5]) : undefined;
    if (reportPath) {
      const realOrResolved = async path => {
        try { return await realpath(path); }
        catch (error) { if (error.code !== 'ENOENT') throw error; return resolve(path); }
      };
      const manifest = JSON.parse(await readFile(join(coursePath, 'manifest.json'), 'utf8'));
      const reserved = [...manifest.files, 'course.zip'].map(file => join(coursePath, file));
      reserved.push(output);
      const normalizedReport = await realOrResolved(reportPath);
      const protectedPaths = await Promise.all(reserved.map(realOrResolved));
      if (protectedPaths.includes(normalizedReport)) throw new Error('验证报告不能覆盖课程材料或验证计划，请选择新的报告路径。');
    }
    const { verifyCourse } = await import('../lib/verify.js');
    const report = await verifyCourse(coursePath, plan);
    if (reportPath) {
      await mkdir(dirname(reportPath), { recursive: true });
      const temporary = reportPath + '.' + randomUUID() + '.tmp';
      try {
        await writeFile(temporary, JSON.stringify(report, null, 2) + '\n');
        await rename(temporary, reportPath);
      } finally {
        await rm(temporary, { force: true });
      }
    }
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
    return;
  }
  if (command === 'serve') {
    if (!coursePath || ![2, 4].includes(args.length) || (args.length === 4 && flag !== '--port')) throw new Error(usage);
    const { startCourseServer } = await import('../lib/serve.js');
    const preview = await startCourseServer(coursePath, { port: output === undefined ? 0 : Number(output) });
    console.log(JSON.stringify({ directory: preview.directory, url: preview.url }, null, 2));
    const close = () => preview.close().catch(error => { console.error(error.message); process.exitCode = 1; });
    process.once('SIGINT', close);
    process.once('SIGTERM', close);
    return;
  }
  if (command === 'prepare-3d') {
    if (args.length !== 2 || !coursePath) throw new Error(usage);
    const { prepare3D } = await import('../lib/prepare-3d.js');
    console.log(JSON.stringify(await prepare3D(coursePath), null, 2));
    return;
  }
  if (!['validate', 'check', 'export'].includes(command) || !coursePath ||
      (command !== 'export' && args.length !== 2) ||
      (command === 'export' && (args.length !== 4 || flag !== '--out' || !output))) {
    throw new Error(usage);
  }
  const course = await loadCourse(coursePath);
  if (command === 'check') {
    const report = checkCourse(course);
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
    return;
  }
  if (command === 'validate') {
    console.log(`校验通过：${course.title}，${course.durationMinutes} 分钟，${course.slides.length} 个教学环节。`);
    return;
  }
  const result = await exportCourse(course, output);
  console.log(JSON.stringify(result, null, 2));
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
