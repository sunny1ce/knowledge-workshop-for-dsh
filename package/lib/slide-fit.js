import {visualScene} from './slide-design.js';
import {graphScene} from './slide-graph.js';
import {matrixScene} from './slide-matrix.js';
// Reject only newly introduced visual structures that cannot fit legibly on a slide.
export function textFits(content,width,height,size=14){
 const lines=String(content).split('\n').reduce((sum,line)=>sum+Math.max(1,Math.ceil([...line].reduce((units,c)=>units+(c.codePointAt(0)>255?1.1:.65),0)*size/(width*72))),0);
 return lines*size*1.35<=height*72;
}
export function visualFitIssues(slide){
 const visual=slide.visual;if(!visual)return[];const issues=[];
 const check=(text,w,h,field)=>{if(!textFits(text,w,h))issues.push({field,message:'内容超过可读版式容量，请精简图中说明或拆页，完整解释放入讲稿。'});};
 check(slide.title,11.6,.6,'title');
 for(const [i,bullet]of slide.bullets.entries())check(bullet,10.85,1.08/slide.bullets.length,`bullets[${i}]`);
 if(visual.type==='code'){check(visual.language||'代码示例',11.4,.3,'visual.language');check(visual.code,11.4,2.96,'visual.code');return issues;}
 if(visual.type==='graph'){
  const scene=graphScene(visual);
  for(const node of scene.nodes)check(node.label,node.w-.3,node.h-.2,`visual.nodes[${node.index}].label`);
  for(const label of scene.labels)check(label.label,label.w-.1,label.h-.06,`visual.edges[${label.index}].label`);
  return issues;
 }
 if(visual.type==='matrix'){
  for(const box of matrixScene(visual).boxes)check(box.label,box.w-.2,box.h-.12,box.kind==='cell'?`visual.cells[${box.row}][${box.column}]`:`visual.${box.kind==='row'?'rows':'columns'}[${box.kind==='row'?box.row:box.column}]`);
  return issues;
 }
 for(const box of visualScene(visual).boxes){
  if(box.actor){check(box.label,box.w-.1,box.h-.08,'visual.participant');continue;}
  const item=visual.items[box.index],field=`visual.items[${box.index}]`;
  if(box.message){check(item.label,box.w*.48,box.h,field+'.label');check(item.detail,box.w*.48,box.h,field+'.detail');}
  else if(visual.type==='derivation'){check(item.label,box.w*.55-.3,box.h-.14,field+'.label');check(item.detail,box.w*.43-.15,box.h-.14,field+'.detail');}
  else{const labelH=Math.min(1.05,box.h*.34);check(item.label,box.w-.4,labelH,field+'.label');check(item.detail,box.w-.4,box.h-labelH-.65,field+'.detail');}
 }
 return issues;
}
