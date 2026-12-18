// Keep definitions unique, but retain every use of a module in teaching order.
export function experimentPlan(draft){
 const pages=draft.slides.filter(s=>s.blocks?.length).map(({blocks,flow,minutes,title})=>
   structuredClone({blocks,minutes,...(title?.trim()?{title:title.trim()}:{}),...(flow?{flow}:{})}));
 if(!pages.length)throw Error('请先在课件中添加至少一个实验或题目。');
 const modules=referencedModules(draft.modules,pages);
 const total=pages.reduce((sum,p)=>sum+p.minutes,0);
 const durationMinutes=Math.min(total,120);
 if(total>durationMinutes){
   let remaining=durationMinutes;
   pages.forEach((p,i)=>{
     p.minutes=Math.min(remaining-(pages.length-i-1),Math.max(1,Math.round(p.minutes*durationMinutes/total)));
     if(i===pages.length-1)p.minutes=remaining;
     remaining-=p.minutes;
   });
 }
 return {pages,modules,kind:modules[0].kind,durationMinutes};
}

export function referencedModules(modules,pages){
 const definitions=new Map(modules.map(m=>[m.id,m])),used=new Map();
 for(const page of pages){
   for(const {moduleId} of page.blocks){
     if(!definitions.has(moduleId))throw Error('页面引用的模块不存在，请检查课件。');
     used.set(moduleId,definitions.get(moduleId));
   }
 }
 return [...used.values()];
}

function legacyPages({modules,durationMinutes}){
 const [first,...rest]=modules;
 const count=Math.min(first.steps.length,durationMinutes,10);
 const pages=first.steps.slice(0,count).map((s,i)=>({
   blocks:[{id:'main',moduleId:first.id,slot:'main',stepRange:[s.id,i===count-1?first.steps.at(-1).id:s.id]}],
   flow:{sharedState:first.state?.sharedKeys||[],reset:'course'}
 }));
 for(const module of rest){
   if(pages.at(-1).blocks.length===4)pages.push({blocks:[],flow:{reset:'course'}});
   const blocks=pages.at(-1).blocks;
   blocks.push({id:['main','aside','third','fourth'][blocks.length],moduleId:module.id,slot:blocks.length?'aside':'main'});
 }
 const total=Math.max(durationMinutes,pages.length);
 pages.forEach((p,i)=>p.minutes=Math.floor(total/pages.length)+(i<total%pages.length?1:0));
 return pages;
}

export function publicPoints(m,step,block){
 const mode=block?.propsOverride?.mode??m.props?.mode;
 return m.kind==='quiz'||mode==='predict'||mode==='test'?[]:[step.expectation.slice(0,90)];
}

export function newDraft(exp){
 const pages=structuredClone(exp.pages??legacyPages(exp));
 const modules=structuredClone(exp.modules);
 const definitions=new Map(modules.map(m=>[m.id,m]));
 const slides=pages.map(({blocks,flow,minutes,title},i)=>{
   const block=blocks[0],m=definitions.get(block.moduleId);
   const step=block.stepRange?m.steps.find(s=>s.id===block.stepRange[0]):m.steps[0];
   const concealed=blocks.some(b=>definitions.get(b.moduleId).props?.hideUntilCorrect===m.id);
   return {id:'observe-'+(i+1),title:(title||(m.kind==='quiz'?m.title:step.instruction)).replace(/\s+/g,' ').slice(0,50),kind:'demo',minutes,
     bullets:concealed?[]:publicPoints(m,step,block),notes:step.instruction+'。'+step.expectation,
     blocks,...(flow?{flow}:{})};
 });
 return {schemaVersion:1,id:'lab-'+crypto.randomUUID(),title:exp.topic,audience:'本科生',
   prerequisites:exp.prerequisites,objectives:[(exp.curriculumTags[0]+' · '+exp.topic).replace(/\s+/g,' ').slice(0,90)],
   demos:[],durationMinutes:slides.reduce((sum,s)=>sum+s.minutes,0),modules,slides};
}
