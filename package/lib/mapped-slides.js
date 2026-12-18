import {pageLayout,resolveSlideTokens} from './slide-template.js';
import {drawVisual,fontFor} from './slide-pptx.js';
import {snapshot,moduleNotes} from './module-runtime.js';
import {teachingText} from './teaching-script.js';
import {demoHref} from './demo-path.js';
import {escapeHtml as e} from './html.js';

function visualIn(pptx,slide,visual,colors,box){
  const sx=box.w/12.2,sy=box.h/3.95;
  const placed={};
  for(const key of ['addShape','addText'])placed[key]=(v,o)=>slide[key](v,{...o,
    x:box.x+(o.x-.58)*sx,y:box.y+(o.y-1.78)*sy,w:o.w*sx,h:o.h*sy,
    ...(key==='addText'?{fontFace:colors.bodyFont||o.fontFace,fontSize:Math.max(7,o.fontSize*Math.min(sx,sy))}:{})});
  drawVisual(pptx,placed,visual,colors);
}
export function mappedSlide(pptx,course,item,page){
  const p=resolveSlideTokens(course),layout=pageLayout(course,item),s=pptx.addSlide();
  const {title,body,figure,logo,footer}=layout;
  s.background={color:layout.background||p.paper};
  const text=(value,box,size,extra={})=>s.addText(value,{...box,fontFace:p.bodyFont||'Microsoft YaHei',fontSize:fontFor(value,box.w,box.h,size,9),color:p.ink,margin:0,valign:'mid',...extra});
  if(logo)s.addImage({data:'data:image/png;base64,'+logo.base64,...logo.box});
  if(footer)text(footer.text,footer.box,11,{color:p.muted});
  text(item.title,title,32,{bold:true,fontFace:p.headingFont||'Microsoft YaHei'});
  const lines=item.cover?[course.audience+' · '+course.durationMinutes+' 分钟','学习目标',...course.objectives]:item.bullets;
  const demo=course.demos.find(m=>m.id===item.demoId);
  const links=[];
  if(item.blocks)links.push(['打开动态课件','presentation.html#slide-'+page]);
  if(demo)links.push(['打开课堂演示',demoHref(demo)]);
  const lh=Math.min(.42,body.h/(lines.length+links.length+1)),row=(body.h-lh*links.length)/Math.max(1,lines.length);
  lines.forEach((v,i)=>text(v,{...body,h:row,y:body.y+row*i},item.cover?20:22));
  links.forEach(([v,url],i)=>text(v,{...body,h:lh,y:body.y+row*lines.length+i*lh},15,{color:p.accent,underline:true,hyperlink:{url}}));
  if(item.visual)visualIn(pptx,s,item.visual,p,{...figure,h:figure.h*(item.blocks?.length ? .45 : 1)});
  const blocks=item.blocks||[];
  for(const [i,b] of blocks.entries()){
    const m=course.modules.find(m=>m.id===b.moduleId);
    const columns=blocks.length>1?2:1;
    const area=figure.h*(item.visual ? .52 : 1);
    const w=b.frame?figure.w*b.frame.w/12:figure.w/columns,h=b.frame?area*b.frame.h/12:area/Math.ceil(blocks.length/columns);
    const x=figure.x+(b.frame?figure.w*b.frame.x/12:i%columns*w);
    const y=figure.y+(item.visual?figure.h*.48:0)+(b.frame?area*b.frame.y/12:Math.floor(i/columns)*h);
    const data=snapshot(m,b).toString('base64');
    const url=m.source?'modules/'+m.id+'/index.html':'presentation.html#slide-'+page;
    const iw=Math.min(w*.97,(h-.06)*2),ih=iw/2;
    s.addImage({data:'data:image/png;base64,'+data,x:x+(w-iw)/2,y:y+(h-ih)/2,w:iw,h:ih,hyperlink:{url,tooltip:m.title}});
  }
  let notes=item.cover?'学生基础 '+course.prerequisites+'\n'+lines.join('\n'):teachingText(item);
  if(demo)notes+='\n'+demoHref(demo)+'\n'+demo.steps.join('\n')+'\n'+demo.expectedResult+'\n'+demo.explanation;
  if(blocks.length)notes+='\n'+moduleNotes(course,item,page)+'\n网页放映提供交互，PPTX 为静态图。';
  if(notes.trim())s.addNotes(notes.trim());
}
export function webTemplate(course,item,index){
  if(!course.templateRef)return '';
  const t=resolveSlideTokens(course),l=pageLayout(course,item);
  const style=b=>'left:'+100*b.x/l.width+'%;top:'+100*b.y/l.height+'%;width:'+100*b.w/l.width+'%;min-height:'+100*b.h/l.height+'%';
  const id='#slide-'+index;
  return '<style>'+id+'{background:#'+l.background+';color:#'+t.ink+';font-family:"'+t.bodyFont+'",sans-serif;border:0}'+id+' h1{color:#'+t.ink+';font-family:"'+t.headingFont+'",sans-serif}'+id+' :is(.slide-meta,.slide-demo,h2){color:#'+t.accent+'}'+
    '@media(min-width:960px){'+id+'{width:100%;max-width:100%;aspect-ratio:'+l.width+'/'+l.height+';min-height:0;padding:0}'+id+' h1{position:absolute;margin:0;'+style(l.title)+';font-size:clamp(22px,2.35vw,38px)}'+
    id+' .mapped-body{position:absolute;'+style(l.body)+'}'+id+' ul{font-size:clamp(16px,1.47vw,24px)}'+
    (l.figure?id+' .mapped-figure{position:absolute;'+style(l.figure)+'}':'')+
    id+' .mapped-figure .module-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr))}'+
    id+' .mapped-figure .slide-visual{max-width:100%}'+id+' .mapped-decoration{position:absolute;display:block}}'+
    '@media(max-width:959px){'+id+' .mapped-decoration{display:none}}</style>'+
    (l.logo?'<img alt="" class="mapped-decoration" style="'+style(l.logo.box)+';height:'+l.logo.box.h*100/l.height+'%;object-fit:contain" src="data:image/png;base64,'+l.logo.base64+'">':'')+
    (l.footer?'<small class="mapped-decoration" style="'+style(l.footer.box)+'">'+e(l.footer.text)+'</small>':'');
}
