import {mayRead,updateProject} from './project-access.js';
import { readFile, realpath } from 'node:fs/promises';
import { join, relative, isAbsolute } from 'node:path';

const missing = () => Object.assign(Error('该课程版本不可用，请刷新工坊课件列表。'), { status:404 });

// Only the paired local teaching service receives this object. Never forward course histories or paths.
export function teachingLibrary(store,{setIdentityResolver,modelConfigured,busy=()=>false}={}) {
  return {
    setIdentityResolver,modelConfigured,
    update:(id,patch,user)=>updateProject(store,id,patch,user,busy),
    list(user,{archived=false}={}) {
      return store.list().filter(c => mayRead(c,user)&&(archived||!c.archived) && (c.versionCount||c.run?.status==='running'))
        .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
        .map(({run,...summary})=>({...summary,run:run?{status:run.status}:null}));
    },
    async versions(projectId,user) {
      const course = await store.get(projectId);
      if (!mayRead(course,user) || course.archived) throw missing();
      return course.versions.map(({id,createdAt,label,note},i)=>({id,createdAt,label,note,number:i+1})).reverse();
    },
    async snapshot(projectId,versionId,user) {
      const course = await store.get(projectId);
      if (!mayRead(course,user) || course.archived) throw missing();
      const index = course.versions.findIndex(v=>v.id===versionId);
      if (index < 0) throw missing();
      try {
        const root = await realpath(store.exports(course.id));
        const file = await realpath(join(course.versions[index].directory,'course.json'));
        const part = relative(root,file);
        if (!part || part.startsWith('..') || isAbsolute(part)) throw missing();
        return { buffer:await readFile(file), source:{ projectId,versionId,versionNo:index+1 } };
      } catch { throw missing(); }
    }
  };
}
