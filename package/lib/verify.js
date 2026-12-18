import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve, join, relative, sep, isAbsolute } from 'node:path';
import Ajv from 'ajv';
import { chromium } from 'playwright-core';
import { startCourseServer } from './serve.js';
import {auditSlides} from './slide-audit.js';

const schema = JSON.parse(await readFile(new URL('../schemas/verification.schema.json', import.meta.url), 'utf8'));
const checkPlan = new Ajv({ allErrors: true, strictTypes: false }).compile(schema);

export async function inspectPlan(raw, directory) {
  let plan;
  const failure = (message,detail) => ({error:{message,detail:String(detail).slice(0,2400)}});
  try {
    plan = JSON.parse(raw.replace(/^\uFEFF/,''));
  } catch (error) {
    return failure('验收计划的 JSON 格式有误，请检查引号、逗号和括号。',error.message);
  }
  if (!checkPlan(plan)) {
    const issue = checkPlan.errors.find(item => item.instancePath.includes('/steps/')) || checkPlan.errors[0];
    const [,test,step] = issue.instancePath.match(/^\/tests\/(\d+)(?:\/steps\/(\d+))?/) || [];
    const where = (test == null ? '' : '第 '+(+test+1)+' 个用例') + (step == null ? '' : '第 '+(+step+1)+' 步');
    return failure('验收计划'+where+'格式有误，请检查动作、定位目标、预期值和参数。',checkPlan.errors.map(e => [e.instancePath,e.message,JSON.stringify(e.params)].join(' ')).join('\n'));
  }
  if (plan.tests.length>40 || plan.tests.some(test => test.steps.length>100))
    return failure('验收计划最多支持 40 个用例，每个用例最多 100 步。','测试规模超过工作台限制。');
  for (const [i,test] of plan.tests.entries()) {
    for (const [j,step] of test.steps.entries()) {
      if ([step.target?.selector,step.target?.name,step.target?.role,step.property,step.attribute,step.key].some(value => value !== undefined && !value.trim()))
        return failure('第 '+(i+1)+' 个用例第 '+(j+1)+' 步的定位目标或参数为空，请填写具体内容。','定位字段不能只有空白字符。');
    }
  }
  try { await entriesFor(await realpath(resolve(directory)),plan); }
  catch (error) { return failure('验收入口无效或文件缺失，请核对演示标识和本版文件路径。',error.message); }
  plan.timeoutMs = Math.min(plan.timeoutMs ?? 5000,10000);
  plan.offline = true;
  return {plan};
}

function inside(root, file) {
  const path = relative(root, file);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

async function entriesFor(directory, plan) {
  let manifest;
  if (plan.tests.some(test => test.demoId)) {
    manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
  }
  return Promise.all(plan.tests.map(async test => {
    const entry = test.entry ?? manifest.demos?.find(demo => demo.id === test.demoId)?.entry;
    if (!entry || /^[a-z]+:/i.test(entry) || /^[\/]/.test(entry) || entry.includes('\\')) {
      throw new Error(`用例“${test.name}”没有合法的课程内入口。`);
    }
    const url = new URL(entry, 'http://course.invalid/');
    let decoded;
    try { decoded = decodeURIComponent(entry.split(/[?#]/)[0]); }
    catch { throw new Error(`用例“${test.name}”入口路径编码有误。`); }
    if (decoded.split('/').includes('..') || decoded.includes('\\') || decoded.startsWith('/')) {
      throw new Error(`用例“${test.name}”的入口超出课程目录。`);
    }
    const file = await realpath(resolve(directory, '.' + decodeURIComponent(url.pathname)));
    if (!inside(directory, file) || !(await stat(file)).isFile()) throw new Error('验证入口应为课程内的真实文件。');
    return entry;
  }));
}

async function launchBrowser(preferred) {
  const candidates = preferred ? [preferred] : process.platform === 'win32' ? ['msedge', 'chrome', 'chromium'] : ['chromium', 'chrome'];
  for (const name of candidates) {
    try {
      return await chromium.launch({
        channel: name === 'chromium' ? undefined : name,
        headless: true, args: ['--enable-unsafe-swiftshader']
      });
    } catch {
      // Try the next locally installed browser. No download is performed.
    }
  }
  throw new Error('没有可启动的浏览器。请安装 Edge/Chrome，或运行 npx playwright install chromium，再重新验证。');
}

function locatorFor(page, target) {
  if(target.moduleId)page=page.frameLocator('[data-module="'+target.moduleId+'"] iframe');
  return target.selector ? page.locator(target.selector) : page.getByRole(target.role, { name: target.name, exact: true });
}

async function actualValue(page, locator, step) {
  switch (step.action) {
    case 'expectText': return (await locator.textContent())?.trim() ?? '';
    case 'expectValue': return locator.inputValue();
    case 'expectVisible': return locator.isVisible();
    case 'expectEnabled': return locator.isEnabled();
    case 'expectChecked': return locator.isChecked();
    case 'expectCount': return locator.count();
    case 'expectAttribute': return locator.getAttribute(step.attribute);
    case 'expectStyle': return locator.evaluate((element, property) => getComputedStyle(element).getPropertyValue(property), step.property);
    case 'expectUrl': {
      const url = new URL(page.url());
      return url.pathname + url.search + url.hash;
    }
    case 'expectCanvas': return locator.evaluate((canvas, kind) => {
      if (!(canvas instanceof HTMLCanvasElement)) return false;
      try {
        const context = canvas.getContext(kind);
        return !!context && (kind === '2d' || !context.isContextLost()) && canvas.width > 0 && canvas.height > 0;
      } catch { return false; }
    }, step.kind);
    default: throw new Error('未知断言');
  }
}

async function executeStep(page, step, timeoutMs) {
  const locator = step.target ? locatorFor(page, step.target) : null;
  switch (step.action) {
    case 'click': await locator.click(); return;
    case 'fill': await locator.fill(step.value); return;
    case 'select': await locator.selectOption(step.value); return;
    case 'check': await locator.setChecked(step.equals); return;
    case 'press': await locator.press(step.key); return;
  }
  const deadline = Date.now() + timeoutMs;
  let actual;
  let lastError;
  do {
    try {
      actual = await actualValue(page, locator, step);
      const matches = step.action === 'expectCanvas' ? actual === true
        : ['expectText', 'expectAttribute', 'expectStyle', 'expectUrl'].includes(step.action) && step.contains !== undefined
          ? typeof actual === 'string' && actual.includes(step.contains)
          : actual === step.equals;
      if (matches) return actual;
      lastError = undefined;
    } catch (error) {
      lastError = error.message;
    }
    if (Date.now() >= deadline) break;
    await new Promise(resolveWait => setTimeout(resolveWait, 50));
  } while (true);
  throw new Error(`${step.action} 预期 ${JSON.stringify(step.contains ?? step.equals ?? true)}，实际 ${JSON.stringify(actual)}${lastError ? '；' + lastError : ''}`);
}

/** Execute explicit browser actions and assertions against a local course copy. */
export async function verifyCourse(inputDirectory, inputPlan, {auditSlides:checkSlides=false}={}) {
  const plan = structuredClone(inputPlan);
  if (!checkPlan(plan)) {
    throw new Error('验证计划格式有误：' + checkPlan.errors.map(error => `${error.instancePath} ${error.message}`).join('\n'));
  }
  const directory = await realpath(resolve(inputDirectory));
  const entries = await entriesFor(directory, plan);
  const timeoutMs = plan.timeoutMs ?? 5000;
  const report = { version: 1, startedAt: new Date().toISOString(), directory, offline: plan.offline !== false, ok: false, tests: [] };
  const preview = await startCourseServer(directory);
  let browser;
  try {
    browser = await launchBrowser(plan.browser);
    for (const [index, test] of plan.tests.entries()) {
      const result = { name: test.name, entry: entries[index], status: 'failed', steps: [], pageErrors: [], requests: [], responses: [], requestFailures: [] };
      report.tests.push(result);
      const context = await browser.newContext({
        viewport: plan.viewport ?? { width: 1366, height: 900 },
        serviceWorkers: 'block'
      });
      try {
        const openedPages = [];
        // Browser-context errors cover scripts that fail before a newly opened
        // page is delivered to its page listener (notably fast popup documents).
        context.on('weberror', event => result.pageErrors.push(`${event.page()?.url() || '窗口'}：${event.error().message}`));
        context.on('page', page => {
          page.setDefaultTimeout(timeoutMs);
          page.setDefaultNavigationTimeout(timeoutMs);
          openedPages.push(page);
        });
        const page = await context.newPage();
        page.setDefaultTimeout(timeoutMs);
        page.setDefaultNavigationTimeout(timeoutMs);
        context.on('response', response => {
          if (response.status() >= 400) result.responses.push({ url: response.url(), status: response.status() });
        });
        context.on('requestfailed', request => {
          result.requestFailures.push({ url: request.url(), error: request.failure()?.errorText || '请求失败' });
        });
        await context.routeWebSocket('**/*', route => {
          const url = new URL(route.url());
          const remote = url.host !== new URL(preview.url).host;
          const blocked = remote && plan.offline !== false;
          if (remote) result.requests.push({ url: url.href, blocked });
          if (blocked) route.close({ code: 1008, reason: '离线验证' });
          else route.connectToServer();
        });
        await context.route('**/*', async route => {
          const url = new URL(route.request().url());
          const remote = ['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol) && url.origin !== new URL(preview.url).origin;
          if (remote) {
            const blocked = plan.offline !== false;
            result.requests.push({ url: url.href, blocked });
            if (blocked) { await route.abort(); return; }
          }
          await route.continue();
        });
        await page.goto(new URL(entries[index], preview.url).href, { waitUntil: 'load' });
        for (const step of test.steps) {
          const started = Date.now();
          const record = { ...step, status: 'failed' };
          result.steps.push(record);
          try {
            const actual = await executeStep(page, step, timeoutMs);
            if (actual !== undefined) record.actual = actual;
            record.status = 'passed';
          } catch (error) {
            record.error = error.message;
            throw error;
          } finally {
            record.durationMs = Date.now() - started;
          }
        }
        // Let immediate scheduled errors settle before the page is closed.
        await page.waitForTimeout(100);
        // A popup can still be loading after the opener's assertions finish. Await
        // every discovered page, including pages opened by another popup, before
        // judging the result. A fixed grace interval alone can miss script errors.
        for (let i = 0; i < openedPages.length; i++) {
          const opened = openedPages[i];
          if (opened.isClosed()) continue;
          try {
            if (opened !== page && opened.url() === 'about:blank') await opened.waitForURL(url => url.href !== 'about:blank', { waitUntil:'load', timeout:timeoutMs });
            await opened.waitForLoadState('load', { timeout: timeoutMs });
          }
          catch (error) { if (!opened.isClosed()) result.pageErrors.push(`${opened.url()}：页面未完成加载：${error.message}`); }
        }
        result.status = result.pageErrors.length || result.responses.length || result.requestFailures.length ||
          result.requests.some(request => request.blocked) ? 'failed' : 'passed';
      } catch (error) {
        result.error = error.message;
      } finally {
        await context.close();
      }
    }
    if(checkSlides)report.layout=await auditSlides(browser,preview.url,{timeoutMs});
    report.ok = report.tests.every(test => test.status === 'passed')&&(!report.layout||report.layout.status==='passed');
    report.finishedAt = new Date().toISOString();
    return report;
  } finally {
    try { await browser?.close(); }
    finally { await preview.close(); }
  }
}
