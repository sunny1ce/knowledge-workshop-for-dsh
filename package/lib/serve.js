import { createServer } from 'node:http';
import {randomUUID} from 'node:crypto';
import { createReadStream } from 'node:fs';
import { realpath, stat, readFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep, join, extname } from 'node:path';

const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif', '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.zip': 'application/zip',
  '.mp4': 'video/mp4', '.mp3': 'audio/mpeg'
};

function contained(root, path) {
  const part = relative(root, path);
  return part !== '..' && !part.startsWith('..' + sep) && !isAbsolute(part);
}

/** Read-only loopback preview for loaders that require an HTTP origin. */
export async function startCourseServer(directory, { port = 0, inspection = null, authorize = null } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('端口应为 0 到 65535 的整数。');
  const root = await realpath(resolve(directory));
  // Sandboxed experiment frames have an opaque origin. A per-preview URL lets them
  // fetch only their own module files without forwarding the teacher's cookie.
  const prefix=authorize?'/'+randomUUID():'';
  if (!(await stat(root)).isDirectory()) throw new Error('预览路径需要是课程目录。');
  const server = createServer(async (request, response) => {
    const reply = (status, message) => {
      response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(request.method === 'HEAD' ? undefined : message);
    };
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.setHeader('Allow', 'GET, HEAD');
      reply(405, '预览服务只提供读取。');
      return;
    }
    try {
      const requested = new URL(request.url, 'http://127.0.0.1');
      let pathname = decodeURIComponent(requested.pathname);
      if(inspection&&pathname==='/__workshop_inspector.js'){
        response.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});
        response.end(request.method==='HEAD'?undefined:inspection.script);return;
      }
      if(inspection?.classroomCss&&pathname==='/__workshop_classroom.css'){
        response.writeHead(200,{'Content-Type':'text/css; charset=utf-8','Cache-Control':'no-store'});
        response.end(request.method==='HEAD'?undefined:inspection.classroomCss);return;
      }
      if(prefix){
        if(!pathname.startsWith(prefix+'/'))return reply(404,'预览地址无效。');
        pathname=pathname.slice(prefix.length);
      }
      const modulePath=pathname.startsWith('/modules/')&&!/[\\%]/.test(pathname)&&!pathname.split('/').includes('..');
      if(authorize&&!modulePath&&!(await authorize(request)))return reply(403,'课件访问权限已停止，请重新登录或联系教师。');
      let file = resolve(root, '.' + pathname);
      if (!contained(root, file)) { reply(403, '路径超出课程目录。'); return; }
      let info = await stat(file);
      if (info.isDirectory()) {
        if (!requested.pathname.endsWith('/')) {
          response.writeHead(308, { Location: requested.pathname + '/' + requested.search });
          response.end();
          return;
        }
        file = join(file, 'index.html');
        info = await stat(file);
      }
      file = await realpath(file);
      if (!contained(root, file)) { reply(403, '路径超出课程目录。'); return; }
      if(authorize&&modulePath&&!contained(join(root,'modules'),file))return reply(403,'模块资源路径无效。');
      if (!info.isFile()) { reply(404, '课程文件不存在。'); return; }
      const token=requested.searchParams.get('__inspect');
      if(inspection&&!modulePath&&/\.html?$/i.test(file)){
        let source=await readFile(file,'utf8');
        const safeToken=/^[\w-]{16,100}$/.test(token||'')?token:'';
        const bridge=`<script src="/__workshop_inspector.js" data-token="${safeToken}" data-prefix="${prefix}/" data-parent="${inspection.parentOrigin}"></script>`;
        let extra=bridge;
        if(inspection.classroomCss){
          const generated=['index.html','presentation.html','teaching-notes.html','demo.html'].includes(relative(root,file));
          source=source.replace(/<html\b/i,`$& data-workshop-classroom="${generated?'course':'demo'}"`);
          const stylesheet='<link rel="stylesheet" href="/__workshop_classroom.css">';
          const marker='/* Course-specific browser styles */';
          // Explicit teacher styles retain their normal cascade precedence.
          let inserted=false;
          if(generated)source=source.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi,(whole,start,css,end)=>{
            if(inserted||!css.includes(marker))return whole;
            inserted=true;
            return start+css.replace(marker,'</style>'+stylesheet+'<style>'+marker)+end;
          });
          if(!inserted)extra=stylesheet+extra;
        }
        const html=/<\/head\s*>/i.test(source)?source.replace(/<\/head\s*>/i,extra+'$&'):extra+source;
        response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':Buffer.byteLength(html),'Cache-Control':'no-store'});
        response.end(request.method==='HEAD'?undefined:html);return;
      }
      response.writeHead(200, {
        'Content-Type': contentTypes[extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': info.size,
        'Cache-Control': 'no-store'
      });
      if (request.method === 'HEAD') { response.end(); return; }
      const stream = createReadStream(file);
      stream.on('error', () => response.destroy());
      response.on('close', () => stream.destroy());
      stream.pipe(response);
    } catch (error) {
      if (response.headersSent) { response.destroy(); return; }
      if (error instanceof URIError || error.code === 'ERR_INVALID_URL') reply(400, '请求路径无效。');
      else if (['ENOENT', 'ENOTDIR'].includes(error.code)) reply(404, '课程文件不存在。');
      else reply(403, '无法读取课程文件。');
    }
  });
  await new Promise((resolveReady, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolveReady);
  });
  return {
    directory: root,
    url: `http://127.0.0.1:${server.address().port}${prefix}/`,
    close: () => new Promise((resolveClosed, reject) =>
      server.close(error => error ? reject(error) : resolveClosed()))
  };
}
