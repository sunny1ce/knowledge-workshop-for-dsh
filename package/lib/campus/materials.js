import {mkdir,readFile,writeFile,rename,rm,realpath} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {randomUUID} from 'node:crypto';
import JSZip from 'jszip';
import {exportCourse} from '../export.js';
import {validatePortable} from '../workbench/teaching.js';
import {assertCyberMaterial} from '../workbench/scope.js';
import {escapeHtml as e} from '../html.js';
import {problem,role,row,transaction} from './database.js';

const MAX_BYTES=64*1024*1024,MAX_EXPANDED=128*1024*1024;
const privateName=/(?:^|\/)(?:course\.json|teaching-notes(?:\.[^/]*)?|settings\.json|verification\.json|checks\.json|slide-quality\.json|course\.zip|\.env)(?:$|\/)/i;
export function safeMaterialPath(value){
 if(typeof value!=='string'||!value||value.length>500||/[\\:\u0000-\u001f]/.test(value)||value.startsWith('/'))throw problem(400,'材料包含无效文件路径。');
 const parts=value.replace(/\/$/,'').split('/');
 if(parts.some(p=>!p||p==='.'||p==='..'||/[<>"|?*]/.test(p)||/[. ]$/.test(p)||/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(p)))throw problem(400,'材料文件路径不安全。');
 return value;
}
function inspectZip(bytes){
 const end=bytes.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));if(end<0||end+22>bytes.length||end+22+bytes.readUInt16LE(end+20)!==bytes.length)throw problem(400,'请导入本工作台导出的完整课程ZIP。');
 const count=bytes.readUInt16LE(end+10),size=bytes.readUInt32LE(end+12),offset=bytes.readUInt32LE(end+16);
 if(bytes.readUInt16LE(end+4)||bytes.readUInt16LE(end+6)||count!==bytes.readUInt16LE(end+8)||count>4096||offset+size!==end)throw problem(400,'课程ZIP结构不受支持或文件过多。');
 let cursor=offset,total=0;const names=new Set();
 for(let i=0;i<count;i++){
  if(cursor+46>end||bytes.readUInt32LE(cursor)!==0x02014b50)throw problem(400,'课程ZIP目录损坏。');
  const flags=bytes.readUInt16LE(cursor+8),compressed=bytes.readUInt32LE(cursor+20),expanded=bytes.readUInt32LE(cursor+24),n=bytes.readUInt16LE(cursor+28),extra=bytes.readUInt16LE(cursor+30),comment=bytes.readUInt16LE(cursor+32),attributes=bytes.readUInt32LE(cursor+38);
  if(cursor+46+n+extra+comment>end||flags&1||compressed>MAX_BYTES||expanded>MAX_EXPANDED||((attributes>>>16)&0xf000)===0xa000)throw problem(400,'课程ZIP不能包含加密文件、符号链接或超大文件。');
  const name=bytes.subarray(cursor+46,cursor+46+n).toString('utf8');safeMaterialPath(name);if(name.includes('\ufffd')||names.has(name.toLowerCase()))throw problem(400,'课程ZIP文件名重复或编码无效。');names.add(name.toLowerCase());total+=expanded;if(total>MAX_EXPANDED)throw problem(413,'课程ZIP展开后过大。');cursor+=46+n+extra+comment;
 }
 if(cursor!==end||!names.has('course.json'))throw problem(400,'课程ZIP根目录需要course.json。');
}
async function courseFromInput(buffer,format){
 if(buffer.length>MAX_BYTES)throw problem(413,'课件包最大64MB。');let text;
 if(format==='zip'){
  inspectZip(buffer);const zip=await JSZip.loadAsync(buffer);const file=zip.file('course.json');if(!file)throw problem(400,'课程ZIP根目录需要course.json。');let size=0;const chunks=[];await new Promise((done,fail)=>{const stream=file.internalStream('nodebuffer');stream.on('data',chunk=>{size+=chunk.length;if(size>MAX_BYTES){stream.pause();fail(problem(413,'课程主文件过大。'));}else chunks.push(chunk);}).on('error',fail).on('end',done).resume();});text=Buffer.concat(chunks).toString('utf8');
 }else text=buffer.toString('utf8');
 let course;try{const data=JSON.parse(text.replace(/^\uFEFF/,''));course=data.course??data;}catch{throw problem(400,'课程主文件不是有效JSON。');}
 try{validatePortable(course);assertCyberMaterial(course);}catch(error){throw problem(400,error.message.slice(0,1800));}
 return course;
}
export async function studentPptx(buffer){
 const zip=await JSZip.loadAsync(buffer);
 for(const name of Object.keys(zip.files))if(/^ppt\/notes(?:Slides|Masters)\//.test(name))zip.remove(name);
 for(const name of Object.keys(zip.files))if(/\.rels$/.test(name)){
  const text=await zip.file(name).async('string');zip.file(name,text.replace(/<Relationship\b[^>]*\bType="[^"]*\/notes(?:Slide|Master)"[^>]*\/>/g,''));
 }
 for(const name of ['[Content_Types].xml','ppt/presentation.xml','docProps/app.xml'])if(zip.file(name)){
  let text=await zip.file(name).async('string');text=text.replace(/<Override\b[^>]*\bPartName="\/ppt\/notes(?:Slides|Masters)\/[^>]*\/>/g,'').replace(/<p:notesMasterIdLst\b[^>]*>[\s\S]*?<\/p:notesMasterIdLst>/g,'').replace(/<Notes>\d+<\/Notes>/g,'<Notes>0</Notes>');zip.file(name,text);
 }
 return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
export function createMaterialService(db,root){
 const base=join(root,'materials');
 const record=(user,id)=>{role(user,'teacher');const data=db.prepare('SELECT * FROM materials WHERE id=? AND teacher_id=?').get(id,user.id);if(!data)throw problem(404,'课件不存在。');return data;};
 const directory=id=>{if(!/^[a-f0-9-]{36}$/.test(id))throw problem(404,'课件不存在。');return join(base,id);};
 return{
  record,directory,
  async descriptor(id){return JSON.parse(await readFile(join(directory(id),'descriptor.json'),'utf8'));},
  async import(user,buffer,format,source=null){
   role(user,'teacher');let course;try{course=await courseFromInput(buffer,format);}catch(error){if(error.status)throw error;throw problem(400,'课程ZIP或JSON损坏，无法导入。');}const id=randomUUID(),staging=join(base,'.building-'+id),final=directory(id);await mkdir(staging,{recursive:true});let moved=false;
   try{
    const exported=await exportCourse(course,join(staging,'teacher')),manifest=JSON.parse(await readFile(join(exported.directory,'manifest.json'),'utf8')),target=join(staging,'student');await mkdir(target);
    const names=new Set(['presentation.html','slides.pptx']);if(course.demos.length)names.add('demo.html');
    // A fragment selects a demo in the browser, never a file on disk.
    for(const demo of manifest.demos)names.add(demo.entry.split('#',1)[0]);
    for(const demo of course.demos)for(const resource of demo.resources||[])names.add(`demos/${demo.id}/${resource.path}`);
    const active=new Set(course.slides.flatMap(s=>s.blocks?.map(b=>b.moduleId)||[]));
    for(const file of manifest.files)if([...active].some(id=>file.startsWith('modules/'+id+'/')||file.startsWith('snapshots/'+id+'/')||file==='snapshots/'+id+'.png'))names.add(file);
    for(const name of names){safeMaterialPath(name);if(privateName.test(name)||!manifest.files.includes(name))throw problem(400,'Demo资源与教师私有文件名冲突。');const output=join(target,name);await mkdir(resolve(output,'..'),{recursive:true});const data=await readFile(join(exported.directory,name));await writeFile(output,name==='slides.pptx'?await studentPptx(data):data);}
    const entries=[{title:'浏览器课件',file:'presentation.html'},...manifest.demos.map(d=>({title:course.demos.find(item=>item.id===d.id).title,file:d.entry}))];
    const index=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(course.title)}</title><style>body{font:18px/1.8 system-ui;color:#15191f;background:#f8fafd;margin:0}main{max-width:900px;margin:auto;padding:32px}a{display:block;margin:18px 0;color:#245fc5}h1{font-size:32px;overflow-wrap:anywhere}</style><main><h1>${e(course.title)}</h1>${entries.map(item=>`<a href="${e(item.file)}">${e(item.title)}</a>`).join('')}<a href="slides.pptx">下载课件</a></main></html>`;await writeFile(join(target,'index.html'),index);names.add('index.html');
    const bundle=new JSZip();for(const name of names)bundle.file(name,await readFile(join(target,name)));await writeFile(join(target,'student.zip'),await bundle.generateAsync({type:'nodebuffer',compression:'DEFLATE'}));names.add('student.zip');
    await writeFile(join(staging,'descriptor.json'),JSON.stringify({title:course.title,entries,files:[...names],teacherRevision:exported.revision}));await rename(staging,final);moved=true;
    const createdAt=Date.now();
    transaction(db,()=>{
     db.prepare('INSERT INTO materials(id,teacher_id,title,directory,created_at) VALUES(?,?,?,?,?)').run(id,user.id,course.title,id,createdAt);
     if(source) db.prepare('INSERT INTO workshop_sources VALUES(?,?,?,?,?)').run(id,user.id,source.projectId,source.versionId,source.versionNo);
    });
    return{id,title:course.title,createdAt};
   }catch(error){await rm(moved?final:staging,{recursive:true,force:true});if(error.status)throw error;throw problem(400,'课件导入失败，请检查本项目导出格式和内嵌资源。');}
  },
  async studentFile(id,name){safeMaterialPath(name);const info=await this.descriptor(id);if(!info.files.includes(name))throw problem(404,'学生材料文件不存在。');const dir=await realpath(join(directory(id),'student')),file=await realpath(join(dir,name)),part=relative(dir,file);if(part.startsWith('..')||isAbsolute(part))throw problem(403,'材料路径超出范围。');return file;},
  async teacherArchive(user,id){record(user,id);const info=await this.descriptor(id);return join(directory(id),'teacher',info.teacherRevision,'course.zip');}
 };
}
