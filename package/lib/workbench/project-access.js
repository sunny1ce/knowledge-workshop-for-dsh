// A project owner is assigned only by the paired teaching service's authenticated session.
// Old workspaces have no owner. Keep them readable until a teacher explicitly claims them.
export const mayRead=(p,user)=>Boolean(p&&user?.role!=='student'&&(!p.ownerId||
  (user?.role==='teacher'&&(p.ownerId===user.id||p.visibility==='shared'))));
export const mayEdit=(p,user)=>mayRead(p,user)&&(!p.ownerId||p.ownerId===user?.id);
export const ownership=user=>user?.role==='teacher'?{ownerId:user.id,visibility:'private'}:{};
export function projectView(store,user){
  return {
    notices:store.notices,
    list:()=>store.list().filter(p=>mayRead(p,user)),
    async get(id){
      const p=await store.get(id);
      if(!mayRead(p,user))return null;
      if(mayEdit(p,user))return p;
      // Shared teachers can copy teaching materials, not conversations or agent state.
      const {id:projectId,title,createdAt,updatedAt,ownerId,visibility,subjectId,archived,favorite,versions}=p;
      return {id:projectId,title,createdAt,updatedAt,ownerId,visibility,subjectId,archived,favorite,versions,
        readOnly:true,messages:[],references:[],run:null,brief:{}};
    },
    async all(){return (await Promise.all(this.list().map(p=>this.get(p.id)))).filter(Boolean);}
  };
}
export async function updateProject(store,id,patch,user,busy){
  const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
  const course=await store.get(id);
  if(!mayEdit(course,user)||user?.role!=='teacher')fail(403,'只能管理自己的备课项目。');
  if(busy(id))fail(409,'请等待项目保存或生成结束。');
  if(!patch||typeof patch!=='object'||!Object.keys(patch).length||
    Object.keys(patch).some(k=>!['claim','visibility','title','archived','favorite'].includes(k)))fail(400,'不支持的项目属性。');
  if(patch.claim!==undefined&&(patch.claim!==true||course.ownerId))fail(409,'该项目已确认归属，请刷新列表。');
  const next={};
  if(patch.claim)Object.assign(next,ownership(user));
  if(patch.visibility!==undefined){
    if(!course.ownerId||!['shared','private'].includes(patch.visibility))fail(400,'请先确认项目归属，再选择共享范围。');
    next.visibility=patch.visibility;
  }
  if(patch.title!==undefined){
    if(typeof patch.title!=='string'||!patch.title.trim()||patch.title.trim().length>120)fail(400,'项目名称应为 1 至 120 字。');
    next.title=patch.title.trim();next.customTitle=true;
  }
  for(const key of ['archived','favorite'])if(patch[key]!==undefined){
    if(typeof patch[key]!=='boolean')fail(400,'无效的项目状态。');
    next[key]=patch[key];
  }
  const previous={...course};
  Object.assign(course,next,{updatedAt:new Date().toISOString()});
  try{await store.save(course);}catch(error){
    for(const key of Object.keys(next))if(!Object.hasOwn(previous,key))delete course[key];
    Object.assign(course,previous);throw error;
  }
  return {id:course.id,updatedAt:course.updatedAt,...next};
}
