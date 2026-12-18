import { createHash } from 'node:crypto';
import { tasks } from './agent.js';
import { scopeVersion } from './scope.js';

const bad = message => Object.assign(new Error(message), { status: 400 });
export function validateRouting(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !tasks.some(task => task.id === key))) throw bad('任务模型配置无效。');
  for (const model of Object.values(value)) if (typeof model !== 'string' || (model && !/^[\w./:-]{1,120}$/.test(model))) throw bad('任务模型名称无效。');
  return { ...value };
}
export function validatePricing(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 20) throw bad('价格配置无效。');
  for (const [model, prices] of Object.entries(value)) {
    if (!/^[\w./:-]{1,120}$/.test(model) || !prices || typeof prices !== 'object' || Array.isArray(prices) || Object.keys(prices).some(key => !['input', 'output', 'cachedInput', 'cacheWrite', 'currency', 'inputAccounting'].includes(key)) || !['CNY', 'USD'].includes(prices.currency)) throw bad('价格配置需包含有效模型、币种与单价。');
    if (prices.inputAccounting !== undefined && !['total', 'uncached'].includes(prices.inputAccounting)) throw bad('输入计量口径应为total（含缓存）或uncached（不含缓存）。');
    for (const key of ['input', 'output', 'cachedInput', ...(prices.cacheWrite !== undefined ? ['cacheWrite'] : [])]) if (!Number.isFinite(prices[key]) || prices[key] < 0 || prices[key] > 100000) throw bad('每百万Token单价需为非负数。');
  }
  return structuredClone(value);
}
export function modelRoute(settings, task) {
  const model = settings.taskModels?.[task.id] || (['light','complex'].includes(task.id) && settings.taskModels?.generate) || settings.model;
  const key = createHash('sha256').update(JSON.stringify([settings.baseURL, model, settings.responseMode || 'fast',scopeVersion])).digest('hex').slice(0, 20);
  return { model, key, vision: Boolean(settings.visionModels?.includes(model)) };
}
export function createMeter() {
  const seen = new Set(), signatures = new Set();
  let calls = 0, duplicates = 0, ended = 0, missing = false, requests = 0;
  const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  return {
    event(event) {
      if (event.type === 'tool_call') {
        calls++;
        const hash = createHash('sha256').update(JSON.stringify([event.tool || event.name || event.toolName, event.input ?? null])).digest('hex');
        if (signatures.has(hash)) duplicates++; signatures.add(hash);
      }
      if (event.type === 'status' && event.phase === 'step_end') {
        const key = event.turn !== undefined && event.step !== undefined ? `${event.turn}/${event.step}` : null;
        if (key && seen.has(key)) return;
        if (key) seen.add(key); ended++;
        if (event.usage) requests++;
        for (const field of Object.keys(usage)) {
          const count = event.usage?.[field];
          if (Number.isSafeInteger(count) && count >= 0) usage[field] += count;
          else if (field !== 'cacheWriteTokens' || count !== undefined) missing = true;
        }
      }
    },
    finish(run, pricing) {
      const complete = ended > 0 && !missing && ended === run.stepCount && ['completed','staged'].includes(run.status);
      const result = { modelRequests:requests, durationMs: Math.max(0, (Date.parse(run.finishedAt) || Date.now()) - Date.parse(run.startedAt)), firstReplyMs: run.firstReplyAt ? Math.max(0, Date.parse(run.firstReplyAt) - Date.parse(run.startedAt)) : null,
        repeatedToolCalls: duplicates, repeatedToolRate: calls ? duplicates / calls : 0, usage: { ...usage, complete, source: 'DSH step_end · 服务商用量', recordedSteps: ended }, estimatedCost: null };
      const accounting = pricing?.inputAccounting;
      const uncached = usage.inputTokens - (accounting === 'total' ? usage.cacheReadTokens + usage.cacheWriteTokens : 0);
      if (complete && ['total', 'uncached'].includes(accounting) && uncached >= 0 && (!usage.cacheWriteTokens || Number.isFinite(pricing.cacheWrite))) result.estimatedCost = { amount: (uncached * pricing.input + usage.cacheReadTokens * pricing.cachedInput + usage.cacheWriteTokens * (pricing.cacheWrite || 0) + usage.outputTokens * pricing.output) / 1e6, currency: pricing.currency, pricing: { ...pricing }, label: '按本轮单价与输入计量口径快照估算，非服务商账单' };
      return result;
    }
  };
}
export function validateReview(data) {
  const fields = ['accuracy', 'pedagogy', 'usability'];
  if (!data || typeof data !== 'object' || fields.some(key => !Number.isInteger(data[key]) || data[key] < 1 || data[key] > 5) || typeof (data.comment ?? '') !== 'string' || (data.comment || '').length > 3000 || typeof data.approved !== 'boolean') throw bad('请填写三项1–5分评分、核对状态及不超过3000字的意见。');
  return { ...Object.fromEntries(fields.map(key => [key, data[key]])), comment: (data.comment || '').trim(), approved: data.approved, updatedAt: new Date().toISOString(), author: '本机教师' };
}
export function summarize(courses, filters = new URLSearchParams()) {
  const runs = courses.flatMap(course => {
    const roots = new Map();
    return (course.runHistory || []).map(run => {
      const groupId = run.groupId || roots.get(run.continuationOf) || run.continuationOf || run.id;
      roots.set(run.id, groupId);
      return {...run, groupId, courseId:course.id, courseTitle:course.title};
    });
  }).filter(run => (!filters.get('course') || filters.get('course') === run.courseId)
    && (!filters.get('task') || filters.get('task') === run.task?.id)
    && (!filters.get('model') || filters.get('model') === run.model)
    && (!filters.get('from') || Date.parse(run.startedAt) >= Date.parse(filters.get('from')))
    && (!filters.get('until') || Date.parse(run.startedAt) < Date.parse(filters.get('until'))));
  const sessions = new Map();
  for (const run of runs) {
    const key = run.courseId + '/' + run.groupId;
    const total = sessions.get(key) || { groupId:run.groupId, courseId:run.courseId, courseTitle:run.courseTitle, task:run.task?.label, sends:0, modelRequests:0, tools:0, steps:0, durationMs:0, costs:{}, unpriced:0, usage:{} };
    total.sends++;
    total.modelRequests += run.metrics?.modelRequests ?? run.metrics?.usage?.recordedSteps ?? 0;
    total.tools += run.toolCount || 0;
    total.steps += run.stepCount || 0;
    total.durationMs += run.metrics?.durationMs || 0;
    for (const field of ['inputTokens','outputTokens','cacheReadTokens','cacheWriteTokens']) total.usage[field] = (total.usage[field] || 0) + (run.metrics?.usage?.[field] || 0);
    const cost = run.metrics?.estimatedCost;
    if (cost) total.costs[cost.currency] = (total.costs[cost.currency] || 0) + cost.amount;
    else total.unpriced++;
    sessions.set(key,total);
  }
  const groups = tasks.map(task => {
    const items = runs.filter(run => run.task?.id === task.id);
    const replies = items.filter(run => run.metrics?.firstReplyMs !== null && run.metrics?.firstReplyMs !== undefined);
    return { task: task.label, count: items.length, completed: items.filter(run => run.status === 'completed').length, successRate: items.length ? items.filter(run => run.status === 'completed').length / items.length : null,
      averageDurationMs: items.length ? items.reduce((sum, run) => sum + (run.metrics?.durationMs || 0), 0) / items.length : null, averageFirstReplyMs: replies.length ? replies.reduce((sum, run) => sum + run.metrics.firstReplyMs, 0) / replies.length : null };
  });
  return { groups, sessions:[...sessions.values()], runs: runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt)), note: '每次教师发送记为一轮。模型请求按返回用量的步骤计数，不含未上报的请求或重试。估算依据各轮单价，实际费用以服务商账单为准。' };
}
