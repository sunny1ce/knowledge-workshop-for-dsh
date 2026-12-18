import {createServer} from 'node:http';import {createReadStream} from 'node:fs';import {stat} from 'node:fs/promises';import {extname} from 'node:path';import {randomBytes,timingSafeEqual} from 'node:crypto';
import {problem} from './database.js';
export const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.wasm':'application/wasm','.woff2':'font/woff2','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8','.zip':'application/zip','.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
export function cookieToken(request,name){const values=(request.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));return values.length===1?values[0].slice(name.length+1):'';}
export async function sendFile(request,response,file,{attachment=false,filename,beforeSend}={}){
 const info=await stat(file);if(!info.isFile())throw problem(404,'材料文件不存在。');const headers={'Content-Type':mime[extname(file).toLowerCase()]||'application/octet-stream','Content-Length':info.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 if(attachment||/\.(zip|pptx)$/i.test(file))headers['Content-Disposition']='attachment; filename="'+(extname(file)==='.pptx'?'slides.pptx':extname(file)==='.zip'?'course.zip':'material')+'"';
 if(request.headers.range){response.writeHead(416,{'Content-Range':`bytes */${info.size}`,'Cache-Control':'no-store'});response.end();return;}
 if(filename)headers['Content-Disposition']+="; filename*=UTF-8''"+encodeURIComponent(filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16));
 beforeSend?.();
 response.writeHead(200,headers);if(request.method==='HEAD'){response.end();return;}const stream=createReadStream(file);stream.on('error',()=>response.destroy());response.on('close',()=>stream.destroy());stream.pipe(response);
}
export async function startCampusPreview({db,auth,academic,materials,host,port,getCookieName,getOrigin,publicURL}){
 let origin;
 const server=createServer(async(request,response)=>{
  try{
   if(request.headers.host!==new URL(origin).host)throw problem(403,'预览地址无效。');
   if(!['GET','HEAD'].includes(request.method))throw problem(405,'材料预览只支持读取。');
   const url=new URL(request.url,origin),parts=url.pathname.split('/').filter(Boolean),token=parts[1];
   if(parts[0]!=='p'||!/^[a-f0-9]{64}$/.test(token||''))throw problem(404,'预览链接无效。');
   const session=auth.session(cookieToken(request,getCookieName()));if(!session)throw problem(401,'请先登录教学空间。');
   const ticket=db.prepare('SELECT * FROM preview_tokens WHERE token_hash=? AND expires_at>?').get(auth.hash(token),Date.now());if(!ticket)throw problem(403,'预览已失效，请从课堂重新打开。');
   if(!timingSafeEqual(Buffer.from(ticket.session_hash,'hex'),Buffer.from(session.sessionHash,'hex')))throw problem(403,'预览链接不属于当前登录账号。');
   if(session.user.role==='teacher')materials.record(session.user,ticket.material_id);else{if(!ticket.publication_id)throw problem(403,'学生不能查看未发布材料。');const p=academic.accessPublication(session.user,ticket.publication_id);if(p.material_id!==ticket.material_id)throw problem(403,'发布与材料不匹配。');}
   let file;try{file=decodeURIComponent(parts.slice(2).join('/'))||'index.html';}catch{throw problem(400,'材料路径无效。');}
   response.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; worker-src 'none'; frame-src ${file==='presentation.html'?"'self'":"'none'"}; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${getOrigin()}${file.startsWith("modules/")?" "+origin:""}; sandbox allow-scripts allow-same-origin allow-downloads`);
   await sendFile(request,response,await materials.studentFile(ticket.material_id,file),{beforeSend(){
     if(session.user.role!=='student')return;
     if(!db.prepare('SELECT 1 FROM preview_tokens WHERE token_hash=? AND expires_at>?').get(auth.hash(token),Date.now()))throw problem(403,'预览已失效，请从课堂重新打开。');
     academic.accessPublication(session.user,ticket.publication_id);
     if(request.method==='GET'&&file==='presentation.html')academic.recordOpen(session.user,ticket.publication_id);
   }});
  }catch(error){if(response.headersSent){response.destroy();return;}response.writeHead(error.status||404,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});response.end(request.method==='HEAD'?undefined:error.status?error.message:'材料暂不可用。');}
 });
 await new Promise((done,fail)=>{server.once('error',fail);server.listen(port,host,done);});
 origin=publicURL?new URL(publicURL).origin:`http://127.0.0.1:${server.address().port}`;
 return{url:origin+'/',async issue(session,{materialId,publicationId=null}){
  const before=publicationId?academic.accessPublication(session.user,publicationId):null;
  if(session.user.role==='teacher')materials.record(session.user,materialId);else if(!before||before.material_id!==materialId)throw problem(403,'发布与材料不匹配。');
  const info=await materials.descriptor(materialId),token=randomBytes(32).toString('hex');
  if(!db.prepare('SELECT 1 FROM sessions WHERE token_hash=? AND user_id=? AND expires_at>?').get(session.sessionHash,session.user.id,Date.now()))throw problem(401,'登录已失效，请重新登录。');
  if(before){const current=academic.accessPublication(session.user,publicationId);if(current.generation!==before.generation)throw problem(409,'材料发布状态已变化，请重新打开。');}
  db.prepare('DELETE FROM preview_tokens WHERE expires_at<=?').run(Date.now());db.prepare('INSERT INTO preview_tokens VALUES(?,?,?,?,?)').run(auth.hash(token),session.sessionHash,materialId,publicationId,Math.min(Date.now()+120*60000,session.expiresAt));
  const prefix=origin+'/p/'+token+'/';return{url:prefix+'presentation.html',entries:info.entries.map(item=>({title:item.title,url:prefix+item.file})),expiresInMinutes:120};
 },close:()=>new Promise((done,fail)=>server.close(e=>e?fail(e):done()))};
}
