import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {parse} from 'parse5';

export function blockSteps(m,block){
  if(!block.stepRange)return m.steps;
  const [a,b]=block.stepRange.map(id=>m.steps.findIndex(s=>s.id===id));
  return m.steps.slice(a,b+1);
}
export function moduleNotes(course,slide,page){
  return (slide.blocks||[]).map(b=>{
    const m=course.modules.find(x=>x.id===b.moduleId);
    return [m.title+' · presentation.html#slide-'+page,...blockSteps(m,b).map((s,i)=>(i+1)+'. '+s.instruction+'　预期 '+s.expectation+(s.hint?'　提示 '+s.hint:''))].join('\n');
  }).join('\n\n');
}
function assessment(m,block){
  const mode=block?.propsOverride?.mode??m.props?.mode;
  return m.kind==='quiz'||mode==='predict'||mode==='test';
}
export function snapshot(m,block){
  const hide=assessment(m,block);
  if(!hide&&m.snapshot?.base64)return Buffer.from(m.snapshot.base64,'base64');
  const step=m.steps.find(s=>s.id===m.snapshot?.stateId)||(block?blockSteps(m,block):m.steps)[0];
  if(!hide&&m.snapshot?.states?.[step.id])return Buffer.from(m.snapshot.states[step.id],'base64');
  const canvas=createCanvas(960,480),ctx=canvas.getContext('2d');
  ctx.fillStyle='#edf4ff';ctx.fillRect(0,0,960,480);
  function lines(text,size,y,count,color){
    ctx.fillStyle=color;ctx.font='bold '+size+'px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    let line='';
    for(const ch of text){
      if(ctx.measureText(line+ch).width>840){
        if(--count===0){ctx.fillText(line+'…',48,y);return;}
        ctx.fillText(line,48,y);line='';y+=size*1.35;
      }line+=ch;
    }
    ctx.fillText(line,48,y);
  }
  lines(m.title,44,73,1,'#16305a');
  lines(step.instruction,36,163,2,'#2358bb');
  ctx.fillStyle='#fff';ctx.fillRect(28,250,904,204);
  const choices=block?.propsOverride?.choices||m.props?.choices;
  if(hide){
    lines(Array.isArray(choices)?choices.map((choice,i)=>String.fromCharCode(65+i)+'. '+choice).join('　'):'先独立预测，再打开互动课件验证。',32,312,3,'#145b55');
  }else if(m.origin==='builtin'&&m.id==='binary'&&step.check?.key==='number'&&Number.isInteger(step.check.value)&&step.check.value>=0&&step.check.value<16){
    const n=step.check.value;
    for(const [i,weight] of [8,4,2,1].entries()){
      const x=65+i*215,on=!!(n&weight);
      ctx.fillStyle=on?'#96ddca':'#e3ecff';ctx.fillRect(x,270,185,96);
      ctx.fillStyle='#16305a';ctx.font='bold 42px sans-serif';ctx.fillText(on?'1':'0',x+80,334);
      ctx.font='32px sans-serif';ctx.fillText(String(weight),x+83,416);
    }
  }else lines(step.expectation,34,312,3,'#145b55');
  return canvas.toBuffer('image/png');
}
export async function writeModules(course,root,files){
  const map={};
  if(!course.modules?.length)return map;
  const bridge=await readFile(new URL('../assets/module-bridge.js',import.meta.url),'utf8');
  async function save(name,data){
    const path=join(root,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,data);files.push(name);
  }
  for(const m of course.modules){
    const image=snapshot(m);
    if(m.snapshot?.base64)await loadImage(image);
    await save('snapshots/'+m.id+'.png',image);
    const questions=course.slides.flatMap(s=>(s.blocks||[]).filter(b=>b.moduleId===m.id&&assessment(m,b)));
    const written=new Set();
    for(const block of questions){
      const path=snapshotPath(m,block);
      if(!written.has(path)){await save(path,snapshot(m,block));written.add(path);}
    }
    for(const [id,data] of Object.entries(m.snapshot?.states||{})){
      const png=Buffer.from(data,'base64');await loadImage(png);
      await save('snapshots/'+m.id+'/'+id+'.png',png);
    }
    if(!m.source)continue;
    const dir='modules/'+m.id+'/';
    const html=m.source.html;
    const doc=parse(html,{sourceCodeLocationInfo:true});
    const root=doc.childNodes.find(n=>n.tagName==='html');
    const pos=root.childNodes.find(n=>n.tagName==='head')?.sourceCodeLocation?.startTag?.endOffset||root.sourceCodeLocation?.startTag?.endOffset;
    if(!pos)throw Error('模块缺少 HTML 根节点。');
    const tag='<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\' \'unsafe-inline\' file:; style-src \'self\' \'unsafe-inline\' file:; img-src \'self\' file: data: blob:; font-src \'self\' file: data:; media-src \'self\' file: blob:; connect-src \'self\'; form-action \'none\'; base-uri \'none\'"><script data-module="'+m.id+'">'+bridge+'</script>';
    await save(dir+'index.html',html.slice(0,pos)+tag+html.slice(pos));
    for(const r of m.source.resources||[])await save(dir+r.path,Buffer.from(r.base64,'base64'));
  }
  for(const [i,s] of course.slides.entries())if(s.blocks)map[s.id]=s.blocks.map(b=>({
    blockId:b.id,moduleId:b.moduleId,entry:course.modules.find(m=>m.id===b.moduleId).source?'modules/'+b.moduleId+'/index.html':'presentation.html#slide-'+(i+2),
    snapshot:snapshotPath(course.modules.find(m=>m.id===b.moduleId),b)
  }));
  return map;
}
function snapshotPath(m,b){
  if(assessment(m,b))return 'snapshots/questions/'+m.id+'/'+blockSteps(m,b)[0].id+'-'+b.id+'.png';
  const id=m.snapshot?.stateId||blockSteps(m,b)[0].id;
  return 'snapshots/'+m.id+(m.snapshot?.states?.[id]?'/'+id:'')+'.png';
}
export async function moduleClient(course){
  if(!course.slides.some(s=>s.blocks))return '';
  const pages={},used=new Set();
  course.slides.forEach(({blocks,flow},i)=>{
    if(!blocks)return;
    pages['slide-'+(i+2)]={blocks:blocks.map(b=>({...b,snapshot:snapshotPath(course.modules.find(m=>m.id===b.moduleId),b)})),flow};
    for(const b of blocks)used.add(b.moduleId);
  });
  const modules=course.modules.filter(m=>used.has(m.id)).map(({source,snapshot,...m})=>({...m,source:!!source}));
  const data=JSON.stringify({pages,modules}).replaceAll('<','\\u003c');
  return '<script type="application/json" id="module-spec">'+data+'</script><script>'+await readFile(new URL('../assets/module-host.js',import.meta.url),'utf8')+'</script>';
}
