import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { parse } from 'parse5';
import { readJson, writeJson } from './store.js';
import { domains } from './knowledge.js';

const bad = message => Object.assign(new Error(message), { status: 400 });
export function plainText(text, format = 'text') {
  if (format !== 'html') return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const visit = node => ['script', 'style', 'template', 'noscript'].includes(node.tagName) ? '' : node.nodeName === '#text' ? node.value : (node.childNodes || []).map(visit).join(' ') + (/^(p|div|li|h[1-6]|br|tr)$/.test(node.tagName) ? '\n' : '');
  return visit(parse(text)).replace(/[ \t]+/g, ' ').replace(/\n +/g, '\n').trim();
}
function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw bad('资料需要是一个对象。');
  const result = {};
  for (const [key, max] of Object.entries({ title: 180, text: 400000, version: 120, source: 1500, license: 400, publishedAt: 40 })) {
    if (typeof (data[key] ?? '') !== 'string' || (data[key] || '').length > max || (data[key] || '').includes('\0')) throw bad(`资料 ${key} 格式无效或过长。`);
    result[key] = (data[key] || '').trim();
  }
  if (!result.title || !result.text) throw bad('资料标题和正文不能为空。');
  if (!domains.some(item => item.id === data.domain)) throw bad('请选择有效的学科方向。');
  if (!['reference', 'course', 'experiment'].includes(data.kind)) throw bad('请选择权威参考、课程资料或实验资源。');
  if (result.source) { let url; try { url = new URL(result.source); } catch { throw bad('来源应为 HTTP(S) URL，可留空。'); } if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw bad('来源应为不含凭据的 HTTP(S) URL。'); }
  if (result.publishedAt && (!/^\d{4}-\d{2}-\d{2}$/.test(result.publishedAt) || !Number.isFinite(Date.parse(result.publishedAt)) || new Date(result.publishedAt).toISOString().slice(0,10) !== result.publishedAt)) throw bad('资料日期应为真实的 YYYY-MM-DD 日期。');
  if (!['text', 'html'].includes(data.format ?? 'text')) throw bad('不支持的资料格式。');
  const text = plainText(result.text, data.format);
  if (!text.trim()) throw bad('资料没有可读正文，脚本或样式不能作为全文资料。');
  return { ...result, text, domain: data.domain, kind: data.kind };
}
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
export function terms(value) {
  const text = value.toLowerCase();
  return [...new Set([...segmenter.segment(text)].filter(part => part.isWordLike).map(part => part.segment))].filter(word => word.length > 1 || /[a-z0-9]/.test(word));
}
export function searchDocuments(documents, query, { domain, limit = 6, preferredDomains=[] } = {}) {
  const words = terms(query).slice(0, 60);
  if (!words.length) return [];
  const hits = [];
  for (const doc of documents.filter(doc => doc.active !== false && (!domain || doc.domain === domain))) {
    const revision = doc.revisions.at(-1);
    for (let start = 0, chunk = 0; start < revision.text.length; start += 650, chunk++) {
      const snippet = revision.text.slice(start, start + 850);
      const content = snippet.toLowerCase(), title = revision.title.toLowerCase();
      const matched = words.filter(word => content.includes(word) || title.includes(word));
      if (!matched.length) continue;
      const score = matched.reduce((sum, word) => sum + (content.includes(word) ? 2 : 0) + (title.includes(word) ? 3 : 0), 0) / Math.sqrt(words.length)*(preferredDomains.includes(doc.domain)?1.25:1);
      hits.push({ citation: `K-${doc.id}-r${revision.number}-c${chunk + 1}`, documentId: doc.id, revision: revision.number, title: revision.title, domain: doc.domain, kind: doc.kind, version: revision.version, source: revision.source, license: revision.license, publishedAt: revision.publishedAt, updatedAt: revision.updatedAt, snippet, score });
    }
  }
  const perDoc = new Map();
  return hits.sort((a, b) => b.score - a.score || a.citation.localeCompare(b.citation)).filter(hit => { const count = perDoc.get(hit.documentId) || 0; perDoc.set(hit.documentId, count + 1); return count < 2; }).slice(0, Math.min(8, limit));
}

export async function openLibrary(root) {
  await mkdir(root, { recursive: true });
  const file = join(root, 'knowledge.json');
  let documents = await readJson(file, []), queue = Promise.resolve();
  for (const doc of documents) for (const revision of doc.revisions) {
    revision.domain ??= doc.domain;
    revision.kind ??= doc.kind;
  }
  const update = action => {
    const result = queue.catch(() => {}).then(async () => {
      const next = structuredClone(documents);
      const value = action(next);
      if (JSON.stringify(next).length > 12000000) throw bad('资料库已达本地容量上限，请停用或精简资料。');
      await writeJson(file, next); documents = next;
      return value;
    });
    queue = result; return result;
  };
  return {
    list: () => documents.map(doc => { const revision = doc.revisions.at(-1); const { text, ...meta } = revision; return { id: doc.id, domain: doc.domain, kind: doc.kind, active: doc.active, ...meta, characters: text.length, revisionCount: doc.revisions.length }; }),
    search: (query, options) => searchDocuments(documents, query, options),
    get(id, number) { const doc = documents.find(item => item.id === id); if (!doc) return null; return { ...doc, revisions: doc.revisions.filter(r => number === undefined || r.number === number) }; },
    save(data, id) {
      const input = validate(data);
      return update(next => {
        const digest = createHash('sha256').update(JSON.stringify(input)).digest('hex');
        const duplicate = !id && next.find(item => item.revisions.at(-1)?.digest === digest);
        if (duplicate) return { id: duplicate.id, revision: duplicate.revisions.at(-1).number, unchanged: true };
        let doc = id ? next.find(item => item.id === id) : null;
        if (id && !doc) throw Object.assign(new Error('资料不存在。'), { status: 404 });
        if (!doc) { if (next.length >= 1000) throw bad('资料库最多保存1000份文档。'); doc = { id: randomUUID(), active: true, domain: input.domain, kind: input.kind, revisions: [] }; next.push(doc); }
        const { domain, kind, ...revision } = input;
        if (doc.revisions.at(-1)?.digest === digest) return { id: doc.id, revision: doc.revisions.at(-1).number, unchanged: true };
        if (doc.revisions.length >= 100) throw bad('单份资料最多保存100个修订。');
        doc.domain = domain; doc.kind = kind;
        doc.revisions.push({ ...revision, domain, kind, digest, number: doc.revisions.length + 1, updatedAt: new Date().toISOString() });
        return { id: doc.id, revision: doc.revisions.length };
      });
    },
    setActive(id, active) { if (typeof active !== 'boolean') throw bad('资料启用状态无效。'); return update(next => { const doc = next.find(item => item.id === id); if (!doc) throw Object.assign(new Error('资料不存在。'), { status: 404 }); doc.active = active; return { id, active }; }); },
    close: () => queue.catch(() => {})
  };
}
