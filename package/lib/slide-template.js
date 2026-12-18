import JSZip from 'jszip';
import {DOMParser} from '@xmldom/xmldom';
import {posix} from 'node:path';
import {createHash} from 'node:crypto';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {coursePalette} from './course-themes.js';

const all=(node,tag)=>Array.from(node?.getElementsByTagNameNS('*',tag)||[]);
const one=(node,tag)=>all(node,tag)[0];
const attr=(node,key)=>node?.getAttribute(key)||'';
const inch=(node,key)=>Number(attr(node,key))/914400;
function boxOf(node){
  const xfrm=one(node,'xfrm'),o=one(xfrm,'off'),e=one(xfrm,'ext');
  const box={x:inch(o,'x'),y:inch(o,'y'),w:inch(e,'cx'),h:inch(e,'cy')};
  if(box.w>0&&box.h>0)return box;
}
function placeholders(doc){
  const result=[];
  for(const shape of all(doc,'sp')){
    const ph=one(shape,'ph');if(!ph)continue;
    const type=attr(ph,'type')||'obj',idx=attr(ph,'idx')||'0';
    result.push({type,idx,box:boxOf(shape),text:all(shape,'t').map(t=>t.textContent).join('').trim()});
  }
  return result;
}
const fail=msg=>{throw Error('模板无法应用。'+msg);};
export async function parseSlideTemplate(bytes,name='学校模板.pptx'){
  if(!/\.pptx$/i.test(name)||!bytes.length||bytes.length>9*1024*1024)fail('请选择 9 MB 以内的 PPTX。');
  const zip=await JSZip.loadAsync(bytes).catch(()=>fail('文件损坏或格式错误。'));
  const paths=Object.keys(zip.files);
  if(paths.length>4000||paths.some(p=>!zip.files[p].dir&&/vbaProject|activeX|embeddings/i.test(p)))fail('不支持宏或嵌入对象。');
  let total=0;
  const documents=new Map();
  async function part(path){
    const file=zip.file(path);
    if(!file||!path.startsWith('ppt/'))fail('缺少 '+path);
    const chunks=[];
    await new Promise((ok,bad)=>{
      const stream=file.internalStream('nodebuffer');
      stream.on('data',b=>{
        total+=b.length;
        if(total>32*1024*1024){stream.pause();bad(Error('模板资源过大。'));return;}
        chunks.push(b);
      }).on('end',ok).on('error',bad).resume();
    });
    return Buffer.concat(chunks);
  }
  async function xml(path){
    if(!documents.has(path)){
      const text=(await part(path)).toString('utf8');
      if(/<!DOCTYPE|<!ENTITY/i.test(text))fail('不支持自定义实体。');
      const reject=()=>fail('XML 结构损坏。');
      documents.set(path,new DOMParser({errorHandler:{warning:reject,error:reject,fatalError:reject}}).parseFromString(text,'application/xml'));
    }
    return documents.get(path);
  }
  async function relations(path){
    const file=posix.join(posix.dirname(path),'_rels',posix.basename(path)+'.rels');
    return zip.file(file)?all(await xml(file),'Relationship').filter(r=>attr(r,'TargetMode')!=='External').map(r=>{
      const ref=attr(r,'Target');
      return {id:attr(r,'Id'),kind:attr(r,'Type').split('/').pop(),path:posix.normalize(ref.startsWith('/')?ref.slice(1):posix.join(posix.dirname(path),ref))};
    }):[];
  }
  const first=folder=>paths.find(p=>p.startsWith('ppt/'+folder+'/')&&p.endsWith('.xml'));
  const doc=await xml('ppt/presentation.xml'),size=one(doc,'sldSz'),width=inch(size,'cx'),height=inch(size,'cy');
  if(!(width>=3&&height>=3&&width<=56&&height<=56))fail('缺少有效页面尺寸。');
  const masterPaths=paths.filter(p=>/^ppt\/slideMasters\/[^/]+\.xml$/.test(p));
  if(masterPaths.length!==1)fail('请选择只有一个母版的模板。');
  const masterPath=masterPaths[0],master=await xml(masterPath),rels=await relations(masterPath);
  const theme=await xml(rels.find(r=>r.kind==='theme')?.path||first('theme')||'');
  const scheme=one(theme,'clrScheme');
  function color(node){
    return (attr(one(node,'srgbClr'),'val')||attr(one(node,'sysClr'),'lastClr')).toUpperCase();
  }
  const ink=color(one(scheme,'dk1')),paper=color(one(scheme,'lt1')),accent=color(one(scheme,'accent1'));
  const face=type=>{const f=one(theme,type);return attr(all(f,'font').find(n=>attr(n,'script')==='Hans'),'typeface')||attr(one(f,'ea'),'typeface')||attr(one(f,'latin'),'typeface');};
  const headingFont=face('majorFont'),bodyFont=face('minorFont');
  if(!ink||!paper||!accent||!headingFont||!bodyFont)fail('主题缺少颜色或字体。');
  function background(root){
    const bg=one(root,'bg');
    if(!bg)return;
    if(one(bg,'gradFill')||one(bg,'blipFill')||one(bg,'pattFill'))fail('请改用纯色背景。');
    const key=attr(one(bg,'schemeClr'),'val');
    return color(bg)||color(one(scheme,({bg1:'lt1',bg2:'lt2',tx1:'dk1',tx2:'dk2'})[key]||key))||paper;
  }
  async function logo(root,rels){
    const pictures=all(root,'pic').filter(pic=>!one(pic,'ph'));
    if(!pictures.length)return;
    if(pictures.length>1)fail('当前支持每个版式一张徽标。');
    const pic=pictures[0],box=boxOf(pic),embed=attr(one(pic,'blip'),'r:embed');
    const path=rels.find(r=>r.kind==='image'&&r.id===embed)?.path;
    if(!box||!path||!/\.(png|jpe?g)$/i.test(path))fail('徽标需要内嵌 PNG 或 JPEG。');
    const image=await loadImage(await part(path)),scale=Math.min(1,900/Math.max(image.width,image.height));
    const c=createCanvas(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)));
    c.getContext('2d').drawImage(image,0,0,c.width,c.height);
    return {box,base64:c.toBuffer('image/png').toString('base64')};
  }
  const masterLogo=await logo(master,rels),base=placeholders(master),candidates=[];
  for(const path of paths.filter(p=>/^ppt\/slideLayouts\/[^/]+\.xml$/.test(p))){
    const layout=await xml(path),common=one(layout,'cSld');
    const slots=placeholders(layout).map(s=>{
      const parent=base.find(b=>b.idx===s.idx&&b.type===s.type)||base.find(b=>b.type===s.type)||base.find(b=>b.type===({ctrTitle:'title',subTitle:'body',obj:'body'})[s.type]);
      return {...s,box:s.box||parent?.box};
    });
    const title=slots.find(s=>/^(title|ctrTitle)$/.test(s.type))?.box;
    const body=slots.find(s=>/^(body|obj|subTitle)$/.test(s.type)&&s.box)?.box;
    if(!title||!body)continue;
    const obj=slots.find(s=>s.type==='obj')?.box,pic=slots.find(s=>s.type==='pic')?.box;
    const footer=[...slots,...base].find(s=>s.type==='ftr'&&s.box&&s.text&&!/footer|页脚/i.test(s.text));
    candidates.push({name:attr(common,'name')||attr(layout.documentElement,'type')||posix.basename(path),title,body,obj,pic,
      background:background(layout)||background(master)||paper,master:attr(one(master,'cSld'),'name')||posix.basename(masterPath),
      logo:await logo(layout,await relations(path))||masterLogo,footer:footer?{text:footer.text,box:footer.box}:undefined});
  }
  const content=candidates.find(c=>/内容|正文|content|^obj$/i.test(c.name))||candidates.find(c=>c.obj)||candidates.find(c=>!/封面|标题幻灯片|title slide|^title$/i.test(c.name));
  if(!content)fail('需要含标题和正文占位符的内容版式。');
  const pick=re=>candidates.find(c=>re.test(c.name))||content;
  const layoutMap={cover:pick(/封面|标题幻灯片|title slide|^title$/i),content,demo:pick(/演示|实验|demo|picture|图片/i),quiz:pick(/练习|测验|quiz/i),summary:pick(/小结|总结|summary/i)};
  const sourceHash=createHash('sha256').update(bytes).digest('hex');
  return JSON.parse(JSON.stringify({id:'template-'+sourceHash.slice(0,16),sourceHash,name,layoutMap,tokens:{width,height,ink,paper,accent,headingFont,bodyFont}}));
}
export const resolveSlideTokens=course=>({...coursePalette(course.appearance?.theme),...course.templateRef?.tokens});
export function pageLayout(course,item){
  const t=resolveSlideTokens(course),w=t.width||13.333333,h=t.height||7.5;
  const key=item.cover?'cover':item.kind==='quiz'?'quiz':item.blocks?'demo':['summary','demo'].includes(item.kind)?item.kind:'content';
  const layout=course.templateRef?.layoutMap[key]||{title:{x:.7,y:.42,w:w-1.4,h:.85},body:{x:.7,y:1.6,w:w-1.4,h:h-2.4}};
  const body={...layout.body},media=item.visual||item.blocks;
  let figure=layout.pic;
  if(item.blocks&&!item.bullets?.length&&!figure&&body.h>2){
    const header=item.demoId ? .95 : .58;
    figure={...body,y:body.y+header,h:body.h-header};
    body.h=header;
  }else if(media&&!figure){
    figure={...body,w:body.w*.55,x:body.x+body.w*.45};
    body.w*=.42;
  }
  return {...layout,body,figure,width:w,height:h};
}
