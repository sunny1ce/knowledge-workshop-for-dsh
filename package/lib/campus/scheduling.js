import { randomUUID } from 'node:crypto';
import { cleanText, problem, row, rows, transaction } from './database.js';
import { applies, byTime, classDate, planLessons, weekOf, weeksIn } from './calendar.js';

const check = (ok, message) => { if (!ok) throw problem(400, message); };
const clock = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
function details(data) {
  const { startTime: start, endTime: end } = data;
  check((!start && !end) || (clock(start) && clock(end) && start < end), '请同时填写开始与结束时间，结束时间须晚于开始时间。');
  return [start || null, end || null, data.room ? cleanText(data.room, '上课地点', 80) : ''];
}

export function createScheduler(db, owned) {
  function termFor(user, courseId) {
    const course = owned('teaching_courses', user, courseId);
    return row(owned('semesters', user, course.semester_id));
  }
  function checkClass(user, courseId, classId) {
    if (classId) check(owned('classes',user,classId).course_id === courseId, '教学班不属于当前课程。');
  }
  const slots = user => rows(db.prepare('SELECT * FROM course_slots WHERE teacher_id=? ORDER BY weekday,start_time').all(user.id));
  const lessons = user => rows(db.prepare(`SELECT l.id,l.course_id,l.title,l.week_no,l.position,l.lesson_date,p.completed_at,
    d.class_id,d.start_time,d.end_time,d.room,d.slot_id,d.original_week FROM lessons l
    LEFT JOIN lesson_completions p ON p.lesson_id=l.id AND p.teacher_id=l.teacher_id
    LEFT JOIN lesson_details d ON d.lesson_id=l.id AND d.teacher_id=l.teacher_id
    WHERE l.teacher_id=? ORDER BY l.position`).all(user.id)).sort(byTime);

  function saveSlot(user, courseId, input, id = null) {
    const term = termFor(user,courseId);
    const { weekday, firstWeek, lastWeek, frequency, classId } = input;
    checkClass(user, courseId, classId);
    if (id) check(owned('course_slots',user,id).course_id === courseId,'排课规则所属课程不匹配。');
    check(Number.isInteger(weekday) && weekday >= 1 && weekday <= 7, '请选择上课星期。');
    check(['all','odd','even'].includes(frequency), '请选择每周、单周或双周。');
    check(Number.isInteger(firstWeek) && Number.isInteger(lastWeek) && firstWeek >= 1 &&
      lastWeek <= weeksIn(term) && firstWeek <= lastWeek, '请检查起止教学周。');
    const times = details(input);
    check(planLessons(term, [input], []).length, '该范围内没有符合条件的上课日期。');
    const sameTime = slots(user).some(s => s.courseId === courseId && s.id !== id &&
      s.weekday === weekday && (!s.startTime || !times[0] || (s.startTime<times[1] && times[0]<s.endTime)) &&
      (!s.classId || !classId || s.classId === classId) &&
      Array.from({length:lastWeek-firstWeek+1},(_,i)=>firstWeek+i).some(w=>applies(s,w) && applies(input,w)));
    check(!sameTime, '已有相同班级和上课时间的规则，请调整时段或周次。');
    const values = [classId || null, weekday, firstWeek, lastWeek, frequency, ...times];
    if (id) db.prepare(`UPDATE course_slots SET class_id=?,weekday=?,first_week=?,last_week=?,frequency=?,
      start_time=?,end_time=?,room=? WHERE id=?`).run(...values,id);
    else {
      id = randomUUID();
      db.prepare('INSERT INTO course_slots VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id,user.id,courseId,...values);
    }
    return row(owned('course_slots',user,id));
  }

  function insert(user, input, id = null) {
    const {courseId, weekNo} = input;
    const term = termFor(user,courseId);
    const title = cleanText(input.title,'课次主题');
    check(Number.isInteger(weekNo) && weekNo >= 1 && weekNo <= weeksIn(term), '课次周次超出学期范围。');
    let slot = null;
    if (!id && input.slotId) {
      slot = row(owned('course_slots',user,input.slotId));
      check(slot.courseId === courseId && applies(slot,weekNo), '该上课规则不适用于所选周次。');
      check(!db.prepare('SELECT 1 FROM lesson_details WHERE slot_id=? AND original_week=?').get(slot.id,weekNo),
        '这一周已安排该时段。可编辑原课次，或选择自定义时间添加补课。');
    }
    const date = input.lessonDate || (slot ? classDate(term,weekNo,slot.weekday) : null);
    if (date || slot) {
      check(typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0,10) === date && date >= term.startDate && date <= term.endDate &&
        weekOf(term,date) === weekNo, '课次日期应在学期范围内，且与所选周次一致。');
    }
    const classId = slot?.classId || input.classId || null;
    checkClass(user,courseId,classId);
    const times = details({...slot,...input});
    if(date && times[0]){
      const conflict=db.prepare(`SELECT l.title,d.start_time,d.end_time FROM lessons l JOIN lesson_details d ON d.lesson_id=l.id
        WHERE l.teacher_id=? AND l.lesson_date=? AND l.id<>? AND d.start_time<? AND d.end_time>? LIMIT 1`)
        .get(user.id,date,id||'',times[1],times[0]);
      check(!conflict,conflict && date+' 与《'+conflict.title+'》的 '+conflict.start_time+'–'+conflict.end_time+' 冲突，请调整上课时间。');
    }
    if (id) {
      const existing = owned('lessons',user,id);
      check(existing.course_id === courseId, '课次所属课程不匹配。');
      if (classId) check(!db.prepare("SELECT 1 FROM publications WHERE lesson_id=? AND status='published' AND class_id<>?").get(id,classId),
        '请先撤回其他教学班的已发布材料。');
      db.prepare('UPDATE lessons SET title=?,week_no=?,lesson_date=? WHERE id=?').run(title,weekNo,date,id);
    } else {
      id = randomUUID();
      const position = db.prepare('SELECT COALESCE(MAX(position),0)+1 AS n FROM lessons WHERE course_id=?').get(courseId).n;
      db.prepare('INSERT INTO lessons VALUES(?,?,?,?,?,?,?,?)').run(id,user.id,courseId,title,weekNo,position,date,Date.now());
    }
    db.prepare(`INSERT INTO lesson_details VALUES(?,?,?,?,?,?,?,?,?)
      ON CONFLICT(lesson_id) DO UPDATE SET class_id=excluded.class_id,start_time=excluded.start_time,
      end_time=excluded.end_time,room=excluded.room`).run(id,user.id,courseId,classId,...times,slot?.id||null,slot?weekNo:null);
    return row(owned('lessons',user,id));
  }
  function generate(user,courseId) {
    return transaction(db,()=>{
      const term = termFor(user,courseId);
      const matches = item => item.courseId === courseId;
      const rules = slots(user).filter(matches);
      check(rules.length,'请先设置上课规律。');
      const pending = planLessons(term,rules,lessons(user).filter(matches));
      for (const item of pending) insert(user,{...item,title:'待定主题'});
      return {created:pending.length};
    });
  }
  return { slots, lessons, saveSlot, generate,
    removeSlot(user,id) {
      owned('course_slots',user,id);
      db.prepare('DELETE FROM course_slots WHERE id=?').run(id);
      return { removed:true };
    },
    createLesson: (user,input) => transaction(db,()=>insert(user,input)),
    editLesson: (user,id,input) => transaction(db,()=>insert(user,input,id))
  };
}
