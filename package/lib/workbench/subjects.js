import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {readJson,writeJson} from './store.js';
export const subjectDirections=Object.freeze([
 {id:'cryptography',name:'密码学与应用密码',domains:['cryptography']},
 {id:'network',name:'网络与通信安全',domains:['network','identity']},
 {id:'system',name:'系统安全',domains:['system','identity']},
 {id:'application',name:'软件与 Web 安全',domains:['application']},
 {id:'data',name:'数据安全与隐私',domains:['data','identity']},
 {id:'operations',name:'安全运营与应急取证',domains:['operations','response']},
 {id:'governance',name:'安全治理与合规',domains:['governance']},
 {id:'foundations',name:'网络安全基础',domains:['foundations']},
 {id:'mathematics',name:'数学基础',domains:['mathematics']},
 {id:'physics',name:'大学物理与实验',domains:['physics']},
 {id:'programming',name:'程序设计与编译',domains:['programming']},
 {id:'algorithms',name:'数据结构与算法',domains:['algorithms']},
 {id:'computer-systems',name:'计算机组成与操作系统',domains:['computer-systems']},
 {id:'computer-networks',name:'计算机网络',domains:['computer-networks']},
 {id:'databases',name:'数据库技术与应用',domains:['databases']},
 {id:'ai',name:'人工智能与机器学习',domains:['ai']},
 {id:'communication',name:'信息论与通信基础',domains:['communication']},
 {id:'engineering',name:'软件工程与工程管理',domains:['engineering']}
]);
const invalid=message=>Object.assign(new Error(message),{status:400});
const cleanName=value=>{if(typeof value!=='string'||!value.trim()||value.trim().length>40||/[\u0000-\u001f]/.test(value))throw invalid('小学科名称应为 1–40 字。');return value.trim();};
export async function openSubjects(root){
 const file=join(root,'subject-folders.json');let folders=await readJson(file,null);
 if(!folders){folders=subjectDirections.map(s=>({id:s.id,name:s.name,direction:s.id}));await writeJson(file,folders);}
 if(!Array.isArray(folders))throw Error('小学科目录格式无效。');
 // Add newly supported directions without renaming customized folders or moving courses.
 const missing=subjectDirections.filter(direction=>!folders.some(folder=>folder.id===direction.id));
 if(missing.length){folders=[...folders,...missing.map(s=>({id:s.id,name:s.name,direction:s.id}))];await writeJson(file,folders);}
 let queue=Promise.resolve();
 const list=()=>structuredClone(folders);
 const get=id=>folders.find(s=>s.id===id)||null;
 const validate=id=>{if(id===null||id===undefined||id==='')return null;if(typeof id!=='string'||!get(id))throw invalid('请选择有效的学院课程方向。');return id;};
 const mutate=fn=>{const job=queue.catch(()=>{}).then(async()=>{const next=structuredClone(folders),result=fn(next);await writeJson(file,next);folders=next;return result;});queue=job;return job;};
 return{list,get,validate,
  create:input=>mutate(next=>{const name=cleanName(input.name),direction=input.direction;if(!subjectDirections.some(s=>s.id===direction))throw invalid('请选择学院课程体系中的教学方向。');if(next.some(s=>s.name===name))throw invalid('已存在同名小学科。');const subject={id:randomUUID(),name,direction};next.push(subject);return subject;}),
  rename:(id,input)=>mutate(next=>{const subject=next.find(s=>s.id===id);if(!subject)throw invalid('小学科不存在。');const name=cleanName(input.name);if(next.some(s=>s.id!==id&&s.name===name))throw invalid('已存在同名小学科。');subject.name=name;return subject;}),
  flush:()=>queue.catch(()=>{})
 };
}
