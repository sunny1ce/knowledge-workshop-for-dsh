// Civil dates stay in YYYY-MM-DD. Calculations use UTC so a DST change cannot move a lesson.
const day = 86400000;
export function addDays(date, count) {
  return new Date(Date.parse(date) + count * day).toISOString().slice(0, 10);
}
export const weekOf = (term, date) => Math.floor((Date.parse(date) - Date.parse(term.startDate)) / (7 * day)) + 1;
export const weeksIn = term => weekOf(term, term.endDate);
export const weekday = date => new Date(date).getUTCDay() || 7;
export const dayNames = ['一','二','三','四','五','六','日'];

export function classDate(term, week, dayOfWeek) {
  if (!Number.isInteger(week) || week < 1 || week > weeksIn(term) ||
      !Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) return '';
  const date = addDays(term.startDate, (week - 1) * 7 + (dayOfWeek + 7 - weekday(term.startDate)) % 7);
  return date <= term.endDate ? date : '';
}

export function applies(slot, week) {
  return week >= slot.firstWeek && week <= slot.lastWeek &&
    (slot.frequency === 'all' || (slot.frequency === 'odd' ? week % 2 === 1 : week % 2 === 0));
}

export function byTime(a, b) {
  return a.weekNo - b.weekNo || (a.lessonDate || 'z').localeCompare(b.lessonDate || 'z') ||
    (a.startTime || 'z').localeCompare(b.startTime || 'z');
}

// The same projection drives the confirmation dialog and the transactional insert.
export function planLessons(term, slots, lessons) {
  const pending = [], seen = new Map(), done = new Set();
  const remember = lesson => {
    if (!seen.has(lesson.lessonDate)) seen.set(lesson.lessonDate, []);
    seen.get(lesson.lessonDate).push(lesson);
  };
  for (const lesson of lessons) {
    if (lesson.lessonDate) remember(lesson);
    if (lesson.slotId) done.add(lesson.slotId + '/' + lesson.originalWeek);
  }
  for (const slot of slots) {
    for (let weekNo = slot.firstWeek; weekNo <= slot.lastWeek; weekNo++) {
      if (!applies(slot, weekNo) || done.has(slot.id + '/' + weekNo)) continue;
      const lessonDate = classDate(term, weekNo, slot.weekday);
      const lesson = { courseId: slot.courseId, classId: slot.classId, slotId: slot.id, weekNo, lessonDate,
        startTime: slot.startTime, endTime: slot.endTime, room: slot.room };
      // Legacy lessons may have a date without a time or class. Keep their reserved day.
      if (!lessonDate || seen.get(lessonDate)?.some(l =>
        (!l.classId || !lesson.classId || l.classId === lesson.classId) &&
        (!l.startTime || !lesson.startTime || l.startTime === lesson.startTime))) continue;
      remember(lesson);
      pending.push(lesson);
    }
  }
  return pending.sort(byTime);
}
export function localClock(instant=new Date()) {
  const dateTime = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(instant);
  return {date:dateTime.slice(0,10),time:dateTime.slice(-5)};
}

export function lessonState(lesson,now=localClock()) {
  if(lesson.completedAt)return '已授课';
  if(!lesson.lessonDate)return '日期待定';
  if(lesson.lessonDate<now.date || (lesson.lessonDate===now.date && lesson.endTime && lesson.endTime<=now.time))return '历史未标记';
  if(lesson.lessonDate>now.date)return '未来课程';
  return lesson.startTime && lesson.startTime<=now.time ? '授课时段内' : '待授课';
}
export function timeline(lessons,now=localClock()){
  const sorted=lessons.slice().sort((a,b)=>(a.lessonDate||'z').localeCompare(b.lessonDate||'z')||
    (a.startTime||'z').localeCompare(b.startTime||'z')||a.weekNo-b.weekNo);
  const history=sorted.filter(l=>lessonState(l,now)==='历史未标记');
  const upcoming=sorted.filter(l=>['未来课程','待授课'].includes(lessonState(l,now)));
  return {sorted,history,upcoming};
}
export function overlaps(a,b){
  return a.lessonDate && a.lessonDate===b.lessonDate && a.startTime && b.startTime &&
    a.startTime<b.endTime && b.startTime<a.endTime;
}
