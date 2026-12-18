import {readFile,stat,realpath,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join,relative,isAbsolute,sep,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import JSZip from 'jszip';
import {DOMParser} from '@xmldom/xmldom';
import {validateCourse} from './course.js';
import {assessSlideQuality} from './slide-quality.js';
import {verifyCourse} from './verify.js';
import {textFits} from './slide-fit.js';
import {teachingText} from './teaching-script.js';

export function basicPlan(version) {
  const entries = [{ entry:'presentation.html', title:'课件' }, { entry:'teaching-notes.html', title:'讲稿' }, ...(version.demos || [])];
  return {version:1,offline:true,timeoutMs:5000,tests:entries.map(item => ({
    name:item.title+'加载检查',entry:item.entry,steps:[{action:'expectVisible',target:{selector:item.entry==='presentation.html'?'#slide-1':'body'},equals:true}]
  }))};
}

const first = (node,tag) => node?.getElementsByTagName(tag)[0];
const inch = (node,key) => Number(node?.getAttribute(key))/914400;

// Inspect editable OOXML shapes. Font substitution and actual rendering still need PowerPoint.
async function inspectSlides(directory,course,quality) {
  const pptx = await JSZip.loadAsync(await readFile(join(directory,'slides.pptx')));
  const xml = async name => new DOMParser().parseFromString(await pptx.file(name).async('string'),'application/xml');
  const size = first(await xml('ppt/presentation.xml'),'p:sldSz');
  const width = inch(size,'cx'), height = inch(size,'cy'), issues=[];
  if (!(width>0 && height>0)) throw Error('幻灯片页面尺寸无效。');
  for (let page=1;page<=course.slides.length+1;page++) {
    const doc = await xml('ppt/slides/slide'+page+'.xml');
    if(page>1){
      const slide=course.slides[page-2];
      const expected=teachingText(slide).replace(/\s/g,'');
      const path='ppt/notesSlides/notesSlide'+page+'.xml';
      const notes=pptx.file(path)?await xml(path):null;
      const body=Array.from(notes?.getElementsByTagName('p:sp')||[]).find(shape=>first(shape,'p:ph')?.getAttribute('type')==='body');
      const actual=Array.from(body?.getElementsByTagName('a:t')||[],n=>n.textContent).join('').replace(/\s/g,'');
      if((slide.demoId||slide.blocks?.length)?!actual.startsWith(expected):actual!==expected){
        const issue={page,path,code:'pptx-notes',severity:'error',message:'PPTX 备注与本页讲稿不一致或缺失，请核对并重新导出。'};
        quality.teaching.issues.push(issue);
        quality.issues.push(issue);
      }
    }
    const boxes = [];
    const add = (code,message) => issues.push({page,code,message,suggestion:'请核对本页模板与字号，精简正文或拆分页面。'});
    for (const shape of [...Array.from(doc.getElementsByTagName('p:sp')),...Array.from(doc.getElementsByTagName('p:pic'))]) {
      const xfrm = first(shape,'a:xfrm'), offset = first(xfrm,'a:off'), ext = first(xfrm,'a:ext');
      if (!offset || !ext) continue;
      const x=inch(offset,'x'),y=inch(offset,'y'),w=inch(ext,'cx'),h=inch(ext,'cy');
      if (![x,y,w,h].every(Number.isFinite) || Math.min(x,y,w,h)<-.02 || x+w>width+.02 || y+h>height+.02)
        add('pptx-bounds','PPTX 中有元素超出页面边界。');
      const value=Array.from(shape.getElementsByTagName('a:t'),node=>node.textContent).join('\n');
      if (!value.trim()) continue;
      const font=Number(first(shape,'a:rPr')?.getAttribute('sz'))/100;
      if (font>0 && font<11) add('pptx-font','PPTX 中“'+value.slice(0,12)+'”字号小于 11 磅。');
      if (font>0 && !textFits(value,w,h+.05,font)) add('pptx-fit','PPTX 中“'+value.slice(0,12)+'”可能超出文本框。');
      if (boxes.some(b => Math.min(x+w,b.x+b.w)-Math.max(x,b.x)>.06 && Math.min(y+h,b.y+b.h)-Math.max(y,b.y)>.06))
        add('pptx-overlap','PPTX 中“'+value.slice(0,12)+'”与其他文本框重叠。');
      boxes.push({x,y,w,h});
    }
  }
  return issues;
}

async function inspectFiles(directory,diagnostics,unpacked) {
  const issues=[], display=[];
  let quality,archiveHash;
  function fail(code,message,error) {
    issues.push({code,message,suggestion:'请修复本版材料并重新导出。'});
    if (error) diagnostics.push({message,detail:error.message.slice(0,1000)});
  }
  try {
    const course=validateCourse(JSON.parse(await readFile(join(directory,'course.json'),'utf8')));
    quality=assessSlideQuality(course);
    issues.push(...quality.issues.filter(item=>item.code==='editor-guidance'));
    try {display.push(...await inspectSlides(directory,course,quality));}
    catch (error) {fail('pptx-file','PPTX 文件缺失或页面结构异常。',error);}
  } catch(error) {fail('course-file','课程主文件损坏或必填字段不完整。',error);}
  try {
    const root=await realpath(directory);
    const manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
    const bytes=await readFile(join(root,'course.zip'));
    archiveHash=createHash('sha256').update(bytes).digest('hex');
    const archive=await JSZip.loadAsync(bytes);
    const files=new Set(['course.json','manifest.json','slides.pptx','presentation.html','teaching-notes.html','teaching-notes.md','index.html',...manifest.files]);
    for(const entry of Object.values(archive.files)){
      if(!entry.dir&&(!files.has(entry.name)||entry.unsafeOriginalName!==entry.name))
        fail('archive-extra','离线包包含清单外或路径异常的文件 '+entry.name+'。');
    }
    for (const path of files) {
      try {
        if(typeof path!=='string'||path.split('/').some(p=>!p||p==='.'||p==='..'||/[\\:]/.test(p)))throw Error('清单中的路径无效');
        const file=await realpath(join(root,path)), rel=relative(root,file);
        if(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel)||!(await stat(file)).isFile())throw Error('构建文件位置无效');
        const entry=archive.file(path);
        if(!entry){fail('missing-resource','离线包缺少 '+path+'。');continue;}
        const original=await readFile(file);
        const data=await entry.async('nodebuffer');
        if(!data.length||(/\.(?:html|js|json|md)$/i.test(path)&&!data.toString().trim())){
          fail('archive-empty','离线包中的 '+path+' 内容为空。');continue;
        }
        if(!data.equals(original)){fail('archive-mismatch','离线包中的 '+path+' 与本次构建不一致，可能损坏或混入旧版。');continue;}
        if(['course.json','manifest.json','checks.json','slide-quality.json'].includes(path))JSON.parse(data.toString());
        const dest=join(unpacked,path);
        await mkdir(dirname(dest),{recursive:true});
        await writeFile(dest,data,{flag:'wx'});
      }catch(error){fail('archive-entry','无法核验离线包中的 '+path+'，'+error.message.slice(0,180)+'。',error);}
    }
  } catch(error) {fail('archive','课程清单或离线压缩包不完整。',error);}
  return {issues,display,quality,archiveHash};
}

export async function acceptanceReport(version,inspection,previous) {
  const diagnostics = inspection.error ? [inspection.error] : [];
  const plan = inspection.plan || basicPlan(version);
  const key=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  const unpacked=await mkdtemp(join(tmpdir(),'workshop-archive-'));
  try {
    return await inspectDelivery(version,inspection,previous,plan,key,diagnostics,unpacked);
  } finally {
    await rm(unpacked,{recursive:true,force:true,maxRetries:3});
  }
}

async function inspectDelivery(version,inspection,previous,plan,key,diagnostics,unpacked){
  const files=await inspectFiles(version.directory,diagnostics,unpacked);
  const reuse=!!files.archiveHash && previous?.archiveHash===files.archiveHash && previous?.planHash===key && previous.versionId===version.id && previous.tests.length===plan.tests.length && !inspection.error;
  const indexes=plan.tests.map((_,i)=>i).filter(i=>!reuse || previous.tests[i].status!=='passed');
  const checkLayout=!reuse || previous.layout?.status!=='passed';
  let browserError;
  let report={version:1,tests:[],startedAt:new Date().toISOString(),offline:true};
  try {
    if(files.issues.length)throw Error('离线包未通过文件核验，已停止运行。');
    if (indexes.length || checkLayout) {
      report=await verifyCourse(unpacked,{...plan,offline:true,tests:indexes.length ? indexes.map(i=>plan.tests[i]) : plan.tests.slice(0,1)},{auditSlides:checkLayout});
    }
    if (reuse) {
      const rerun=report.tests;
      report.tests=previous.tests.map((test,i)=>indexes.includes(i) ? rerun[indexes.indexOf(i)] : {...test,retained:true});
      if (!checkLayout) report.layout=previous.layout;
    }
  } catch(error) {
    browserError=files.issues.length?'请在创作工坊重新导出完整离线包后再验收。':'浏览器检查无法运行，请检查本机浏览器和课件入口后重试。';
    diagnostics.push({message:browserError,detail:error.message.slice(0,2000)});
  }
  const display=[...files.display,...(report.layout?.issues || []).map(issue=>({...issue,suggestion:'请在对应屏幕宽度下检查本页布局、资源和显示状态。'}))];
  const interactions=[];
  if (inspection.error) interactions.push({code:'invalid-plan',message:inspection.error.message,suggestion:'单独修复本版计划后重验，原文件已保留。'});
  for (const test of report.tests.filter(t=>t.status!=='passed')) {
    const page=Number(test.entry.match(/#slide-(\d+)/)?.[1]) || undefined;
    interactions.push({page,code:'browser-case',message:test.name+' 未通过。',suggestion:'请检查页面、操作目标和预期结果，修复后重新验收。'});
    if(test.error) diagnostics.push({message:test.name,detail:test.error.slice(0,2000)});
  }
  const teaching=files.quality?.teaching;
  const editorial=files.quality?.issues.filter(i=>i.code!=='editor-guidance') || [];
  const conflicts=teaching?.issues.filter(i=>i.severity==='error')||[];
  const pages=list=>list.length?'（第 '+[...new Set(list)].join('、')+' 页）':'';
  const coverage=teaching?'已核算 '+teaching.checked+' 项'+pages(teaching.checkedPages)+'，发现冲突 '+conflicts.length+' 处'+pages(conflicts.map(i=>i.page))+
    '，待人工核对 '+teaching.manual.length+' 项'+pages(teaching.manual.map(i=>i.page))+'。'+
    (teaching.checked?'':'未核算任何结论，请教师复核。')+'专业结论仍需教师确认。':'未读取到教学内容。';
  for(const item of teaching?.manual||[])editorial.push({...item,code:'manual-review',message:item.reason,severity:'review'});
  const layers=[
    {id:'files',title:'文件完整性',status:files.issues.length?'failed':'passed',issues:files.issues},
    {id:'display',title:'展示质量',status:browserError?'unavailable':report.layout?.status==='failed'?'failed':display.length?'suggestion':'passed',issues:display,
      message:'已检查网页布局与 PPTX 文件结构。实际字体和投影效果仍需在 PowerPoint 中确认。'},
    {id:'interaction',title:'交互功能',status:interactions.length?'failed':browserError?'unavailable':version.verification.scope==='smoke'?'pending':'passed',issues:interactions},
    {id:'teaching',title:'教学内容',status:!teaching?'unavailable':editorial.some(i=>i.severity==='error')?'failed':editorial.some(i=>i.severity!=='review')?'suggestion':'review',issues:editorial,
      message:coverage}
  ];
  const ok=!layers.some(layer=>['failed','unavailable'].includes(layer.status));
  return {...report,ok,versionId:version.id,planHash:key,archiveHash:files.archiveHash,diagnostics,layers,teaching,finishedAt:new Date().toISOString(),browserError};
}
