import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {validatePortable} from './teaching.js';
import {writeModules} from '../module-runtime.js';
import {renderPresentation} from '../course-pages.js';
import {startCourseServer} from '../serve.js';
import {exportCourse} from '../export.js';

// Temporary rehearsal is isolated from the project store and published materials.
export function rehearsalService(){
 const sessions=new Map();
 async function remove(id){
   const s=sessions.get(id);if(!s)return;
   sessions.delete(id);clearTimeout(s.timer);
   try{await s.host.close();}finally{await rm(s.root,{recursive:true,force:true,maxRetries:3});}
 }
 async function open(course){
   validatePortable(course);
   const root=await mkdtemp(join(tmpdir(),'workshop-preview-'));
   try{
     let directory=root;
     if(course.demos.length||course.appearance||course.browserCss){
       // Legacy projects can link to a separate demo tree and custom resources.
       directory=(await exportCourse(course,root)).directory;
     }else{
       const sheets=await Promise.all(['demo','course-pages','slide-visuals','module'].map(name=>readFile(new URL('../../assets/'+name+'.css',import.meta.url),'utf8')));
       await writeModules(course,root,[]);
       await writeFile(join(root,'presentation.html'),await renderPresentation(course,sheets.join('\n'),{rehearsal:true}));
     }
     if(sessions.size>=8)await remove(sessions.keys().next().value);
     const id=randomUUID(),host=await startCourseServer(directory);
     const timer=setTimeout(()=>remove(id).catch(()=>{}),30*60_000);timer.unref();
     sessions.set(id,{root,host,timer});
     return {id,url:host.url+'presentation.html'};
   }catch(error){await rm(root,{recursive:true,force:true,maxRetries:3});throw error;}
 }
 return {open,remove,close:()=>Promise.all([...sessions.keys()].map(remove))};
}
