import {realpath,readFile} from 'node:fs/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import {isCompleteHtml} from './demo-check.js';

function pathOK(path) {
  if (path && /(^\/|\\|:|[?#]|(?:^|\/)\.{1,2}(?:\/|$)|\/\/)/.test(path)) throw Error('模块文件必须是课程内相对路径。');
}
function plain(value) {
  const text=JSON.stringify(value||{});
  if (Buffer.byteLength(text)>16384 || /<\s*\/?\s*[a-z]|javascript\s*:|"(?:__proto__|prototype|constructor)"\s*:/i.test(text))
    throw Error('模块参数仅接受 16 KB 以内的普通 JSON 数据。');
}
export function validateModules(course,unique,resources) {
  const modules=course.modules||[],ids=unique(modules,'模块');
  for (const m of modules) {
    if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(m.id)) throw Error('模块标识不能使用保留文件名。');
    const steps=unique(m.steps,'步骤');
    for(const id of Object.keys(m.snapshot?.states||{}))if(!steps.has(id))throw Error('快照未对应有效步骤。');
    plain(m.props); plain(m.state?.initial);
    if(m.snapshot?.stateId&&!steps.has(m.snapshot.stateId))throw Error('模块快照步骤不存在。');
    if(m.snapshot?.base64&&m.snapshot.file)throw Error('快照来源重复。');
    pathOK(m.snapshot?.file);
    if(m.source){
      if(['hint','explanation','quiz'].includes(m.kind)||m.runtime?.mode==='native')throw Error('文本模块不能附加脚本。');
      pathOK(m.source.htmlFile);
      if(m.source.html&&!isCompleteHtml(m.source.html))throw Error('模块需要完整的 HTML 文档。');
      resources({...m.source,id:m.id});
      for(const r of m.source.resources||[])pathOK(r.file);
    }else if(m.runtime?.mode==='iframe'||!['hint','explanation','quiz'].includes(m.kind))throw Error('交互模块需要提供 HTML 来源。');
    if(m.kind==='quiz'&&(!Array.isArray(m.props?.choices)||!m.props.choices.length||!m.props.choices.every(c=>typeof c==='string')))throw Error('测验模块需要提供 choices 选项。');
  }
  for (const demo of course.demos) for(const id of demo.modules||[])if(!ids.has(id))throw Error('演示引用了不存在的模块。');
  for (const slide of course.slides) {
    unique(slide.blocks||[],'块');
    const frames=[];
    if(slide.blocks?.some(b=>b.frame)&&slide.blocks.some(b=>!b.frame))throw Error('同一页的模块需统一使用自动或手动排版。');
    for(const b of slide.blocks||[]) {
      if(b.frame){
        const {x,y,w,h}=b.frame;
        if(x+w>12||y+h>12)throw Error('模块超出画布，请调整位置或使用自动排版。');
        if(frames.some(f=>x<f.x+f.w&&f.x<x+w&&y<f.y+f.h&&f.y<y+h))throw Error('画布中的模块重叠，请调整位置。');
        frames.push(b.frame);
      }
      const m=modules.find(x=>x.id===b.moduleId);
      if(!m)throw Error('页面 '+slide.id+' 引用了不存在的模块 '+b.moduleId);
      plain(b.propsOverride);
      if(b.stepRange){
        const [a,z]=b.stepRange.map(id=>m.steps.findIndex(s=>s.id===id));
        if(a<0||z<a) throw Error('模块 '+m.id+' 步骤范围无效。');
      }
    }
  }
  const t=course.templateRef;
  if(t)for(const layout of Object.values(t.layoutMap)){
    const {width,height}=t.tokens;
    if(width<3||height<3)throw Error('模板尺寸过小。');
    for(const b of [layout.title,layout.body,layout.obj,layout.pic,layout.footer?.box,layout.logo?.box].filter(Boolean))
      if(b.x+b.w>width+.02||b.y+b.h>height+.02)throw Error('模板占位符超出页面。');
  }
}

export function assertInline(modules) {
  if(modules?.some(m=>m.source?.htmlFile||m.snapshot?.file||m.source?.resources?.some(r=>r.file))) throw Error('模块需先用 loadCourse 加载，导入文件只能包含内嵌资源。');
}
export async function loadModules(modules,dir) {
  if(!modules?.length)return;
  const root=await realpath(dir);
  async function load(item,key,name) {
    if(!item?.[key])return;
    const full=await realpath(resolve(root,item[key])),rel=relative(root,full);
    if(!rel||rel.startsWith('..')||isAbsolute(rel))throw Error('模块文件超出课程目录。');
    item[name]=await readFile(full,name==='html'?'utf8':'base64');
    delete item[key];
  }
  for(const m of modules) {
    await load(m.source,'htmlFile','html');
    await load(m.snapshot,'file','base64');
    for(const r of m.source?.resources||[])await load(r,'file','base64');
  }
}
