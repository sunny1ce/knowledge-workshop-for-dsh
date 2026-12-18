#!/usr/bin/env node
import { resolve } from 'node:path';
import { startWorkbench } from '../lib/workbench/server.js';
import { installRuntime } from '../lib/workbench/dsh.js';

const root = resolve(process.env.WORKSHOP_DATA_DIR || '.workshop');
try {
  if (process.argv.includes('--setup-dsh')) {
    console.log('正在安装独立备课引擎 DSH 0.2.2-rc.5，首次安装可能需要几分钟。');
    await installRuntime(root);
    console.log('引擎安装完成。运行 npm start 打开独立工作台。');
  } else {
    const port = Number(process.env.WORKSHOP_PORT || 4173);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('WORKSHOP_PORT 应为 0–65535 的整数。');
    const app = await startWorkbench({ root, port });
    console.log(`\n知识点工坊独立备课工作台\n打开 ${app.url}\n课程数据：${root}\n按 Ctrl+C 停止服务。\n`);
    const close = async () => { await app.close(); process.exit(0); };
    process.once('SIGINT', close); process.once('SIGTERM', close);
  }
} catch (error) {
  console.error('启动失败：' + error.message);
  process.exitCode = 1;
}
