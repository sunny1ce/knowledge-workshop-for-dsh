/** Explicit graph geometry. Coordinates and labels are shared by HTML and PPTX. */
const overlaps=(a,b,pad=.06)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>-pad&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>-pad;
function intersectsLine(box,line){
 let min=0,max=1;
 for(const [start,delta,lo,hi]of [[line.x1,line.x2-line.x1,box.x-.04,box.x+box.w+.04],[line.y1,line.y2-line.y1,box.y-.04,box.y+box.h+.04]]){
  if(Math.abs(delta)<1e-10){if(start<lo||start>hi)return false;continue;}
  const a=(lo-start)/delta,b=(hi-start)/delta;min=Math.max(min,Math.min(a,b));max=Math.min(max,Math.max(a,b));if(min>max)return false;
 }
 return true;
}
export function graphScene(visual){
 const nodes=visual.nodes.map((node,index)=>{
  const n=visual.nodes.length,angle=-Math.PI/2+index*2*Math.PI/n;
  const cx=n===2?2.3+index*7.4:6+4.7*Math.cos(angle),cy=n===2?1.9:1.9+1.26*Math.sin(angle);
  return{index,id:node.id,label:node.label,cx,cy,x:cx-1,y:cy-.48,w:2,h:.96};
 });
 const byId=new Map(nodes.map(node=>[node.id,node])),labels=[];
 const lines=visual.edges.flatMap((edge,index)=>{
  const from=byId.get(edge.from),to=byId.get(edge.to);if(!from||!to)return [];
  const dx=to.cx-from.cx,dy=to.cy-from.cy,length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length;
  const inset=1/Math.sqrt(ux*ux+(uy/.48)**2);
  return[{index,x1:from.cx+ux*inset,y1:from.cy+uy*inset,x2:to.cx-ux*inset,y2:to.cy-uy*inset,arrow:edge.directed!==false}];
 });
 for(const [index,edge]of visual.edges.entries()){
  const from=byId.get(edge.from),to=byId.get(edge.to);if(!from||!to)continue;
  const dx=to.cx-from.cx,dy=to.cy-from.cy,length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length;
  if(!edge.label)continue;
  let placed=null;
  for(const fraction of [.5,.35,.65,.25,.75]){
   for(const offset of [.24,-.24,.54,-.54,.85,-.85,0]){
    const candidate={index,label:edge.label,x:from.cx+dx*fraction-uy*offset-1.05,y:from.cy+dy*fraction+ux*offset-.25,w:2.1,h:.5};
    if(candidate.x<0||candidate.y<0||candidate.x+candidate.w>12||candidate.y+candidate.h>3.8)continue;
    if([...nodes,...labels].some(box=>overlaps(candidate,box)))continue;
    if(lines.some(line=>line.index!==index&&intersectsLine(candidate,line)))continue;
    placed=candidate;break;
   }
   if(placed)break;
  }
  if(!placed)throw new Error('关系标签过密，无法清晰排布；请缩短标签、减少连线或拆成多页。');
  labels.push(placed);
 }
 return{nodes,lines,labels};
}
export function validateGraph(visual){
 const ids=new Set(),linked=new Set(),pairs=new Set();
 for(const node of visual.nodes){if(ids.has(node.id))throw Error('关系图节点标识重复。');ids.add(node.id);}
 for(const edge of visual.edges){
  if(!ids.has(edge.from)||!ids.has(edge.to))throw Error('关系图的连线引用了不存在的节点。');
  if(edge.from===edge.to)throw Error('关系图暂不支持节点指向自身，请使用单独的步骤说明。');
  const pair=[edge.from,edge.to].sort().join('/');if(pairs.has(pair))throw Error('同一对节点只保留一条连接；往返消息请使用时序图。');pairs.add(pair);linked.add(edge.from);linked.add(edge.to);
 }
 if([...ids].some(id=>!linked.has(id)))throw Error('关系图存在未连接节点，请补充关系或移除无关节点。');
 graphScene(visual);
}
