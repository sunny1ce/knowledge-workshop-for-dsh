import {grade,practiceRule} from './grading.js';
import {timeline} from './calendar.js';
import { createScheduler } from './scheduling.js';
import {randomUUID,randomBytes} from 'node:crypto';
import {problem,cleanText,role,row,rows,transaction} from './database.js';
import {subjectDirections} from '../workbench/subjects.js';
const date=value=>{if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)throw problem(400,'请填写有效日期。');return value;};
const days=(a,b)=>(Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000;
const code=()=>randomBytes(8).toString('hex').toUpperCase();
export function createAcademicService(db){
 const owned=(table,user,id)=>{role(user,'teacher');const value=db.prepare(`SELECT * FROM ${table} WHERE id=? AND teacher_id=?`).get(id,user.id);if(!value)throw problem(404,'未找到属于当前教师的教学记录。');return value;};
 const stats=db.prepare(`SELECT COUNT(*) AS members,COUNT(r.student_id) AS attempted,
   COUNT(*)-COUNT(r.student_id) AS unattempted,
   COALESCE(SUM(r.attempts),0) attempts,COALESCE(SUM(r.correct),0) correct,
   COUNT(CASE WHEN r.correct>0 THEN 1 END) solved,
   COUNT(CASE WHEN r.correct=0 AND COALESCE(s.pending,0)=0 THEN 1 END) unsolved,
   COUNT(CASE WHEN r.correct=0 AND s.pending>0 THEN 1 END) pending,
   COUNT(CASE WHEN r.attempts>COALESCE(s.n,0) THEN 1 END) legacy,
   COALESCE(SUM(s.first_correct),0) first_correct
   FROM enrollments e LEFT JOIN practice_receipts r ON r.student_id=e.student_id
     AND r.publication_id=? AND r.generation=? AND r.page=0 AND r.question='online'
   LEFT JOIN (
     SELECT student_id,COUNT(*) n,SUM(first_attempt=1 AND correct=1) first_correct,SUM(correct IS NULL) pending
     FROM practice_submissions WHERE publication_id=? AND generation=? GROUP BY student_id
   ) s ON s.student_id=r.student_id WHERE e.class_id=? AND e.active=1`);
 const receiptCounts=teacher=>rows(db.prepare('SELECT p.*, (SELECT label FROM publication_names WHERE publication_id=p.id) AS publication_name, (SELECT COUNT(*) FROM read_receipts r JOIN enrollments e ON e.class_id=r.class_id AND e.student_id=r.student_id AND e.active=1 WHERE r.publication_id=p.id AND r.opened_at>=p.published_at) AS opened_count FROM publications p WHERE p.teacher_id=? ORDER BY p.published_at DESC').all(teacher)).map(p=>{
   if(db.prepare('SELECT 1 FROM publication_practice WHERE publication_id=?').get(p.id)){
     p.practiceStats=row(stats.get(p.id,p.generation,p.id,p.generation,p.classId));
     p.statsAt=Date.now();
   }
   return p;
 });
 const schedule=createScheduler(db,owned);
 const service={
  ...schedule,
  owned,
  createSemester(user,input){role(user,'teacher');const start=date(input.startDate),end=date(input.endDate);if(days(start,end)<0||days(start,end)>365)throw problem(400,'学期结束应不早于开始，跨度不超过一年。');const id=randomUUID();db.prepare('INSERT INTO semesters(id,teacher_id,name,start_date,end_date,created_at) VALUES(?,?,?,?,?,?)').run(id,user.id,cleanText(input.name,'学期名称',80),start,end,Date.now());return row(owned('semesters',user,id));},
  createCourse(user,input){return transaction(db,()=>{owned('semesters',user,input.semesterId);if(!subjectDirections.some(s=>s.id===input.subjectKey))throw problem(400,'请选择学院课程方向。');const id=randomUUID();db.prepare('INSERT INTO teaching_courses VALUES(?,?,?,?,?,?)').run(id,user.id,input.semesterId,cleanText(input.title,'课程名称'),input.subjectKey,Date.now());
    if(input.slot) schedule.saveSlot(user,id,input.slot);
    return row(owned('teaching_courses',user,id));
  });},
  createClass(user,input){owned('teaching_courses',user,input.courseId);const id=randomUUID();db.prepare('INSERT INTO classes VALUES(?,?,?,?,?,1,?)').run(id,user.id,input.courseId,cleanText(input.name,'教学班名称',80),code(),Date.now());return row(owned('classes',user,id));},
  linkMaterial(user,lessonId,materialId){const lesson=owned('lessons',user,lessonId);owned('materials',user,materialId);const position=db.prepare('SELECT COUNT(*)+1 AS n FROM lesson_materials WHERE lesson_id=?').get(lesson.id).n;db.prepare('INSERT OR IGNORE INTO lesson_materials VALUES(?,?,?,?)').run(lesson.id,materialId,user.id,position);return{lessonId,materialId};},
  joinClass(user,joinCode){role(user,'student');if(typeof joinCode!=='string'||!/^[A-F0-9]{16}$/.test(joinCode.trim().toUpperCase()))throw problem(400,'请填写16位课堂邀请码。');const c=db.prepare('SELECT * FROM classes WHERE join_code=? AND active=1').get(joinCode.trim().toUpperCase());if(!c)throw problem(404,'邀请码无效或课堂已归档。');const existing=db.prepare('SELECT active FROM enrollments WHERE class_id=? AND student_id=?').get(c.id,user.id);if(existing&&!existing.active)throw problem(403,'你已被移出该课堂，请联系教师恢复。');db.prepare('INSERT OR IGNORE INTO enrollments(class_id,student_id,joined_at) VALUES(?,?,?)').run(c.id,user.id,Date.now());return{classId:c.id};},
  members(user,classId){owned('classes',user,classId);return rows(db.prepare('SELECT e.student_id,e.active,e.joined_at,u.display_name AS name,u.login FROM enrollments e JOIN users u ON u.id=e.student_id WHERE e.class_id=? ORDER BY e.joined_at').all(classId));},
  setMember(user,classId,studentId,active){owned('classes',user,classId);if(typeof active!=='boolean')throw problem(400,'成员状态无效。');const result=db.prepare('UPDATE enrollments SET active=? WHERE class_id=? AND student_id=?').run(active?1:0,classId,studentId);if(!result.changes)throw problem(404,'课堂成员不存在。');if(!active)db.prepare('DELETE FROM preview_tokens WHERE publication_id IN(SELECT id FROM publications WHERE class_id=?) AND session_hash IN(SELECT token_hash FROM sessions WHERE user_id=?)').run(classId,studentId);return{active};},
  rotateCode(user,classId){owned('classes',user,classId);db.prepare('UPDATE classes SET join_code=? WHERE id=?').run(code(),classId);return row(owned('classes',user,classId));},
  setClass(user,classId,active){owned('classes',user,classId);if(typeof active!=='boolean')throw problem(400,'课堂状态无效。');transaction(db,()=>{db.prepare('UPDATE classes SET active=? WHERE id=?').run(active?1:0,classId);if(!active)db.prepare('DELETE FROM preview_tokens WHERE publication_id IN(SELECT id FROM publications WHERE class_id=?)').run(classId);});return row(owned('classes',user,classId));},
  publish(user,input){const c=owned('classes',user,input.classId),lesson=owned('lessons',user,input.lessonId);owned('materials',user,input.materialId);const target=db.prepare('SELECT class_id FROM lesson_details WHERE lesson_id=?').get(lesson.id);
   if(target?.class_id && target.class_id!==c.id)throw problem(400,'请选择该课次对应的教学班。');
   if(!c.active)throw problem(400,'请先恢复教学班再发布。');if(c.course_id!==lesson.course_id)throw problem(400,'教学班与课次必须属于同一门学期课程。');if(!db.prepare('SELECT 1 FROM lesson_materials WHERE lesson_id=? AND material_id=? AND teacher_id=?').get(lesson.id,input.materialId,user.id))throw problem(400,'请先把课件关联到本课次。');if(input.memberCount!==undefined){
    const count=db.prepare('SELECT COUNT(*) AS n FROM enrollments WHERE class_id=? AND active=1').get(c.id).n;
    if(count!==input.memberCount)throw problem(409,'班级人数发生变化，请刷新后重新核对接收范围。');
   }
   const existing=db.prepare('SELECT * FROM publications WHERE class_id=? AND lesson_id=? AND material_id=?').get(c.id,lesson.id,input.materialId);if(existing?.status==='published')return row(existing);
   const label=input.publicationName?cleanText(input.publicationName,'发布名',80):null;
   const replace=input.replaceIds??[];
   if(!Array.isArray(replace))throw problem(400,'请核对要撤回的材料。');
   return transaction(db,()=>{
    for(const oldId of replace){
     const old=owned('publications',user,oldId);
     if(old.class_id!==c.id||old.lesson_id!==lesson.id||old.material_id===input.materialId||old.status!=='published'||owned('materials',user,old.material_id).title!==owned('materials',user,input.materialId).title)throw problem(409,'同名材料的发布状态已变化，请刷新。');
     db.prepare("UPDATE publications SET status='revoked',generation=generation+1 WHERE id=?").run(oldId);
     db.prepare('DELETE FROM preview_tokens WHERE publication_id=?').run(oldId);
    }
   const id=existing?.id||randomUUID();db.prepare('INSERT INTO publications(id,teacher_id,course_id,class_id,lesson_id,material_id,status,published_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(class_id,lesson_id,material_id) DO UPDATE SET status=excluded.status,published_at=excluded.published_at,generation=publications.generation+1').run(id,user.id,c.course_id,c.id,lesson.id,input.materialId,'published',Date.now());
   db.prepare('DELETE FROM publication_practice WHERE publication_id=?').run(id);
   db.prepare('DELETE FROM practice_rules WHERE publication_id=?').run(id);
   if(input.practice){
     const rule=practiceRule(input.practice);
     db.prepare('INSERT INTO publication_practice VALUES(?,?,?,?)').run(id,cleanText(input.practice.prompt,'练习题目',200),rule.answer,rule.hint);
     db.prepare('INSERT INTO practice_rules VALUES(?,?)').run(id,JSON.stringify(rule));
   }
   if(label)db.prepare('INSERT OR REPLACE INTO publication_names VALUES(?,?)').run(id,label);
   else db.prepare('DELETE FROM publication_names WHERE publication_id=?').run(id);
   return row(db.prepare('SELECT * FROM publications WHERE id=?').get(id));});},
  revoke(user,id){owned('publications',user,id);transaction(db,()=>{db.prepare("UPDATE publications SET status='revoked',generation=generation+1 WHERE id=?").run(id);db.prepare('DELETE FROM preview_tokens WHERE publication_id=?').run(id);});return{status:'revoked'};},
  accessPublication(user,id){const p=db.prepare('SELECT p.*,m.directory,COALESCE((SELECT label FROM publication_names WHERE publication_id=p.id),m.title) AS title,c.active AS class_active,t.title AS course_title,s.version_no FROM publications p JOIN materials m ON m.id=p.material_id JOIN teaching_courses t ON t.id=p.course_id LEFT JOIN workshop_sources s ON s.material_id=m.id JOIN classes c ON c.id=p.class_id WHERE p.id=?').get(id);if(!p)throw problem(404,'材料不存在。');if(user.role==='teacher'&&p.teacher_id===user.id)return p;if(user.role!=='student'||p.status!=='published'||!p.class_active||!db.prepare('SELECT 1 FROM enrollments WHERE class_id=? AND student_id=? AND active=1').get(p.class_id,user.id))throw problem(403,'当前账号无权领取这份课堂材料。');return p;},
  answer(user,id,input){
   role(user,'student');
   const p=service.accessPublication(user,id);
   if(p.generation!==input.generation)throw problem(409,'材料已更新，请重新打开。');
   const item=db.prepare('SELECT * FROM publication_practice WHERE publication_id=?').get(id);
   if(!item)throw problem(404,'教师未开启练习。');
   const saved=db.prepare('SELECT rule FROM practice_rules WHERE publication_id=?').get(id);
   const rule=saved?JSON.parse(saved.rule):practiceRule(item);
   const key=[id,user.id,p.generation,input.submissionId===undefined?randomUUID():cleanText(input.submissionId,'提交编号',80)];
   return transaction(db,()=>{
     const old=db.prepare('SELECT correct,message FROM practice_submissions WHERE publication_id=? AND student_id=? AND generation=? AND submission_id=?').get(...key);
     if(old)return {correct:old.correct===null?null:!!old.correct,message:old.message};
     const result=grade(rule,input.answer);
     const receipt=db.prepare("SELECT attempts FROM practice_receipts WHERE publication_id=? AND student_id=? AND generation=? AND page=0 AND question='online'").get(...key.slice(0,3));
     db.prepare('INSERT INTO practice_submissions VALUES(?,?,?,?,2,?,?,?)').run(...key,result.correct===null?null:Number(result.correct),result.message,Number(!receipt));
     db.prepare("INSERT INTO practice_receipts VALUES(?,?,?,0,'online',1,?) ON CONFLICT(publication_id,student_id,generation,page,question) DO UPDATE SET attempts=attempts+1,correct=correct+excluded.correct").run(id,user.id,p.generation,Number(result.correct));
     return result;
   });
  },
  progress(user,id,input){
   role(user,'student');
   const p=service.accessPublication(user,id);
   if(input.generation!==p.generation)throw problem(409,'材料已更新，请重新打开。');
   if(!Number.isInteger(input.page)||input.page<1||input.page>61)throw problem(400,'阅读页码无效。');
   if(input.question!==undefined){
    const key=cleanText(input.question,'题目',240);
    if(typeof input.correct!=='boolean')throw problem(400,'缺少作答结果。');
    db.prepare('INSERT INTO practice_receipts VALUES(?,?,?,?,?,1,?) ON CONFLICT(publication_id,student_id,generation,page,question) DO UPDATE SET attempts=attempts+1,correct=correct+excluded.correct').run(id,user.id,p.generation,input.page,key,Number(input.correct));
   }else db.prepare('INSERT OR REPLACE INTO reading_positions VALUES(?,?,?,?)').run(id,user.id,p.generation,input.page);
   return {saved:true};
  },
  recordOpen(user,id){role(user,'student');const p=service.accessPublication(user,id);db.prepare('INSERT INTO read_receipts VALUES(?,?,?,?) ON CONFLICT(publication_id,student_id) DO UPDATE SET opened_at=excluded.opened_at').run(id,user.id,p.class_id,Date.now());},
  completeHistory(user,ids){
    role(user,'teacher');
    if(!Array.isArray(ids)||!ids.length||ids.length>1000)throw problem(400,'请选择需要补标的历史课次。');
    return transaction(db,()=>{
      const history=new Set(timeline(schedule.lessons(user)).history.map(l=>l.id));
      if(ids.some(id=>!history.has(id)))throw problem(409,'课次已发生变化，请刷新后重新核对历史课次。');
      for(const id of new Set(ids))service.setLessonCompleted(user,id,true);
      return {completed:new Set(ids).size};
    });
  },
  setLessonCompleted(user, lessonId, completed) {
   const lesson = owned('lessons', user, lessonId);
   if (typeof completed !== 'boolean') throw problem(400, '请指定授课状态。');
   if (completed) {
    db.prepare('INSERT INTO lesson_completions(lesson_id,teacher_id,completed_at) VALUES(?,?,?) ON CONFLICT(lesson_id) DO NOTHING')
      .run(lesson.id, user.id, Date.now());
   } else {
    db.prepare('DELETE FROM lesson_completions WHERE lesson_id=? AND teacher_id=?').run(lesson.id, user.id);
   }
   return { lessonId, completed };
  },
  dashboard(user){
   if(user.role==='teacher')return{semesters:rows(db.prepare('SELECT id,name,start_date,end_date FROM semesters WHERE teacher_id=? ORDER BY start_date DESC').all(user.id)),courses:rows(db.prepare('SELECT id,semester_id,title,subject_key FROM teaching_courses WHERE teacher_id=? ORDER BY created_at').all(user.id)),classes:rows(db.prepare('SELECT c.*, (SELECT COUNT(*) FROM enrollments e WHERE e.class_id=c.id AND e.active=1) AS member_count FROM classes c WHERE teacher_id=? ORDER BY created_at').all(user.id)),lessons:schedule.lessons(user),slots:schedule.slots(user),materials:rows(db.prepare('SELECT m.id,m.title,m.created_at,s.project_id,s.version_id,s.version_no FROM materials m LEFT JOIN workshop_sources s ON s.material_id=m.id WHERE m.teacher_id=? ORDER BY m.created_at DESC').all(user.id)),lessonMaterials:rows(db.prepare('SELECT lesson_id,material_id FROM lesson_materials WHERE teacher_id=?').all(user.id)),publications:receiptCounts(user.id)};
   role(user,'student');return{classes:rows(db.prepare('SELECT c.id,c.course_id,c.name,c.active,t.title AS course_title,u.display_name AS teacher_name,s.name AS semester_name FROM enrollments e JOIN classes c ON c.id=e.class_id JOIN teaching_courses t ON t.id=c.course_id JOIN semesters s ON s.id=t.semester_id JOIN users u ON u.id=c.teacher_id WHERE e.student_id=? AND e.active=1 ORDER BY s.start_date DESC,t.title').all(user.id)),publications:rows(db.prepare("SELECT p.id,p.material_id,(SELECT prompt FROM publication_practice WHERE publication_id=p.id) AS practice_prompt,(SELECT json_extract(rule,'$.numeric') FROM practice_rules WHERE publication_id=p.id) AS practice_numeric,p.course_id,p.class_id,p.published_at,p.generation,src.version_no,COALESCE((SELECT label FROM publication_names WHERE publication_id=p.id),m.title) AS title,(SELECT page FROM reading_positions WHERE publication_id=p.id AND student_id=e.student_id AND generation=p.generation) AS last_page,l.title AS lesson_title,l.week_no,t.title AS course_title,c.name AS class_name,u.display_name AS teacher_name,r.opened_at,EXISTS(SELECT 1 FROM publications prev JOIN workshop_sources prior ON prior.material_id=prev.material_id WHERE prev.class_id=p.class_id AND prev.lesson_id=p.lesson_id AND prior.project_id=src.project_id AND prior.version_no<src.version_no AND prev.published_at<=p.published_at) AS newer_version FROM publications p JOIN classes c ON c.id=p.class_id AND c.active=1 JOIN teaching_courses t ON t.id=p.course_id JOIN lessons l ON l.id=p.lesson_id JOIN materials m ON m.id=p.material_id LEFT JOIN workshop_sources src ON src.material_id=m.id JOIN users u ON u.id=p.teacher_id JOIN enrollments e ON e.class_id=c.id AND e.student_id=? AND e.active=1 LEFT JOIN read_receipts r ON r.publication_id=p.id AND r.student_id=e.student_id WHERE p.status='published' ORDER BY p.published_at DESC,p.id").all(user.id))};
  }
 };return service;
}
