import {slidePalette as defaultPalette,visualScene} from './slide-design.js';
import {graphScene} from './slide-graph.js';
import {matrixScene} from './slide-matrix.js';

export function fontFor(content,width,height,preferred,minimum=14){
 const widths=content.split('\n').map(line=>Array.from(line).reduce((sum,c)=>sum+(c.codePointAt(0)>255?1.1:.65),0));
 for(let size=preferred;size>=minimum;size--){const lines=widths.reduce((sum,units)=>sum+Math.max(1,Math.ceil(units*size/(width*72))),0);if(lines*size*1.35<=height*72)return size;}
 return minimum;
}
export function drawVisual(pptx,slide,visual,palette=defaultPalette){
 const text=(value,x,y,w,h,size=20,extra={})=>slide.addText(value,{x,y,w,h,fontFace:'Microsoft YaHei',fontSize:fontFor(value,w,h,size),color:palette.ink,margin:0,breakLine:false,valign:'mid',...extra});
 const rect=(x,y,w,h,fill=palette.wash)=>slide.addShape(pptx.ShapeType.roundRect,{x,y,w,h,rectRadius:.12,radius:.12,fill:{color:fill},line:{color:palette.line,width:1}});
 if(visual.type==='matrix'){
  for(const box of matrixScene(visual).boxes){
   const x=.67+box.x,y=1.9+box.y;
   if(box.kind==='cell')slide.addShape(pptx.ShapeType.rect,{x:x+.035,y:y+.035,w:box.w-.07,h:box.h-.07,fill:{color:box.emphasized?palette.mint:palette.white},line:{color:box.emphasized?palette.accent:palette.line,width:box.emphasized?2:1}});
   text(box.label,x+.1,y+.06,box.w-.2,box.h-.12,box.kind==='cell'?26:18,{align:'center',bold:box.emphasized||box.kind!=='cell',color:box.kind==='cell'?palette.ink:palette.muted});
  }
  return;
 }
 if(visual.type==='graph'){
  const scene=graphScene(visual),ox=.67,oy=1.9;
  for(const line of scene.lines){const x1=ox+line.x1,y1=oy+line.y1,x2=ox+line.x2,y2=oy+line.y2;slide.addShape(pptx.ShapeType.line,{x:Math.min(x1,x2),y:Math.min(y1,y2),w:Math.abs(x2-x1),h:Math.abs(y2-y1),flipH:x2<x1,flipV:y2<y1,line:{color:palette.relation||'5376A5',width:1.4,...(line.arrow?{endArrowType:'triangle'}:{})}});}
  for(const node of scene.nodes){slide.addShape(pptx.ShapeType.ellipse,{x:ox+node.x,y:oy+node.y,w:node.w,h:node.h,fill:{color:palette.wash},line:{color:palette.accent,width:1.2}});text(node.label,ox+node.x+.15,oy+node.y+.1,node.w-.3,node.h-.2,21,{bold:true,align:'center'});}
  for(const label of scene.labels){slide.addShape(pptx.ShapeType.rect,{x:ox+label.x,y:oy+label.y,w:label.w,h:label.h,fill:{color:palette.paper},line:{color:palette.paper,transparency:100}});text(label.label,ox+label.x+.05,oy+label.y+.03,label.w-.1,label.h-.06,16,{align:'center',color:palette.muted});}
  return;
 }
 if(visual.type==='code'){
  rect(.67,1.9,12,3.85);text(visual.language||'代码示例',.94,2.08,11.4,.3,14,{color:palette.muted});
  text(visual.code,.94,2.54,11.4,2.96,18,{fontFace:'Consolas',valign:'top',color:palette.code||'182F54'});return;
 }
 const scene=visualScene(visual),offsetX=.67,offsetY=1.9;
 for(const line of scene.lines){const x1=offsetX+line.x1,y1=offsetY+line.y1,x2=offsetX+line.x2,y2=offsetY+line.y2;
  slide.addShape(pptx.ShapeType.line,{x:Math.min(x1,x2),y:Math.min(y1,y2),w:Math.abs(x2-x1),h:Math.abs(y2-y1),flipH:x2<x1,flipV:y2<y1,line:{color:palette.relation||'5376A5',width:1.3,...(line.arrow?{endArrowType:'triangle'}:{dashType:'dash'})}});
 }
 for(const box of scene.boxes){
  const x=offsetX+box.x,y=offsetY+box.y,{w,h}=box,item=visual.items[box.index];
  if(box.actor){rect(x,y,w,h);text(box.label,x+.05,y+.04,w-.1,h-.08,16,{align:'center'});continue;}
  if(box.message){
   slide.addShape(pptx.ShapeType.rect,{x,y,w,h,fill:{color:palette.paper},line:{color:palette.paper,transparency:100}});
   text(item.label,x+.04,y,w*.48,h,17,{bold:true});text(item.detail,x+w*.5,y,w*.48,h,14,{color:palette.muted});continue;
  }
  if(visual.type==='derivation'){
   slide.addShape(pptx.ShapeType.line,{x,y:y+h,w,h:0,line:{color:palette.line,width:1}});
   text(item.label,x+.15,y+.07,w*.55-.3,h-.14,24,{bold:true});text(item.detail,x+w*.57,y+.07,w*.43-.15,h-.14,18,{color:palette.muted});continue;
  }
  rect(x,y,w,h,visual.type==='comparison'&&box.index===1?palette.mint:palette.wash);
  const labelH=Math.min(1.05,h*.34);
  text(item.label,x+.2,y+.25,w-.4,labelH,26,{bold:true});
  text(item.detail,x+.2,y+.4+labelH,w-.4,h-labelH-.65,21,{valign:'top',color:palette.secondary||'354963'});
 }
}
