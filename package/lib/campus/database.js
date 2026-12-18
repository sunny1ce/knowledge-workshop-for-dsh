import {DatabaseSync} from 'node:sqlite';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
export async function openCampusDatabase(root){
 await mkdir(root,{recursive:true});
 const db=new DatabaseSync(join(root,'campus.sqlite'));
 try{
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  const version=db.prepare('PRAGMA user_version').get().user_version;
  if(version>1)throw Error('教学数据库版本高于当前程序，请使用相应新版。');
  const schema=await readFile(new URL('./schema.sql',import.meta.url),'utf8');
  db.exec('BEGIN IMMEDIATE');
  try{db.exec(schema);db.prepare('INSERT OR IGNORE INTO schema_migrations(version,applied_at) VALUES(1,?)').run(Date.now());db.exec('PRAGMA user_version=1; COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}
  let closed=false;return{db,close(){if(!closed){db.close();closed=true;}}};
 }catch(error){db.close();throw error;}
}
export const problem=(status,message)=>Object.assign(new Error(message),{status});
export const row=value=>value?Object.fromEntries(Object.entries(value).map(([k,v])=>[k.replace(/_([a-z])/g,(_,c)=>c.toUpperCase()),v])):null;
export const rows=list=>list.map(row);
export function transaction(db,fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}}
export function cleanText(value,label,max=120){if(typeof value!=='string'||!value.trim()||value.trim().length>max||/[\u0000-\u001f]/.test(value))throw problem(400,`${label}应为1–${max}字可见文字。`);return value.trim();}
export function role(user,expected){if(!user||user.role!==expected)throw problem(403,expected==='teacher'?'此操作仅限教师。':'此操作仅限学生。');}
