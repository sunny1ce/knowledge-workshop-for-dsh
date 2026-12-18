import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const name = 'knowledge-workshop-dsh';
export const inject = ['skills'];

const skillDirectory = fileURLToPath(new URL('../skills/cyber-teaching/', import.meta.url));
const skillPath = join(skillDirectory, 'SKILL.md');
const summary = {
  name: 'cyber-teaching',
  description: 'Use when 网络空间安全教师需要通过对话备课、制作课件/PPT、设计教学 Demo、课堂实验或修改已有教学材料。',
  whenToUse: '教师提出教学设计、课程大纲、学习目标、课件、讲稿、随堂题、算法可视化、密码学实验、协议时序、权限机制演示或教学材料联动修改。',
  invocation: { modelInvocable: true, userInvocable: true },
  source: 'custom',
  provider: name,
  path: skillPath
};

export function apply(ctx) {
  ctx.skills.registerProvider(() => ({
    name,
    async list(options = {}) {
      options.signal?.throwIfAborted();
      return [{ ...summary, rank: 550, locator: skillDirectory }];
    },
    async get(candidate, options = {}) {
      if (candidate.name !== summary.name) return undefined;
      const source = await readFile(skillPath, { encoding: 'utf8', signal: options.signal });
      const content = source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
      return {
        ...summary,
        resourceBase: { kind: 'directory', path: skillDirectory },
        content
      };
    }
  }));
}

export default { name, inject, apply };
