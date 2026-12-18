// All offsets refer to the unchanged source. Never search executable resources.
const ordinal=value=>/^\d+$/.test(value)?Number(value):value.includes('十')?
 (ordinal(value.split('十')[0]||'一')*10+ordinal(value.split('十')[1]||'零')):'零一二三四五六七八九'.indexOf(value);
const fields={'标题':'title','讲授正文':'teaching.script','正文':'teaching.script','讲稿':'teaching','备注':'notes','要点':'bullets'};
const forbidden=/不要|暂不|无需|禁止|勿|别|不需要|不想|不许|不用|不必|不得|不必|不能|不允许|不交换|不改/;
export function revisionPlan(source,text,selection=[]){
 const course=structuredClone(source),changes=[],affected=new Set(),unresolved=[],choices=[],edits=[],details=[];
 const masked=text.replace(/[“"][^”"\n]*[”"]/g,m=>' '.repeat(m.length));
 const scope=[...masked.matchAll(/第\s*(\d+)\s*页/g)].map(m=>Number(m[1]));
 const clauses=[...masked.matchAll(/[^，。；,;\n]+/g)].map(m=>({raw:text.slice(m.index,m.index+m[0].length).trim(),plain:m[0].trim()}));
 const swaps=clauses.filter(c=>/交换|互换|调换/.test(c.plain));
 const locked=swaps.some(c=>forbidden.test(c.plain))||/保持原顺序|顺序不变|不调序|(?:别|勿|不要|无需|禁止)动第?\s*\d+/.test(masked);
 const positive=swaps.filter(c=>!forbidden.test(c.plain)&&
   !/(?:如果|假如|假设|是否|能否|要不要|可否|问一下)[^。；\n]*(?:交换|互换|调换)/.test(masked)&&
   /^(?:请|然后|再|并|同时|接着|只|直接|帮我|\s)*(?:交换|互换|调换)/.test(c.plain)&&
   !/如果|假如|是否|能否|怎样|怎么|会不会|吗|呢|[?？]/.test(c.plain));
 const conflict=positive.length>1||positive.length&&locked;
 if(conflict)unresolved.push(...positive.map(c=>c.raw));
 const swap=!conflict&&positive[0]?.raw.match(/(?:交换|互换|调换)\s*[《“]?([^、“”《》]{1,32}?)[》”]?\s*(?:和|与|、)\s*[《“]?([^、“”《》]{1,32}?)[》”]?$/);
 if(!conflict&&positive.length&&!swap)unresolved.push(positive[0].raw);
 const transition=clauses.some(c=>!forbidden.test(c.plain)&&/衔接|过渡语|串联讲稿/.test(c.plain));
 let replacements=0,page=null,field,blocked=!!conflict;
 for(const [id,{raw,plain}] of clauses.entries()){
   const target=plain.match(/第\s*(\d+)\s*页/);
   if(swaps.some(c=>c.raw===raw)&&!/(?:改为|改成|替换为|换成)/.test(plain))continue;
   if(!forbidden.test(plain)){
     if(target){page=Number(target[1]);field=undefined;}
     const explicit=Object.keys(fields).find(k=>plain.includes(k));
     if(explicit)field=explicit;
   }
   const match=raw.match(/[“"]([^”"\n]+)[”"]\s*(?:替换为|改为|改成|换成)\s*[“"]([^”"\n]+)[”"]/);
   if(!match){
     if(/改为|替换为|改成|换成|删除|新增|扩写|缩写|重写|改写|润色/.test(plain)&&!forbidden.test(plain)&&!/衔接|过渡语/.test(plain))unresolved.push(raw);
     continue;
   }
   if((plain.match(/改为|替换为|改成|换成/g)||[]).length>1){unresolved.push(raw);continue;}
   if(forbidden.test(plain)){blocked=true;unresolved.push(raw);continue;}
   replacements++;
   const [,before,after]=match,hits=[];
   const root=fields[field];
   const nth=plain.match(/第\s*([\d一二三四五六七八九十]+)\s*[次处]|首次/);
   const n=nth?ordinal(nth[1]||'一'):null,all=/全部|所有|每一处|全都/.test(plain);
   if(!before.trim()||before===after||/交换|互换|调序|替换为|改为/.test(before+after)||n!==null&&all||
      clauses.some(c=>forbidden.test(c.plain)&&!swaps.includes(c)&&(c.raw.includes(before)||field&&c.plain.includes(field)))){
     blocked=true;unresolved.push(raw);continue;
   }
   const pattern=new RegExp(before.replace(/\s/g,'').split('').map(c=>c.replace(/[.*+?^$()|[\]\\]/g,'\\$&')).join('[ \\t]*'),'g');
   for(const [i,slide] of course.slides.entries()){
     if(page!==null&&i+2!==page)continue;
     function find(obj,k,path){
       const value=obj[k];
       if(typeof value==='string'){
         for(const m of value.matchAll(pattern)){
           const start=m.index,end=start+m[0].length;
           hits.push({obj,k,path,i,start,end,after,key:id+':'+hits.length,
             label:'第 '+(i+2)+' 页 · '+({'teaching.script':'讲授正文',title:'标题',notes:'备注'}[path]||path),
             left:value.slice(Math.max(0,start-32),start),right:value.slice(end,end+32),original:m[0]});
         }
       }else if(value&&typeof value==='object')for(const child of Object.keys(value))if(!['id','type','kind','demoId'].includes(child))find(value,child,path+'.'+child);
     }
     for(const k of ['title','bullets','notes','teaching','visual']){
       if(root==='teaching.script'){if(k==='teaching'&&slide.teaching)find(slide.teaching,'script',root);}
       else if(!root||root===k||field==='讲稿'&&k==='notes')find(slide,k,k);
     }
   }
   if(!hits.length||n!==null&&!hits[n-1]){unresolved.push(raw+'（'+(page?'第 '+page+' 页':'')+(field||'')+'找到 '+hits.length+' 处）');continue;}
   const manual=hits.length>1&&!all&&(n===null||new Set(hits.map(h=>h.i+h.path)).size>1);
   hits.forEach((h,index)=>{
     h.label+=' · 共 '+hits.length+' 处，第 '+(index+1)+' 处';
     if(manual)choices.push(h);
     if(manual?!selection.includes(h.key):n!==null&&index!==n-1)return;
     if(edits.some(e=>e.obj===h.obj&&e.k===h.k&&e.start<h.end&&h.start<e.end)){blocked=true;unresolved.push(raw);return;}
     edits.push(h);affected.add(h.i+2);
     changes.push(h.label+'　“'+h.original+'” → “'+after+'”');details.push(h);
   });
 }
 if(blocked)return {course,changes:[],choices:[],unresolved,blocked,transition:false,pages:[],contextPages:[],branch:'blocked'};
 for(const h of edits.sort((a,b)=>b.start-a.start)){
   const v=h.obj[h.k];h.obj[h.k]=v.slice(0,h.start)+h.after+v.slice(h.end);
 }
 if(swap){
   const positions=swap.slice(1).map(name=>{
     const number=name.trim().match(/^第?(\d+)页$/);
     if(number)return course.slides[Number(number[1])-2]?Number(number[1])-2:-1;
     const key=name.trim().replace(/页$/,'');
     const matches=source.slides.map((s,i)=>({s,i})).filter(({s})=>key&&(s.title.includes(key)||(key==='总结'&&s.kind==='summary')||(key==='迁移题'&&s.kind==='quiz')));
     return matches.length===1?matches[0].i:-1;
   });
   const [a,b]=positions;
   if(a>=0&&b>=0&&a!==b){
     changes.push('交换第 '+(a+2)+' 页《'+course.slides[a].title+'》与第 '+(b+2)+' 页《'+course.slides[b].title+'》');
     [course.slides[a],course.slides[b]]=[course.slides[b],course.slides[a]];
     affected.add(a+2);affected.add(b+2);
   }else unresolved.push(swap[0]);
 }
 if(transition){
   for(const n of scope)affected.add(n);
   if(!affected.size)course.slides.forEach((s,i)=>{if(s.teaching?.transition)affected.add(i+2);});
 }
 const pages=[...affected].sort((a,b)=>a-b);
 const contextPages=[...new Set(pages.flatMap(n=>[n-1,n,n+1]))].filter(n=>n>=2&&n<=course.slides.length+1).sort((a,b)=>a-b);
 const kinds=[replacements&&'replace',swap&&'swap',transition&&'transition'].filter(Boolean);
 return {course,changes,choices,details,locked,swapped:changes.length>edits.length,pages,contextPages,unresolved,transition,branch:kinds.join('+')||'revise'};
}
