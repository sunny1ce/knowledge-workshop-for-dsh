import {problem, role, transaction} from './database.js';

export function connectWorkshop(db, workshop, materials, academic) {
  const imports = new Map();
  async function resolve(user, projectId, versionId) {
    if (typeof projectId !== 'string' || typeof versionId !== 'string') throw problem(400,'请选择工坊中的课件版本。');
    const existing = db.prepare('SELECT material_id FROM workshop_sources WHERE teacher_id=? AND project_id=? AND version_id=?')
      .get(user.id,projectId,versionId);
    if (existing) return existing.material_id;
    const key = JSON.stringify([user.id,projectId,versionId]);
    if (!imports.has(key)) {
      const result = workshop.snapshot(projectId,versionId,user)
        .then(({buffer,source})=>materials.import(user,buffer,'json',source))
        .then(m=>m.id).finally(()=>imports.delete(key));
      imports.set(key,result);
    }
    return imports.get(key);
  }
  return async (user, lessonId, items) => {
    role(user,'teacher');
    academic.owned('lessons',user,lessonId);
    if (!Array.isArray(items)||!items.length||items.length>30) throw problem(400,'请选择 1 至 30 份课件。');
    const ids = new Set();
    for (const item of items) {
      if (typeof item?.materialId === 'string') {
        academic.owned('materials',user,item.materialId);
        ids.add(item.materialId);
      } else {
        if (!workshop) throw problem(400,'请从本机工坊启动以关联内部课件。');
        ids.add(await resolve(user,item?.projectId,item?.versionId));
      }
    }
    return transaction(db,()=>({links:[...ids].map(id=>academic.linkMaterial(user,lessonId,id))}));
  };
}
