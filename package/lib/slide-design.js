/** Shared native-PPT/browser diagram geometry in a 12 × 3.8 logical scene. */
export const slidePalette=Object.freeze({paper:'F8FAFD',ink:'15191F',accent:'245FC5',muted:'536174',line:'C9D6E8',wash:'EDF3FC',mint:'E9F5EF',white:'FFFFFF'});
export const visualLabels={concept:'概念关系',comparison:'对照分析',process:'过程步骤',sequence:'消息时序',derivation:'逐步推导',code:'代码讲解',graph:'关系图',matrix:'矩阵'};
export function visualScene(visual){
 const boxes=[],lines=[];if(!visual||visual.type==='code')return{boxes,lines};
 const items=visual.items;
 const box=(index,x,y,w,h,extra={})=>boxes.push({index,x,y,w,h,...extra});
 const line=(x1,y1,x2,y2,arrow=true)=>lines.push({x1,y1,x2,y2,arrow});
 if(visual.type==='comparison')items.forEach((item,i)=>box(i,i*6.2,.12,5.8,3.5));
 if(visual.type==='concept'||visual.type==='process'){
  const gap=.4,w=(12-gap*(items.length-1))/items.length;
  items.forEach((item,i)=>{box(i,i*(w+gap),.4,w,3);if(i)line(i*(w+gap)-gap,1.9,i*(w+gap),1.9,visual.type==='process');});
 }
 if(visual.type==='derivation'){
  const h=3.6/items.length;items.forEach((item,i)=>box(i,0,i*h,12,h-.12));
 }
 if(visual.type==='sequence'){
  const actors=[...new Set(items.flatMap(item=>[item.from,item.to]))];const xFor=name=>.75+actors.indexOf(name)*10.5/(actors.length-1);
  actors.forEach((label,i)=>{box(null,xFor(label)-.72,0,1.44,.55,{label,actor:true});line(xFor(label),.6,xFor(label),3.8,false);});
  items.forEach((item,i)=>{const y=.8+i*(2.9/items.length);line(xFor(item.from),y+.6,xFor(item.to),y+.6);box(i,Math.min(xFor(item.from),xFor(item.to))+.08,y,Math.abs(xFor(item.from)-xFor(item.to))-.16,.56,{message:true});});
 }
 return{boxes,lines};
}
