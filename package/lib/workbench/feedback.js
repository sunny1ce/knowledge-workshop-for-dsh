import { mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { prepareProfile, runDsh, runtimeCli, runtimeReady, redact, normalizeBaseURL } from './dsh.js';
import { readJson, writeJson } from './store.js';
import { inspectPlan } from '../verify.js';
import { acceptanceReport, basicPlan } from '../acceptance.js';
import { validateLimits } from './agent.js';
import { validateRouting, validatePricing } from './insights.js';
import { defaultComplexLimits } from './continuation.js';

const problem = (status, message) => Object.assign(new Error(message), { status });
export function resolveSettings(current, data) {
  const next = { ...current };
  if(data.runLimitsEnabled!==undefined){if(typeof data.runLimitsEnabled!=='boolean')throw problem(400,'运行上限开关需要是布尔值。');next.runLimitsEnabled=data.runLimitsEnabled;}
  if(data.responseMode!==undefined){if(!['fast','deep'].includes(data.responseMode))throw problem(400,'响应模式应为快速响应或深入推理。');next.responseMode=data.responseMode;}
  if (data.baseURL !== undefined) {
    let url;
    try { url = new URL(data.baseURL); } catch { throw problem(400, 'API 地址无效。'); }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw problem(400, '请填写不含凭据或参数的 HTTP(S) API 根地址。');
    next.baseURL = normalizeBaseURL(url.href.replace(/\/$/, ''));
  }
  if (data.model !== undefined) {
    if (typeof data.model !== 'string' || !/^[\w./:-]{1,120}$/.test(data.model)) throw problem(400, '模型名称无效。');
    next.model = data.model;
  }
  if (data.apiKey !== undefined) {
    if (typeof data.apiKey !== 'string' || data.apiKey.length > 2048 || /[\r\n]/.test(data.apiKey)) throw problem(400, 'API Key 格式无效。');
    if (data.apiKey.trim()) next.apiKey = data.apiKey.trim();
  }
  if (data.clearApiKey === true) next.apiKey = '';
  if (data.tokenBudget !== undefined) {
    if (data.tokenBudget !== null && (!Number.isSafeInteger(data.tokenBudget) || data.tokenBudget < 1)) throw problem(400,'每轮 Token 预算应为正整数，留空则不限制。');
    next.tokenBudget = data.tokenBudget;
  }
  if (data.taskModels !== undefined) next.taskModels = validateRouting(data.taskModels);
  if (data.pricing !== undefined) next.pricing = validatePricing(data.pricing);
  if (data.visionModels !== undefined) {
    if (!Array.isArray(data.visionModels) || data.visionModels.length > 20 || data.visionModels.some(model => typeof model !== 'string' || !/^[\w./:-]{1,120}$/.test(model))) throw problem(400, '图像模型列表无效。');
    next.visionModels = [...new Set(data.visionModels)];
  }
  if (data.limits !== undefined) {
    validateLimits(data.limits);
    next.limits = validateLimits({ ...current.limits, ...data.limits });
  }
  if (data.complexLimits !== undefined) {
    validateLimits(data.complexLimits);
    next.complexLimits = validateLimits({...defaultComplexLimits,...current.complexLimits,...data.complexLimits});
  }
  return next;
}

/** Probe the same agent route used for teaching, in an isolated temporary session. */
export async function testConnection({ root, settings, runner, signal }) {
  const config = { ...settings, apiKey: settings.apiKey || process.env.DEEPSEEK_API_KEY };
  if (!config.apiKey) throw problem(400, '请填写 API Key 后测试连接。');
  if (!runner && !await runtimeReady(root)) throw problem(400, '请先运行 npm run setup:dsh 安装备课引擎。');
  const directory = await mkdtemp(join(root, 'connection-'));
  const started = Date.now();
  try {
    const home = runner ? null : await prepareProfile(directory, config);
    const result = await (runner || runDsh)({ cli: runtimeCli(root), cwd: directory, home, settings: config, signal,
      permissionMode: 'read-only', prompt: '这是模型连接测试。请只回复“连接成功”，不要调用任何工具，不要创建或修改文件。', onEvent: () => {} });
    if (!result.text?.trim()) throw new Error('模型未返回文本，请检查接口协议和模型配置。');
    return { ok: true, durationMs: Date.now() - started, testedAt: new Date().toISOString(), message: 'DSH 与模型已完成一次问答。' };
  } catch (error) {
    throw problem(error.status || 502, signal.aborted ? '连接测试已超时或被中止，请检查 API 地址、网络和模型名称。' : redact(error.message, config.apiKey).slice(-3000));
  } finally { await rm(directory, { recursive: true, force: true }); }
}

/** Reports live beside immutable export versions, never inside a published ZIP. */
export function createVerificationService(store) {
  let job = null;
  const reports = course => join(store.root, 'courses', course.id, 'reports');
  const planFile = (course, version) => join(reports(course), version.id + '.plan.json');
  const repairedFile = (course, version) => join(reports(course), version.id + '.repaired.json');
  const reportFile = (course, version) => join(reports(course), version.id + '.report.json');
  async function activePlan(course,version) {
    try { return await readFile(repairedFile(course,version),'utf8'); }
    catch (error) { if(error.code!=='ENOENT')throw error; }
    try { return await readFile(planFile(course,version),'utf8'); }
    catch (error) { if(error.code!=='ENOENT')throw error; return ''; }
  }
  return {
    async snapshot(course, version, raw = null) {
      await mkdir(reports(course), { recursive: true });
      if (raw !== null) {
        await writeFile(planFile(course, version), raw);
        const {error}=await inspectPlan(raw,version.directory);
        version.verification = {status:'pending',scope:'interaction',...(error?{planError:error.message}:{}),
          message:error ? error.message+' 仍可预览，验收时将独立检查页面。' : '已保存本版操作与断言计划，尚未执行。'};
      } else {
        await writeJson(planFile(course,version),basicPlan(version));
        version.verification = {status:'pending',scope:'smoke',message:'没有交互验收计划，将检查页面加载、脚本异常与离线资源。'};
      }
    },
    async start(course, version, {plan,failedOnly=false}={}) {
      if (job) throw problem(409,'已有浏览器验收正在运行，请完成后再试。');
      const startedAt = new Date().toISOString();
      const task = {promise:null,courseId:course.id};
      job = task;
      let inspection,previous;
      try {
        if (plan!==undefined && typeof plan!=='string') throw problem(400,'请提交完整的验收计划 JSON 文本。');
        if (!version.verification) await this.snapshot(course,version);
        inspection=await inspectPlan(plan ?? await activePlan(course,version),version.directory);
        if (plan!==undefined) {
          if (inspection.error) throw problem(400,inspection.error.message);
          await writeJson(repairedFile(course,version),JSON.parse(plan.replace(/^\uFEFF/,'')));
        }
        if (failedOnly===true && plan===undefined) previous=(await readJson(reportFile(course,version),{})).report;
        version.verification={scope:plan!==undefined?'interaction':version.verification.scope,status:'running',startedAt,
          ...(inspection.error?{planError:inspection.error.message}:{}),message:'正在浏览器中执行本版检查。'};
        await store.save(course);
      } catch(error) {job=null; if(version.verification?.status==='running')version.verification.status='failed'; throw error;}
      task.promise=(async()=>{
        try {
          const report=await acceptanceReport(version,inspection,previous);
          const error=inspection.error?.message || report.browserError;
          await writeJson(reportFile(course,version),{report,...(error?{error}:{})});
          const state=version.verification;
          state.status=report.ok?'passed':'failed';
          state.passed=report.tests.filter(test=>test.status==='passed').length;
          state.total=report.tests.length;
          state.message=(error ? error+' ' : '')+(report.browserError?'':(inspection.error?'独立基础检查 ':'')+state.passed+'/'+state.total+' 个用例通过。');
          if (report.layout) state.message+=' 课件版式'+(report.layout.status==='passed'?'通过':'有 '+report.layout.issues.length+' 项问题')+'（'+report.layout.pages+' 页，桌面与小屏）。';
          if (report.layout?.modules?.checked) state.message+=' 模块检查 '+report.layout.modules.checked+' 次，发现 '+report.layout.modules.issues.length+' 项问题。';
          const failures=report.layers.filter(layer=>layer.status==='failed').map(layer=>layer.title);
          if(failures.length)state.message+=' 需要修复'+failures.join('、')+'。';
          state.message+=' '+(report.layers.find(layer=>layer.id==='teaching')?.message||'教学内容仍需教师确认。');
        } catch (error) {
          const message='验收未能完成，请检查本版文件是否可读后重试。';
          try{
            await writeJson(reportFile(course,version),{error:message,diagnostics:[{message:'验收中断',detail:error.message.slice(-2000)}]});
          }finally{Object.assign(version.verification,{status:'failed',message});}
        } finally {
          version.verification.finishedAt=new Date().toISOString();
          await store.save(course);
        }
      })().finally(()=>{if(job===task)job=null;});
      task.promise.catch(()=>{});
    },
    async read(course,version) {
      // Polling may overlap completion while activePlan awaits disk I/O.
      const verification=structuredClone(version.verification || {status:'unavailable',message:'此旧版本没有保存验收计划。'});
      const content=verification.status==='running'?{}:await readJson(reportFile(course,version),{});
      const plan=verification.scope==='interaction'?await activePlan(course,version):undefined;
      return {verification,...content,plan};
    },
    busy:id=>job?.courseId===id,
    close:()=>job?.promise?.catch(()=>{})
  };
}
