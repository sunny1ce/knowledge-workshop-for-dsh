import {grade,practiceRule} from './grading.js';
import { connectWorkshop } from './workshop.js';
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {join,resolve} from 'node:path';import {fileURLToPath} from 'node:url';import {timingSafeEqual} from 'node:crypto';
import {openCampusDatabase,problem,role} from './database.js';import {createAuth} from './auth.js';import {createAcademicService} from './academic.js';import {createMaterialService} from './materials.js';import {startCampusPreview,cookieToken,sendFile} from './preview.js';import {subjectDirections} from '../workbench/subjects.js';
const web=fileURLToPath(new URL('../../web/campus/',import.meta.url)),version=JSON.parse(await readFile(new URL('../../package.json',import.meta.url),'utf8')).version;
export async function startCampus({root=resolve('.workshop/campus'),port=4174,previewPort=4175,host='127.0.0.1',publicURL=null,previewURL=null,workshop=null,workbenchURL='http://127.0.0.1:4173/focus/'}={}){
 if(![port,previewPort].every(p=>Number.isInteger(p)&&p>=0&&p<=65535))throw Error('教学服务端口无效。');
 if(!['127.0.0.1','localhost','::1'].includes(host)&&(!publicURL||!previewURL))throw Error('局域网启动需同时指定管理和预览访问地址。');
 for(const value of [publicURL,previewURL].filter(Boolean)){const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('教学服务访问地址应为完整的HTTP(S)源地址。');}
 if(publicURL&&previewURL&&(new URL(publicURL).hostname!==new URL(previewURL).hostname||new URL(publicURL).origin===new URL(previewURL).origin))throw Error('管理和预览需使用同一主机名的不同源地址。');
 if (workshop && (host!=='127.0.0.1'||publicURL||previewURL)) throw Error('工坊课件只允许供本机联合启动的教学空间使用。');
 const store=await openCampusDatabase(root),db=store.db,auth=createAuth(db),academic=createAcademicService(db),materials=createMaterialService(db,root);let origin,cookieName,preview,closed=false;
 const linkMany=connectWorkshop(db,workshop,materials,academic);
 workshop?.setIdentityResolver?.(request=>cookieName?auth.session(cookieToken(request,cookieName))?.user||null:null);
 const attempts=new Map();
 function rate(request,key,limit=24){const id=key+':'+request.socket.remoteAddress,now=Date.now();let v=attempts.get(id);if(!v||v.until<=now){v={count:0,until:now+60000};attempts.set(id,v);}if(++v.count>limit)throw problem(429,'操作过于频繁，请稍后再试。');if(attempts.size>10000)for(const[k,v]of attempts)if(v.until<=now)attempts.delete(k);}
 const server=createServer(async(request,response)=>{
  const json=(status,value)=>{response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});response.end(JSON.stringify(value));};
  const setCookie=token=>response.setHeader('Set-Cookie',`${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token?7*24*3600:0}${origin?.startsWith('https:')?'; Secure':''}`);
  try{
   if(closed)throw problem(503,'教学服务正在关闭。');
   if(request.headers.host!==new URL(origin).host)throw problem(403,'请使用教学空间的正确访问地址。');
   const url=new URL(request.url,origin),path=url.pathname,parts=path.split('/').filter(Boolean),write=!['GET','HEAD'].includes(request.method);
   if(write&&request.headers.origin!==origin||request.headers['sec-fetch-site']==='cross-site')throw problem(403,'请求来源无效，请在教学空间内操作。');
   const raw=async(limit=1024*1024)=>{if(Number(request.headers['content-length'])>limit)throw problem(413,'请求文件过大。');let size=0;const chunks=[];for await(const chunk of request){size+=chunk.length;if(size>limit)throw problem(413,'请求文件过大。');chunks.push(chunk);}return Buffer.concat(chunks);};
   const body=async()=>{if(!/^application\/json(?:;|$)/i.test(request.headers['content-type']||''))throw problem(415,'请提交JSON数据。');try{const value=JSON.parse((await raw()).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch(error){if(error.status)throw error;throw problem(400,'请求JSON无效。');}};
   const token=cookieToken(request,cookieName),session=auth.session(token);
   if(path==='/api/bootstrap'&&request.method==='GET'){json(200,{user:session?.user||null,csrfToken:session?.csrfToken||null,subjects:subjectDirections.map(({id,name})=>({id,name})),app:{version,workbenchURL,integrated:!!workshop,studentURL:!['127.0.0.1','localhost','::1'].includes(host)&&publicURL?origin+'/':null}});return;}
   if(['/api/auth/register','/api/auth/login'].includes(path)&&request.method==='POST'){rate(request,path);const result=await auth[path.endsWith('register')?'register':'login'](await body());setCookie(result.token);json(path.endsWith('register')?201:200,{user:result.user,csrfToken:result.csrfToken});return;}
   if(parts[0]==='api'){
    if(!session)throw problem(401,'请先登录教学空间。');
    if(write){const csrf=request.headers['x-csrf-token'];if(typeof csrf!=='string'||csrf.length!==session.csrfToken.length||!timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrfToken)))throw problem(403,'页面验证已失效，请刷新后重试。');}
    const user=session.user;
    if(path==='/api/auth/logout'&&request.method==='POST'){auth.logout(token);setCookie('');json(200,{loggedOut:true});return;}
    if(path==='/api/profile'&&request.method==='PATCH'){const result=await auth.profile(user,await body());if(result.loggedOut)setCookie('');json(200,result);return;}
    if(path==='/api/dashboard'&&request.method==='GET'){json(200,{...academic.dashboard(user),...(workshop && user.role==='teacher' ? {projects:await workshop.list(user,{archived:true}),modelConfigured:!!(await workshop.modelConfigured?.())} : {})});return;}
    if (workshop && parts[1]==='workshop' && parts.length===4 && parts[3]==='versions' && request.method==='GET') {
     role(user,'teacher');
     json(200,{versions:await workshop.versions(parts[2],user)});return;
    }
    if(workshop?.update && parts[1]==='workshop' && parts.length===3 && request.method==='PATCH'){
     role(user,'teacher');
     await workshop.update(parts[2],await body(),user);
     json(200,{updated:true});return;
    }
    if(path==='/api/lessons/progress' && request.method==='PATCH'){
     json(200,academic.completeHistory(user,(await body()).ids));return;
    }
    if(parts.length===4 && parts[1]==='courses' && request.method==='POST'){
     if(parts[3]==='slots'){json(201,{slot:academic.saveSlot(user,parts[2],await body())});return;}
     if(parts[3]==='generate'){json(200,academic.generate(user,parts[2]));return;}
    }
    if(parts.length===3 && parts[1]==='slots'){
     if(request.method==='PATCH'){const input=await body();json(200,{slot:academic.saveSlot(user,input.courseId,input,parts[2])});return;}
     if(request.method==='DELETE'){json(200,academic.removeSlot(user,parts[2]));return;}
    }
    if(parts[1]==='lessons' && parts.length===3 && request.method==='PATCH'){
     json(200,{lesson:academic.editLesson(user,parts[2],await body())});return;
    }
    if(parts[1]==='lessons' && parts.length===4 && parts[3]==='attach' && request.method==='POST'){
     json(200,await linkMany(user,parts[2],(await body()).items));return;
    }
    const creators={semesters:['createSemester','semester'],courses:['createCourse','course'],classes:['createClass','class'],lessons:['createLesson','lesson']};
    if(parts.length===2&&creators[parts[1]]&&request.method==='POST'){const[method,key]=creators[parts[1]];json(201,{[key]:academic[method](user,await body())});return;}
    if(path==='/api/classes/join'&&request.method==='POST'){rate(request,'join',40);json(200,academic.joinClass(user,(await body()).code));return;}
    if(parts[1]==='classes'){
     if(parts.length===3&&request.method==='PATCH'){json(200,{class:academic.setClass(user,parts[2],(await body()).active)});return;}
     if(parts[3]==='code'&&request.method==='POST'){json(200,{class:academic.rotateCode(user,parts[2])});return;}
     if(parts[3]==='members'&&request.method==='GET'){json(200,{members:academic.members(user,parts[2])});return;}
     if(parts[3]==='members'&&parts.length===5&&request.method==='PATCH'){json(200,academic.setMember(user,parts[2],parts[4],(await body()).active));return;}
    }
    if(parts[1]==='lessons' && parts.length===4 && parts[3]==='progress' && request.method==='PATCH'){
     json(200,academic.setLessonCompleted(user,parts[2],(await body()).completed));return;
    }
    if(parts[1]==='lessons'&&parts[3]==='materials'&&request.method==='POST'){json(201,academic.linkMaterial(user,parts[2],(await body()).materialId));return;}
    if(path==='/api/materials/import'&&request.method==='POST'){
     role(user,'teacher');const format=/^application\/zip(?:;|$)/i.test(request.headers['content-type']||'')?'zip':/^application\/json(?:;|$)/i.test(request.headers['content-type']||'')?'json':null;if(!format)throw problem(415,'请选择课程JSON或ZIP。');const material=await materials.import(user,await raw(64*1024*1024),format);json(201,{material});return;
    }
    if(parts[1]==='materials'&&parts[3]==='download'&&request.method==='GET'){await sendFile(request,response,await materials.teacherArchive(user,parts[2]),{attachment:true});return;}
    if(parts[1]==='materials'&&parts[3]==='preview'&&request.method==='POST'){role(user,'teacher');json(200,await preview.issue(session,{materialId:parts[2]}));return;}
    if(path==='/api/practice-preview'&&request.method==='POST'){role(user,'teacher');const data=await body();json(200,grade(practiceRule(data.practice),data.answer));return;}
    if(path==='/api/publications'&&request.method==='POST'){json(201,{publication:academic.publish(user,await body())});return;}
    if(parts[1]==='publications'){
     const id=parts[2];
     if(parts[3]==='answer'&&request.method==='POST'){json(200,academic.answer(user,id,await body()));return;}
     if(parts[3]==='progress'&&request.method==='POST'){json(200,academic.progress(user,id,await body()));return;}
     if(parts[3]==='revoke'&&request.method==='POST'){json(200,academic.revoke(user,id));return;}
     if(parts[3]==='open'&&request.method==='POST'){const p=academic.accessPublication(user,id);json(200,await preview.issue(session,{materialId:p.material_id,publicationId:id}));return;}
     if(parts[3]==='download'&&request.method==='GET'){const p=academic.accessPublication(user,id),name=url.searchParams.get('kind')==='pptx'?'slides.pptx':'student.zip';const file=await materials.studentFile(p.material_id,name);
      const current=academic.accessPublication(user,id);
      if(current.generation!==p.generation)throw problem(409,'发布状态已变化，请刷新后重试。');
      const filename=[p.course_title,p.title,p.version_no?'V'+p.version_no:'独立导入-'+p.material_id.slice(0,8)].map(part=>Array.from(part.replace(/[\\/:*?"<>|]/g,'-')).slice(0,50).join('')).join('_')+(name.endsWith('.pptx')?'.pptx':'.zip');
      await sendFile(request,response,file,{attachment:true,filename});return;}
    }
    throw problem(404,'教学接口不存在。');
   }
   const files={'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/views.js':['views.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/logo.svg':['../focus/assets/workshop-mark.svg','image/svg+xml']},file=files[path] || ({'/calendar.js':['../../lib/campus/calendar.js','text/javascript'], '/planner.js':['planner.js','text/javascript'], '/home.js':['home.js','text/javascript'], '/picker.js':['picker.js','text/javascript'], '/portal.css':['portal.css','text/css']})[path];if(!file||request.method!=='GET')throw problem(404,'页面不存在。');
   const content=await readFile(join(web,file[0]));response.writeHead(200,{'Content-Type':file[1],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src ${new URL(preview.url).origin}${workshop ? ' '+new URL(workbenchURL).origin : ''}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`});response.end(content);
  }catch(error){if(response.headersSent)response.destroy();else json(error.status||500,{error:error.status?error.message:'服务暂时无法完成操作，请稍后重试。'});}
 });
 try{
  preview=await startCampusPreview({db,auth,academic,materials,host,port:previewPort,publicURL:previewURL,getCookieName:()=>cookieName,getOrigin:()=>origin});
  await new Promise((done,fail)=>{server.once('error',fail);server.listen(port,host,done);});origin=publicURL?new URL(publicURL).origin:`http://127.0.0.1:${server.address().port}`;cookieName='kw_campus_'+server.address().port;
  if(new URL(origin).hostname!==new URL(preview.url).hostname||origin===new URL(preview.url).origin)throw Error('管理与预览必须使用同一主机名的不同源。');
  return{url:origin+'/',previewUrl:preview.url,root,async close(){if(closed)return;closed=true;await new Promise(done=>server.close(done));await preview.close();store.close();}};
 }catch(error){await new Promise(done=>server.listening?server.close(done):done());await preview?.close();store.close();throw error;}
}
