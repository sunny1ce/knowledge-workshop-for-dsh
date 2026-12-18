import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {validatePortable} from './teaching.js';
import {inferSubject} from './subject-classification.js';
import {parseSlideTemplate} from '../slide-template.js';
import {referencedModules} from '../../web/focus/experiment-plan.js';

export async function templateFromUpload(upload){
  if(typeof upload?.name!=='string'||typeof upload.base64!=='string'||upload.name.length>240) throw Error('请选择 PPTX 文件。');
  const bytes=Buffer.from(upload.base64,'base64');
  return {bytes,template:await parseSlideTemplate(bytes,upload.name)};
}
function normalize(value,origin){
  const {topic,prerequisites,durationMinutes,kind,knownAnswers,curriculumTags,modules}=value;
  if(![topic,prerequisites,kind].every(x=>typeof x==='string'&&x.trim()&&x.length<=120)||
    ![knownAnswers,curriculumTags].every(x=>Array.isArray(x)&&x.length&&x.every(s=>typeof s==='string'&&s.trim()&&s.length<=400))||
    !Number.isInteger(durationMinutes)||durationMinutes<1||durationMinutes>120||!modules?.length)throw Error('实验需含主题、先修知识、时长、类型、已知答案、课程标签及模块。');
  const pages=value.pages;
  if(pages!==undefined&&(!Array.isArray(pages)||!pages.length||pages.some(p=>!p||!Array.isArray(p.blocks)||!p.blocks.length)))
    throw Error('实验编排必须包含有模块的页面。');
  const plan=pages?.map(({blocks,minutes,flow,title})=>({blocks,minutes,...(title!==undefined?{title}:{}),...(flow!==undefined?{flow}:{})}));
  validatePortable({schemaVersion:1,id:'micro',title:topic,audience:'本科生',prerequisites,objectives:[topic],durationMinutes,modules,demos:[],
    slides:plan?.map((p,i)=>({...p,id:'observe-'+(i+1),kind:'demo',title:p.title??topic,bullets:[],notes:''}))??
      [{id:'intro',kind:'content',title:topic,bullets:['观察实验现象'],minutes:durationMinutes,notes:topic}]});
  const used=plan?referencedModules(modules,plan):modules;
  const subject=inferSubject({title:curriculumTags.join(' ')+' '+topic});
  return {topic,prerequisites,durationMinutes,kind:plan?used[0].kind:kind,knownAnswers,curriculumTags,
    ...(plan?{pages:plan}:{}),modules:used.map(m=>({...m,origin})),subject:subject.subjectId};
}
export async function experiments(root,packageRoot,body){
  const local=join(root,'experiments');
  if(body){
    const entry=normalize(body,'teacher'),id=randomUUID();
    await mkdir(local,{recursive:true});await writeFile(join(local,id+'.json'),JSON.stringify(entry,null,2),{flag:'wx'});
    return {saved:id};
  }
  const items=[],warnings=[];
  for(const [dir,origin] of [[join(packageRoot,'examples','experiments'),'builtin'],[local,'teacher']]){
    const files=await readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code!=='ENOENT')throw e;return [];});
    for(const f of files.filter(f=>f.isFile()&&f.name.endsWith('.json'))){
      try{
        const value=JSON.parse(await readFile(join(dir,f.name),'utf8'));
        if(origin==='builtin'&&['binary.json','vector.json'].includes(f.name)){
          const m=value.modules[0],states={};
          for(const step of m.steps)states[step.id]=await readFile(join(dir,'snapshots',m.id+'-'+step.id+'.png'),'base64');
          m.snapshot={states};
        }
        items.push({...normalize(value,origin),id:origin+'-'+f.name.slice(0,-5),origin});
      }catch{warnings.push(f.name+' 格式无效');}
    }
  }
  return {items,warnings};
}
