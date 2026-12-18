import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { redact } from './dsh.js';

export const defaultComplexLimits = Object.freeze({ maxDurationSeconds:1200, maxSteps:64, maxToolCalls:96, maxRepeatedFailures:3 });
export function workloadLimits(settings, task, workload = 'standard') {
  if (!['standard','complex'].includes(workload) || task.readOnly && workload !== 'standard') throw Object.assign(new Error('复杂任务档位仅用于生成或修改材料；请选择有效的运行档位。'), {status:400});
  return workload === 'complex' ? settings.complexLimits : settings.limits;
}
export async function readCheckpoint(cwd, key) {
  let handle;
  try {
    handle = await open(join(cwd,'workshop-progress.json'),'r');
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > 16000) return {value:null, issue:'阶段记录不是普通文件或超过16KB，未采用。'};
    const buffer = Buffer.alloc(16001);
    const {bytesRead} = await handle.read(buffer,0,buffer.length,0);
    if (bytesRead > 16000) return {value:null, issue:'阶段记录超过16KB，未采用。'};
    const raw = buffer.subarray(0,bytesRead).toString('utf8');
    const data = JSON.parse(raw);
    if (!data || !['in_progress','complete'].includes(data.status) || ![data.completed,data.remaining].every(items=>Array.isArray(items)&&items.length<=30&&items.every(item=>typeof item==='string'&&item.length<=500)) || typeof data.nextAction!=='string' || data.nextAction.length>1500 || data.status==='complete'&&data.remaining.length) throw Error('invalid');
    return {raw, value:JSON.parse(redact(JSON.stringify({status:data.status,completed:data.completed,remaining:data.remaining,nextAction:data.nextAction}),key))};
  } catch (error) {
    return {value:null, issue:error.code==='ENOENT'?null:'阶段记录格式无效，源文件保留，未将其作为完成证据。'};
  } finally {await handle?.close();}
}
export function makeHandoff(run, key) {
  return { summary:redact(run.partialText || run.stageSummary || '',key).slice(-6000), checkpoint:run.checkpoint || null,
    artifacts:run.artifacts || null, failure:run.error ? redact(run.error.message,key).slice(0,500) : null,
    versionId:run.recoveredVersionId || run.versionId || null, stoppedBecause:run.error?.code || run.status,
    note:'这是已提交回复与阶段记录的快照，不是自动验证结论。先核对待办对应文件，只继续未完成部分。' };
}
