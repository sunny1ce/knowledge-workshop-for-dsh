import { spawn } from 'node:child_process';
import { access, mkdir, writeFile, readFile, symlink, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const packageRoot = fileURLToPath(new URL('../../', import.meta.url));
export const runtimeVersion = '0.2.2-rc.5';
export const defaultBaseURL = 'https://api.deepseek.com/anthropic';
/** DSH uses Messages; the official OpenAI root exposes a different protocol. */
export function normalizeBaseURL(value) {
  if (!value) return value;
  const url = new URL(value);
  if (url.origin === 'https://api.deepseek.com' && /^\/(?:v1\/?)?$/.test(url.pathname) && !url.username && !url.password && !url.search && !url.hash) return defaultBaseURL;
  return value;
}
export const runtimeCli = root => process.env.WORKSHOP_DSH_CLI || join(root, 'runtime/node_modules/@deepseek-ai/dsh/lib/bin.js');
export async function runtimeReady(root) {
  try { await access(runtimeCli(root)); return true; } catch { return false; }
}
export function redact(text, key) {
  let clean = String(text || '');
  if (key) clean = clean.split(key).join('[已隐藏密钥]');
  return clean.replace(/(?:sk-[\w-]{12,})/g, '[已隐藏密钥]');
}
const profileWrites = new Map();
function writeProfileFile(path, text) {
  const pending = (profileWrites.get(path) || Promise.resolve()).catch(() => {}).then(async () => {
    try { if (await readFile(path, 'utf8') === text) return; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const temporary = path + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temporary, text, { mode:0o600 });
      for (let attempt = 0; ; attempt++) {
        try { await rename(temporary, path); break; }
        catch (error) {
          if (process.platform !== 'win32' || !['EPERM','EBUSY'].includes(error.code) || attempt >= 5) throw error;
          await new Promise(done => setTimeout(done, 15 * (attempt + 1)));
        }
      }
    } finally { await rm(temporary, {force:true}); }
  });
  profileWrites.set(path, pending);
  pending.then(() => { if (profileWrites.get(path) === pending) profileWrites.delete(path); }, () => { if (profileWrites.get(path) === pending) profileWrites.delete(path); });
  return pending;
}

/** Use a separate headless profile. The user's DSH web profile is never edited. */
export async function prepareProfile(root, settings) {
  const home = join(root, 'dsh-home');
  const profile = join(home, 'profiles/workshop');
  await mkdir(join(profile, 'node_modules'), { recursive: true });
  const link = join(profile, 'node_modules/knowledge-workshop-dsh');
  try { await symlink(packageRoot, link, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  await writeProfileFile(join(profile, 'package.json'), JSON.stringify({
    name: 'workshop-headless-profile', private: true,
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-headless', 'knowledge-workshop-dsh'] } }
  }, null, 2));
  // JSON scalar encoding is valid YAML and keeps endpoint/model strings out of executable YAML tags.
  await writeProfileFile(join(profile, 'cordis.patch.yml'), [
    '- id: agent-default-model', '  config:', '    provider: deepseek-official',
    `    model: ${JSON.stringify(settings.model)}`,
    `    reasoningEffort: ${JSON.stringify(settings.responseMode === 'deep' ? 'high' : 'off')}`,
    '- id: llm-deepseek', '  config:', `    baseURL: ${JSON.stringify(normalizeBaseURL(settings.baseURL))}`,
    '    apiKeyEnv: DEEPSEEK_API_KEY', '    models:',
    `      - id: ${JSON.stringify(settings.model)}`, `        name: ${JSON.stringify(settings.model)}`,
    '        contextWindow: 128000', '        maxTokens: 32768',
    `        inputModalities: ${settings.vision ? '[text, image]' : '[text]'}`,
    '    maxTokens: 32768', '    streamIdleTimeoutMs: 120000',
    ...(settings.responseMode === 'deep' ? ['    thinking: enabled','    reasoningEffort: high'] : ['    thinking: disabled','    reasoningEffort: off']),
    '    retryPolicy:', '      mode: normal', '      maxRetries: 1', ''
  ].join('\n'));
  return home;
}

/** DSH is the agent; this adapter only supervises its supported NDJSON interface. */
export async function runDsh({ cli, cwd, home, prompt, sessionId, settings, signal, permissionMode = 'workspace-write', onEvent = () => {} }) {
  if (signal?.aborted) throw new Error('已停止生成。');
  if (!['workspace-write', 'read-only'].includes(permissionMode)) throw new Error('无效的教学任务权限。');
  const args = [cli, '--profile', 'workshop', '--json', '--permission-mode', permissionMode, '--approval-policy', 'never'];
  if (sessionId) args.push('--session-id', sessionId);
  args.push('-');
  return new Promise((resolveRun, reject) => {
    const child = spawn(process.execPath, args, {
      cwd, shell: false, windowsHide: true,
      env: { ...process.env, DSH_HOME: home, DEEPSEEK_API_KEY: settings.apiKey, DEEPSEEK_BASE_URL: normalizeBaseURL(settings.baseURL) }
    });
    let buffer = '', diagnostics = '', final, failure, identity = sessionId;
    const abort = () => {
      // Stop spawned tools along with DSH on Windows, rather than leave them running.
      if (process.platform === 'win32' && child.pid) {
        const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        killer.once('error', () => child.kill());
        killer.once('exit', code => { if (code) child.kill(); });
      } else child.kill();
    };
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const line = value => {
      if (!value.trim()) return;
      try {
        const event = JSON.parse(value);
        if (event.sessionId) identity = event.sessionId;
        if (event.type === 'final') final = event;
        if (event.type === 'error') failure = event.message;
        // Never expose reasoning, tool arguments or raw shell output to the frontend.
        if (['session', 'status', 'tool_call', 'tool_result', 'text'].includes(event.type)) onEvent(event);
      } catch (error) {
        if (error instanceof SyntaxError) failure = 'DSH 返回了无效的事件流。';
        else failure = '无法保存生成进度。';
      }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\n')) !== -1) { line(buffer.slice(0, end)); buffer = buffer.slice(end + 1); }
      if (buffer.length > 16 * 1024 * 1024) { failure = 'DSH 单条事件超过大小限制。'; child.kill(); }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-6000); });
    child.stdin.on('error', () => {});
    child.once('error', error => { signal?.removeEventListener('abort', abort); reject(new Error(redact(error.message, settings.apiKey))); });
    child.once('close', code => {
      signal?.removeEventListener('abort', abort);
      if (buffer) line(buffer);
      if (signal?.aborted) return reject(new Error('已停止生成。'));
      if (code !== 0 || final?.reason?.kind !== 'completed' || failure) {
        const detail = redact(failure || final?.reason?.message || diagnostics || 'DSH 未完成本次任务，请检查模型设置与运行环境。', settings.apiKey);
        const hint = /\bHTTP_404\b/.test(detail) ? '模型接口返回 404。请检查 API 地址是否提供 DeepSeek Messages 协议，以及模型名称是否可用。官方地址应为 https://api.deepseek.com/anthropic。\n' : '';
        reject(new Error(hint + detail));
      } else resolveRun({ text: redact(final.text, settings.apiKey), sessionId: identity });
    });
    child.stdin.end(prompt);
  });
}

export async function installRuntime(root) {
  const target = resolve(root, 'runtime');
  await mkdir(target, { recursive: true });
  await writeFile(join(target, 'package.json'), JSON.stringify({ name: 'workshop-dsh-runtime', private: true }));
  const npmCli = process.env.npm_execpath || join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
  await access(npmCli);
  await new Promise((done, reject) => {
    const child = spawn(process.execPath, [npmCli, 'install', '--prefix', target, '--no-fund', '--no-audit', `@deepseek-ai/dsh@${runtimeVersion}`], { stdio: 'inherit', shell: false, windowsHide: true });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? done() : reject(new Error(`DSH 安装失败（退出码 ${code}）。`)));
  });
}
