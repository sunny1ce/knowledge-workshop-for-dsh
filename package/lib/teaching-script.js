import {escapeHtml as e} from './html.js';

/** Ordered teacher-only content shared by HTML, Markdown and PPTX notes. */
export function teachingSections(slide){
 const sections=[],guide=slide.teaching;
 const entry=(text,field,id,label='')=>({text,field,id,label});
 if(guide){
  sections.push({key:'script',title:'讲授正文',entries:[entry(guide.script,'teaching.script','script')]});
  if(guide.checks)sections.push({key:'checks',title:'课堂提问',entries:guide.checks.flatMap((item,i)=>[
   entry(item.question,`teaching.checks[${i}].question`,`check-${i}-question`,`问题 ${i+1}`),
   entry(item.answer,`teaching.checks[${i}].answer`,`check-${i}-answer`,'参考答案')
  ])});
  if(guide.misconceptions)sections.push({key:'misconceptions',title:'易错点',entries:guide.misconceptions.flatMap((item,i)=>[
   entry(item.mistake,`teaching.misconceptions[${i}].mistake`,`misconception-${i}-mistake`,'常见误解'),
   entry(item.correction,`teaching.misconceptions[${i}].correction`,`misconception-${i}-correction`,'纠正要点')
  ])});
  if(guide.transition)sections.push({key:'transition',title:'过渡语',entries:[entry(guide.transition,'teaching.transition','transition')]});
 }
 if(slide.notes)sections.push({key:'notes',title:guide?'备课备注':'讲者备注',entries:[entry(slide.notes,'notes','notes')]});
 return sections;
}

export function teachingText(slide,{markdown=false}={}){
 if(!slide.teaching)return slide.notes;
 // These fields are plain speech, including literal code or security examples.
 // Entities also stop GFM bare-URL autolinks from reinterpreting code examples.
 const literal=value=>markdown?value.replace(/[!-~]/g,char=>/[a-z0-9]/i.test(char)?char:`&#${char.charCodeAt(0)};`).replace(/^[ \t]+/gm,space=>space.replace(/ /g,'&#32;').replace(/\t/g,'&#9;')).replace(/\r\n?/g,'\n').replace(/\n/g,'  \n'):value;
 return teachingSections(slide).map(section=>`${markdown?'### ':''}${section.title}\n\n`+section.entries.map(item=>`${item.label?item.label+'\n\n':''}${literal(item.text)}`).join('\n\n')).join('\n\n');
}

export function renderTeaching(slide,index){
 const sections=teachingSections(slide).map(section=>`<section class="teaching-section teaching-${section.key}"><h3${section.key==='script'?` id="teaching-${index}-heading"`:''}>${section.title}</h3>${section.entries.map(item=>`${item.label?`<h4>${e(item.label)}</h4>`:''}<p class="prose" id="teaching-${index}-${item.id}" data-course-field="slides[${index}].${item.field}">${e(item.text)}</p>`).join('')}</section>`).join('');
 return sections ? `<section class="notes-teaching" id="teaching-${index}" aria-label="逐页讲授脚本">${sections}</section>` : '';
}
