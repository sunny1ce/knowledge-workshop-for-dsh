import {sample} from './sample.js';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {apply as registerSkill, name, inject} from '../lib/index.js';
export {name,inject};

function text(value,limit,label){
  if(typeof value!=='string'||!value.trim()||value.length>limit)throw Error(label+'不能为空或超过 '+limit+' 字。');
  return value.trim();
}

// Accept teaching content only. DSH cannot supply server paths, URLs, scripts or credentials.
export function lesson(args){
  if(!args?.title&&!args?.slides)throw Error('未收到完整课件。请先生成两页简短内容，再提供课名、对象、目标、逐页要点与讲稿，或请教师选择内置示例。');
  const title=text(args.title,70,'课名'),audience=text(args.audience,80,'授课对象');
  if(!Array.isArray(args.slides)||args.slides.length<2||args.slides.length>40)throw Error('请提供 2 至 40 页课件。');
  const slides=args.slides.map((page,i)=>{
    if(!Array.isArray(page?.bullets)||page.bullets.length<1||page.bullets.length>5)throw Error('每页需要 1 至 5 条要点。');
    if(!Number.isInteger(page.minutes)||page.minutes<1||page.minutes>60)throw Error('每页时长应为 1 至 60 分钟的整数。');
    return {id:'slide-'+(i+1),title:text(page.title,48,'页标题'),kind:i===args.slides.length-1?'summary':'content',
      minutes:page.minutes,bullets:page.bullets.map(x=>text(x,80,'要点')),notes:text(page.notes,1200,'教师讲稿')};
  });
  const durationMinutes=slides.reduce((n,s)=>n+s.minutes,0);
  if(durationMinutes>120)throw Error('总时长超过 120 分钟，请拆成两节课。');
  return {schemaVersion:1,id:'lesson-'+randomUUID(),title,audience,prerequisites:'按授课对象的先修知识安排',
    objectives:[text(args.objective,90,'教学目标')],durationMinutes,slides,demos:[]};
}

export function createWorkshop(root=resolve(process.env.KNOWLEDGE_WORKSHOP_HOME||join(homedir(),'.knowledge-workshop','dsh'))){
  let pending,closed=false;
  async function start(){
    const {startWorkbench}=await import('../lib/workbench/server.js');
    const {startLocalCampus}=await import('../lib/campus/launch.js');
    let campus;
    const app=await startWorkbench({root,port:0,defaultView:'focus',unified:true,campusUrl:()=>campus?.url||null});
    try{
      campus=await startLocalCampus({root:join(root,'campus'),port:0,previewPort:0,workshop:app.workshop,workbenchURL:app.url+'focus/'});
      return {app,campus};
    }catch(error){await app.close();throw error;}
  }
  async function ready(){
    if(closed)throw Error('插件已卸载。');
    pending??=start().catch(error=>{pending=undefined;throw error;});
    const instance=await pending;
    if(closed)throw Error('插件已卸载。');
    return instance;
  }
  return {
    async open(){
      const {app,campus}=await ready();
      return '知识点工坊已在本机启动。打开创作工坊 '+app.url+'focus/lab/ 或教学管理 '+campus.url+' 。首次使用可直接创建课件，使用工作台内的 AI 需另配模型。请保持 DSH 运行。';
    },
    async create(args,signal){
      const course=lesson(args);
      signal?.throwIfAborted();
      const {app}=await ready();
      const response=await fetch(app.url+'api/courses/import',{method:'POST',headers:{'Content-Type':'application/json',Origin:new URL(app.url).origin},body:JSON.stringify({course,composed:true}),signal});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'课件保存失败，请查看工作台。');
      const id=encodeURIComponent(result.course.id);
      return '已新建《'+course.title+'》，共 '+course.slides.length+' 页，'+course.durationMinutes+' 分钟。编辑与试讲 '+app.url+'focus/lab/?course='+id+' ，查看与导出 '+app.url+'focus/?course='+id+' 。尚未向学生发布。';
    },
    async close(){
      if(closed)return;closed=true;
      const instance=await pending?.catch(()=>null);
      if(instance)try{await instance.campus.close();}finally{await instance.app.close();}
    }
  };
}
const string={type:'string'};
const slide={type:'object',additionalProperties:false,required:['title','bullets','notes','minutes'],
  properties:{title:string,bullets:{type:'array',items:string},notes:string,minutes:{type:'integer'}}};
function tool(name,description,properties,run){
  return {name,description,parameters:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
    output:{schema:{type:'object',properties:{message:string},required:['message'],additionalProperties:false},
      render:(_args,result)=>[{type:'text',text:result.message}]},
    async execute(args,exec){exec?.signal?.throwIfAborted();return {message:await run(args,exec?.signal)};}};
}
export function apply(ctx){
  registerSkill(ctx);
  ctx.inject(['tools'],scope=>{
    const workshop=createWorkshop();
    scope.effect(()=>()=>workshop.close());
    scope.tools.register(tool('workshop_open','教师明确要求打开知识点工坊、编辑器或教学管理时，启动本机工作台并返回入口。',{},()=>workshop.open()));
    scope.tools.register(tool('workshop_try_sample','教师明确要求试用内置示例时，新建一份 15 分钟的计算机网络示例课件。无需提供教学数据，不覆盖已有课件。',{},(_,signal)=>workshop.create(sample,signal)));
    scope.tools.register(tool('workshop_create_lesson','仅在教师要求生成或保存课件时创建新项目。title 课名，audience 授课对象，objective 教学目标。slides 按顺序提供 2–40 页，每页 title、bullets（1–5 条）、notes 教师讲稿、minutes 整数分钟。总计不超过 120 分钟。不会覆盖、发布或调用模型。',{title:string,audience:string,objective:string,slides:{type:'array',items:slide}},(args,signal)=>workshop.create(args,signal)));
  });
}
export default {name,inject,apply};
