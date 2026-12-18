import {auditTeaching,placeholderIssues} from './teaching-audit.js';

/** Static editorial hints and limited recalculation do not certify teaching correctness. */
export function assessSlideQuality(course){
 const issues=[],titles=new Set();let repeated=0,last=null;
 for(const [index,slide]of course.slides.entries()){
  const page=index+2,add=(code,message)=>issues.push({severity:'warning',code,page,path:`slides[${index}]`,message});
  const density=slide.bullets.reduce((sum,s)=>sum+[...s].length,0);
  if(density>220||slide.visual&&density>110)add('slide-density','投屏正文偏密，建议压缩结论或拆页，详细说明放入讲稿。');
  if(titles.has(slide.title))add('repeated-title','存在相同页面标题，建议让标题明确本页的知识任务。');titles.add(slide.title);
  const layout=slide.visual?.type||'keypoints';repeated=layout===last?repeated+1:1;last=layout;
  if(repeated===5)add('repeated-layout','连续五页采用同一结构，可核对是否适合增加图解、对照或练习；无需为变化而改变内容。');
  if(slide.teaching){
   const normalize=value=>value.replace(/\s+/g,' ').trim();
   if(normalize(slide.teaching.script)===normalize(slide.bullets.join(' ')))add('script-repeats-bullets','讲授正文与投屏要点相同，建议补充可直接口述的解释、例子和依据。');
   if(slide.kind==='quiz'&&!slide.teaching.checks?.length)add('quiz-without-checks','随堂检验页的逐页讲稿缺少问题与参考答案，请核对教师如何提问和判断。');
  }
 }
 const teaching=auditTeaching(course);
 issues.push(...placeholderIssues(course),...teaching.issues);
 return{version:1,browserChecked:false,pptxChecked:false,teachingCorrectnessChecked:false,teaching,issues};
}
