const $=id=>document.getElementById(id);
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const overlap=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
export function autoFrames(blocks){
 const count=blocks.length;
 if(count===1)return [{x:0,y:0,w:12,h:12}];
 if(count===2&&blocks.some(b=>b.slot==='footer'))return blocks.map(b=>({x:0,y:b.slot==='footer'?6:0,w:12,h:6})).map((f,i,a)=>a[0].y===a[1].y?{...f,y:i*6}:f);
 return blocks.map((_,i)=>({x:i%2*6,y:i>=2?6:0,w:count===3&&i===2?12:6,h:count>2?6:12}));
}
export function makeCanvas({remember,render,notice}){
 let chosen,previous,cancelDrag;
 const stage=$('stage');
 const help=$('drag-help'),hint=help.textContent;
 function edit(node,value,apply){
   node.value=value;
   let recorded=false;
   node.oninput=()=>{if(!recorded){remember();recorded=true;}apply(node.value);};
   node.onblur=()=>{recorded=false;};
 }
 function draw(course,item,index){
   cancelDrag?.();
   if(item!==previous)chosen=null;
   previous=item;
   $('canvas-title').textContent='第 '+(index+2)+' 页';
   edit($('slide-title'),item.title,v=>{
     item.title=v;
     const title=$('outline').querySelector('[aria-current=page] b');
     if(title)title.textContent=String(index+2).padStart(2,'0')+'　'+v;
     $('page').selectedOptions[0].textContent='第 '+(index+2)+' 页 · '+v;
   });
   edit($('notes'),item.notes,v=>item.notes=v);
   $('points').replaceChildren();
   (item.bullets.length?item.bullets:['']).forEach((point,i)=>{
     const node=document.createElement('input');node.maxLength=90;node.setAttribute('aria-label','要点 '+(i+1));
     node.placeholder=i?'添加教学要点':'输入第一条教学要点，实验或测验页可留空';
     const row=document.createElement('div');row.className='point-row';
     edit(node,point,v=>item.bullets[i]=v);row.append(node);$('points').append(row);
     if(item.bullets.length>1){
       const remove=document.createElement('button');remove.textContent='×';
       remove.setAttribute('aria-label','删除要点 '+(i+1));
       remove.onclick=()=>{remember();item.bullets.splice(i,1);render();};row.append(remove);
     }
   });
   const blocks=item.blocks||[];
   stage.replaceChildren();
   stage.classList.toggle('empty',!blocks.length);
   if(!blocks.length)stage.textContent=item.visual||item.demoId?'本页含原有图解或演示，请在试讲或完整放映中查看。':'选择下方模块，放到本页。';
   const defaults=autoFrames(blocks),frames=blocks.map((b,i)=>b.frame||defaults[i]);
   $('auto-layout').disabled=!blocks.some(b=>b.frame);
   $('auto-layout').onclick=()=>{remember();blocks.forEach(b=>delete b.frame);render();};
   const select=id=>{
     chosen=id;
     [...stage.children].forEach((n,i)=>n.classList.toggle('selected',blocks[i].id===id));
     [...$('blocks').querySelectorAll('article')].forEach((n,i)=>n.classList.toggle('picked',blocks[i].id===id));
   };
   function position(node,f){
     node.style.gridArea=(f.y+1)+' / '+(f.x+1)+' / span '+f.h+' / span '+f.w;
   }
   blocks.forEach((b,i)=>{
     const m=course.modules.find(m=>m.id===b.moduleId),card=document.createElement('div');
     card.className='tile';stage.append(card);position(card,frames[i]);
     const bar=document.createElement('button');bar.className='move';bar.textContent='⠿  '+m.title;
     bar.title='方向键移动，Shift 加方向键缩放，Alt 加方向键交换位置';card.append(bar);
     const step=m.steps.find(s=>s.id===b.stepRange?.[0])||m.steps[0];
     const image=m.snapshot?.states?.[step.id]||m.snapshot?.base64;
     if(image){
       const img=document.createElement('img');img.src='data:image/png;base64,'+image;img.alt=step.instruction;img.draggable=false;card.append(img);
     }else{
       const body=document.createElement('p');body.textContent=m.kind==='quiz'?[step.instruction,...(m.props?.choices||[])].join('　'):step.instruction;card.append(body);
     }
     const grip=document.createElement('button');grip.className='resize';grip.setAttribute('aria-label','调整大小 '+m.title);grip.textContent='◢';card.append(grip);
     card.onclick=()=>select(b.id);
     const adjust=(f,x,y,size)=>size?{...f,w:clamp(f.w+x,3,12-f.x),h:clamp(f.h+y,3,12-f.y)}:
       {...f,x:clamp(f.x+x,0,12-f.w),y:clamp(f.y+y,0,12-f.h)};
     const blocked=f=>frames.some((other,j)=>i!==j&&overlap(f,other));
     function commit(f,swap=-1){
       if(swap<0&&blocked(f)){
         position(card,frames[i]);notice('模块不能重叠。可拖到另一块中央交换位置。');return;
       }
       if(swap<0&&Object.keys(f).every(k=>f[k]===frames[i][k]))return;
       const layout=frames.slice();
       if(swap>=0)[layout[i],layout[swap]]=[frames[swap],frames[i]];
       else layout[i]=f;
       remember();blocks.forEach((block,j)=>block.frame={...layout[j]});render();
       stage.children[i]?.querySelector('.move').focus({preventScroll:true});
     }
     for(const handle of [bar,grip]){
       handle.onpointerdown=event=>{
         if(event.button!==0||!event.isPrimary||cancelDrag)return;
         select(b.id);handle.setPointerCapture(event.pointerId);
         const box=stage.getBoundingClientRect();let next=frames[i],swap=-1;
         handle.onpointermove=e=>{
           if(e.pointerId!==event.pointerId)return;
           const x=(e.clientX-box.left)*12/box.width,y=(e.clientY-box.top)*12/box.height;
           swap=handle===grip?-1:frames.findIndex((f,j)=>j!==i&&Math.abs(x-f.x-f.w/2)<f.w*.36&&Math.abs(y-f.y-f.h/2)<f.h*.36);
           next=adjust(frames[i],Math.round((e.clientX-event.clientX)*12/box.width),Math.round((e.clientY-event.clientY)*12/box.height),handle===grip);
           const conflict=swap<0&&blocked(next);
           stage.classList.add('aligning');card.classList.add('dragging');
           card.classList.toggle('conflict',conflict);
           [...stage.children].forEach((tile,j)=>tile.classList.toggle('swap',j===swap));
           position(card,swap<0?next:frames[i]);
           help.textContent=swap>=0?'松开即可和高亮模块交换位置。':conflict?'当前位置重叠，松开将恢复原位。':
             '第 '+(next.x+1)+' 列，第 '+(next.y+1)+' 行　·　宽 '+next.w+' 格，高 '+next.h+' 格　·　Esc 取消';
         };
         const escape=e=>{if(e.key==='Escape')cancelDrag?.();};
         const stop=()=>{
           handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null;
           if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);
           document.removeEventListener('keydown',escape);cancelDrag=null;
           stage.classList.remove('aligning');card.classList.remove('dragging','conflict');
           stage.querySelector('.swap')?.classList.remove('swap');help.textContent=hint;
         };
         document.addEventListener('keydown',escape);
         handle.onpointerup=e=>{if(e.pointerId===event.pointerId){stop();commit(next,swap);}};
         cancelDrag=handle.onpointercancel=handle.onlostpointercapture=()=>{stop();position(card,frames[i]);};
       };
       handle.onkeydown=e=>{
         const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
         if(!d)return;e.preventDefault();select(b.id);
         if(e.altKey){
           const a=frames[i];
           const candidates=frames.map((f,j)=>{
             const x=f.x+f.w/2-a.x-a.w/2,y=f.y+f.h/2-a.y-a.h/2;
             return {j,forward:x*d[0]+y*d[1],distance:Math.hypot(x,y)};
           }).filter(c=>c.forward>0).sort((a,b)=>a.distance-b.distance);
           if(candidates.length)commit(a,candidates[0].j);
           else notice('这个方向没有可交换的模块。');
           return;
         }
         commit(adjust(frames[i],...d,e.shiftKey||handle===grip));
       };
     }
   });
   select(blocks.find(b=>b.id===chosen)?.id||blocks[0]?.id);
 }
 return {draw,selected:()=>chosen};
}
