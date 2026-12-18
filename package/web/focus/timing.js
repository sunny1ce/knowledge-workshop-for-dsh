export function interactionSeconds(slide){
  if(Number.isInteger(slide.interactionSeconds))return slide.interactionSeconds;
  const planned=String(slide.notes||'').matchAll(/(\d+)\s*(秒|分钟)(?:钟)?(?:让学生|带学生|供学生|给学生|用于|进行|的时间)?(?:独立|小组|自由)?(?:思考|作答|计算|讨论|预测|提问|演示|操作)/g);
  return [...planned].reduce((sum,m)=>sum+Number(m[1])*(m[2]==='分钟'?60:1),0);
}

export function pageBudget(slide){
 const reserved=interactionSeconds(slide),buffer=slide.bufferSeconds||0;
 const available=Math.max(0,slide.minutes*60-reserved-buffer);
 const speaking=Math.ceil((slide.teaching?.script||slide.notes||'').length*60/260);
 return {reserved,buffer,available,speaking};
}
export function allocateMinutes(course){
 const items=course.slides.map(pageBudget);
 const minutes=items.map(t=>Math.max(1,Math.ceil((t.reserved+t.buffer)/60)));
 let left=course.durationMinutes-minutes.reduce((a,b)=>a+b,0);
 if(left<0)return null;
 while(left-->0){
   const gaps=items.map((t,i)=>minutes[i]>=240?-Infinity:t.speaking+t.reserved+t.buffer-minutes[i]*60);
   const max=Math.max(...gaps);if(!Number.isFinite(max))return null;
   minutes[gaps.indexOf(max)]++;
 }
 return minutes;
}
