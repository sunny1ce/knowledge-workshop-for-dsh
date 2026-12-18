import {readFile,realpath} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute,sep} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {parse} from 'parse5';
import {loadCourse,validateCourse} from '../course.js';
import {checkCourse} from '../demo-check.js';
import {demoHref} from '../demo-path.js';

const problem=(status,message)=>Object.assign(new Error(message),{status});
const attr=(node,name)=>node.attrs?.find(item=>item.name===name)?.value||'';
const children=node=>(node.childNodes||[]).filter(child=>child.tagName);
const text=node=>node.nodeName==='#text'?node.value:(node.childNodes||[]).map(text).join('');
function all(node){return [node,...(node.childNodes||[]).flatMap(all)];}
function normalize(value){return value.replace(/\s+/g,' ').trim();}
function validateSelection(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||JSON.stringify(value).length>20000)throw problem(400,'所选区域信息无效或过长。');
  for(const [key,max] of [['selector',2000],['text',2000],['tag',30],['id',500]])if(value[key]!==undefined&&(typeof value[key]!=='string'||value[key].length>max||value[key].includes('\0')))throw problem(400,'所选区域信息无效。');
  if(!/^[a-z][a-z0-9-]*$/.test(value.tag||''))throw problem(400,'请选择页面中的一个元素。');
  if(value.path!==undefined&&(!Array.isArray(value.path)||value.path.length>64||value.path.some(i=>!Number.isInteger(i)||i<0||i>50000)))throw problem(400,'元素路径无效。');
  if(value.ancestors!==undefined&&(!Array.isArray(value.ancestors)||value.ancestors.length>16||value.ancestors.some(n=>!n||typeof n.tag!=='string'||n.tag.length>30||typeof n.id!=='string'||n.id.length>500)))throw problem(400,'元素层级无效。');
  return {tag:value.tag,id:value.id||'',text:value.text||'',selector:value.selector||value.tag,path:value.path,ancestors:value.ancestors||[]};
}
function findNode(document,selection){
  const nodes=all(document).filter(n=>n.tagName&&!['script','style','link','meta'].includes(n.tagName));
  if(selection.path){let node=document;for(const index of selection.path){node=children(node)[index];if(!node)break;}if(node?.tagName===selection.tag&&!['script','style','link','meta'].includes(node.tagName)&&(!selection.id||attr(node,'id')===selection.id))return node;}
  let candidates=nodes.filter(n=>n.tagName===selection.tag);
  if(selection.id){const exact=candidates.filter(n=>attr(n,'id')===selection.id);if(exact.length===1)return exact[0];}
  const anchor=selection.ancestors.find(n=>n.id);
  if(anchor)candidates=candidates.filter(n=>{for(let p=n;p;p=p.parentNode)if(attr(p,'id')===anchor.id)return true;return false;});
  if(candidates.length===1)return candidates[0];
  const same=candidates.filter(n=>normalize(text(n))===normalize(selection.text));
  return same.length===1?same[0]:null;
}
async function safeSource(root,file){
  if(typeof file!=='string'||file.includes('\0'))throw problem(400,'源文件路径无效。');
  const base=await realpath(root),target=await realpath(resolve(base,file));const part=relative(base,target);
  if(part==='..'||part.startsWith('..'+sep)||isAbsolute(part))throw problem(400,'源文件不在当前课程目录中。');
  const data=await readFile(target,'utf8');if(data.length>4*1024*1024)throw problem(400,'源文件过大，无法提供区域定位。');
  return data;
}
function excerpt(source,start=0,end=start+2000){
  start=Math.max(0,start);end=Math.min(source.length,end,start+6000);
  const startLine=source.slice(0,start).split('\n').length;
  return {startLine,endLine:startLine+source.slice(start,end).split('\n').length-1,startOffset:start,endOffset:end,snippet:source.slice(start,end)};
}
function jsonFieldLocation(raw,field){
  const wanted=field.replace(/\[(\d+)\]/g,'.$1').split('.');let cursor=0,found=null;
  const space=()=>{while(/\s/.test(raw[cursor]||'')&&cursor<raw.length)cursor++;};
  function string(){const start=cursor++;while(cursor<raw.length){if(raw[cursor++]==='"')break;if(raw[cursor-1]==='\\')cursor++;}return JSON.parse(raw.slice(start,cursor));}
  function value(path=[]){
    space();const start=cursor;
    if(raw[cursor]==='{'){
      cursor++;space();while(raw[cursor]!=='}'){const keyStart=cursor,key=string();space();cursor++;value([...path,key]);if(wanted.length===path.length+1&&path.every((p,i)=>p===wanted[i])&&key===wanted.at(-1))found={start:keyStart,end:cursor};space();if(raw[cursor]===','){cursor++;space();}else break;}cursor++;
    }else if(raw[cursor]==='['){cursor++;space();let index=0;while(raw[cursor]!==']'){value([...path,String(index++)]);space();if(raw[cursor]===','){cursor++;space();}else break;}cursor++;}
    else if(raw[cursor]==='"')string();
    else {while(cursor<raw.length&&!/[,}\]\s]/.test(raw[cursor]))cursor++;}
    if(path.length===wanted.length&&path.every((p,i)=>p===wanted[i])&&!found)found={start,end:cursor};
  }
  value();return found;
}
function setField(target,field,value){
  const parts=field.replace(/\[(\d+)\]/g,'.$1').split('.');let cursor=target;
  for(let i=0;i<parts.length-1;i++){if(cursor===null||typeof cursor!=='object'||!(parts[i] in cursor))throw problem(400,'所选文字字段不存在。');cursor=cursor[parts[i]];}
  const key=parts.at(-1);if(cursor===null||typeof cursor!=='object'||!(key in cursor)||typeof cursor[key]!=='string')throw problem(400,'当前区域不是可直接编辑的文字。');cursor[key]=value;
}
const htmlEscape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const editableField=field=>/^(?:title|objectives\[\d+\]|slides\[\d+\]\.(?:title|notes|bullets\[\d+\]|teaching\.(?:script|transition|checks\[\d+\]\.(?:question|answer)|misconceptions\[\d+\]\.(?:mistake|correction))|visual\.(?:items\[\d+\]\.(?:label|detail)|(?:nodes|edges)\[\d+\]\.label|(?:rows|columns)\[\d+\]|cells\[\d+\]\[\d+\]))|demos\[\d+\]\.(?:title|expectedResult|explanation|steps\[\d+\]))$/.test(field||'');
function fieldValue(data,field){return field.replace(/\[(\d+)\]/g,'.$1').split('.').reduce((value,key)=>value?.[key],data);}
function visibleTextNode(node,{presentation=false}={}){
  if(!node||node.namespaceURI!=='http://www.w3.org/1999/xhtml'||!['h1','h2','h3','h4','h5','h6','p','li','span','strong','em','button','label','td','th','dt','dd','a'].includes(node.tagName))return null;
  for(let parent=node;parent;parent=parent.parentNode){
    const controlledSlide=presentation&&parent.tagName==='section'&&attr(parent,'class').split(' ').includes('course-slide')&&/^slide-\d+$/.test(attr(parent,'id'));
    if(['script','style','template','noscript','svg','math','canvas','pre','code','output','textarea','select'].includes(parent.tagName)||parent.attrs?.some(a=>a.name==='hidden'&&!controlledSlide||a.name==='aria-hidden'&&a.value==='true'||a.name==='contenteditable'))return null;
  }
  return node.childNodes?.length===1&&node.childNodes[0].nodeName==='#text'&&node.childNodes[0].sourceCodeLocation?node.childNodes[0]:null;
}
function fieldFor(entry,node,course){
  if(node.tagName==='h1'&&['index.html','teaching-notes.html'].includes(entry))return 'title';
  let anchor=node;while(anchor&&!/^(slide|page)-\d+$/.test(attr(anchor,'id')))anchor=anchor.parentNode;
  if(!anchor)return null;
  const page=Number(attr(anchor,'id').split('-')[1]),index=page-2;
  const bound=attr(node,'data-course-field');
  if(bound&&editableField(bound)&&(bound.startsWith(`slides[${index}].visual.`)||entry==='teaching-notes.html'&&(bound.startsWith(`slides[${index}].teaching.`)||bound===`slides[${index}].notes`))&&typeof fieldValue(course,bound)==='string')return bound;
  // Diagram structure and repeated route names are not the slide's teaching bullets.
  for(let parent=node;parent&&parent!==anchor;parent=parent.parentNode){if(attr(parent,'class').split(' ').some(name=>['slide-visual','notes-visual','notes-graph','notes-teaching'].includes(name)))return null;}
  if(entry==='presentation.html'){
    if(node.tagName==='h1')return page===1?'title':index>=0?`slides[${index}].title`:null;
    let li=node;while(li&&li!==anchor&&li.tagName!=='li')li=li.parentNode;
    if(li?.tagName==='li'){
      const position=children(li.parentNode).indexOf(li);
      return page===1?`objectives[${position}]`:`slides[${index}].bullets[${position}]`;
    }
    if(node.tagName==='section'||node.tagName==='ul')return page===1?'objectives':`slides[${index}]`;
    return null;
  }
  if(entry==='teaching-notes.html'&&index>=0&&index<course.slides.length){
    let demoContainer=node;while(demoContainer&&demoContainer!==anchor&&!attr(demoContainer,'class').split(' ').includes('notes-demo'))demoContainer=demoContainer.parentNode;
    if(demoContainer&&demoContainer!==anchor){
      const demoIndex=course.demos.findIndex(d=>d.id===course.slides[index].demoId);
      if(demoIndex<0)return null;
      if(node.tagName==='h3')return `demos[${demoIndex}].title`;
      if(node.tagName==='li')return `demos[${demoIndex}].steps[${children(node.parentNode).indexOf(node)}]`;
      if(node.tagName==='p'){
        const paragraphs=children(demoContainer).filter(n=>n.tagName==='p'),position=paragraphs.indexOf(node);
        return position===0?`demos[${demoIndex}].expectedResult`:position===1?`demos[${demoIndex}].explanation`:null;
      }
      return `demos[${demoIndex}]`;
    }
    if(node.tagName==='h2')return `slides[${index}].title`;
    if(node.tagName==='li')return `slides[${index}].bullets[${children(node.parentNode).indexOf(node)}]`;
    return node.tagName==='p'?`slides[${index}].notes`:null;
  }
  return null;
}

export function createSelectionService(store){
  const selections=new Map();
  async function digest(course){return createHash('sha256').update(JSON.stringify(await loadCourse(join(store.source(course.id),'course.json')))).digest('hex');}
  return {
    async create(course,data){
      if(course.archived||course.run?.status==='running')throw problem(409,'当前课程不可修改，请先结束任务或恢复课程。');
      const version=course.versions.at(-1);
      if(!version||data.versionId!==version.id)throw problem(409,'请切换到最新版本后选择区域；历史版本可先另建课程。');
      const entry=data.entry;
      if(typeof entry!=='string'||!['presentation.html','teaching-notes.html','index.html','demo.html',...version.demos.map(d=>d.entry)].includes(entry))throw problem(400,'请选择本版课程内的教学页面。');
      const selection=validateSelection(data.selection);
      const sourceRoot=store.source(course.id),raw=await safeSource(sourceRoot,'course.json'),courseData=JSON.parse(raw);
      const fingerprint=await digest(course);
      if(fingerprint!==course.sourceDigest)throw problem(409,'源文件已有未发布修改，请先恢复本地成果或完成当前修改。');
      const exported=await safeSource(version.directory,entry);
      const node=findNode(parse(exported,{sourceCodeLocationInfo:true}),selection);
      const demo=courseData.demos.find(d=>demoHref(d)===entry||d.type!=='html'&&entry==='demo.html');
      let source,resources=[],textEdit={supported:false};
      if(demo?.type==='html'){
        const html=demo.htmlFile?await safeSource(sourceRoot,demo.htmlFile):demo.html;
        const original=node?findNode(parse(html,{sourceCodeLocationInfo:true}),{...selection,text:normalize(text(node)).slice(0,2000)}):null;
        const location=original?.sourceCodeLocation,textNode=visibleTextNode(original);
        const start=location?.startOffset??Math.max(0,html.indexOf('<body'));
        source={kind:'html',file:demo.htmlFile||'course.json',field:demo.htmlFile?null:`demos[${courseData.demos.indexOf(demo)}].html`,...excerpt(html,start,location?.endOffset??start+3000),exact:Boolean(original)};
        if(textNode&&node&&normalize(text(original))===normalize(text(node)))textEdit={supported:true,text:textNode.value,start:textNode.sourceCodeLocation.startOffset,end:textNode.sourceCodeLocation.endOffset,demoIndex:courseData.demos.indexOf(demo)};
        resources=(demo.resources||[]).filter(r=>/\.(css|js|mjs)$/i.test(r.path)).slice(0,16).map(r=>({file:r.file||'course.json',path:r.path}));
      }else{
        const field=node?fieldFor(entry,node,courseData):null;
        const location=field?jsonFieldLocation(raw,field):null;
        source={kind:'course-json',file:'course.json',field:field||'course',styleField:'browserCss',currentStyle:(courseData.browserCss||'').slice(0,4000),...excerpt(raw,location?.start||0,location?.end||2200),exact:Boolean(field)};
        if(editableField(field)&&typeof fieldValue(courseData,field)==='string'&&visibleTextNode(node,{presentation:entry==='presentation.html'}))textEdit={supported:true,text:fieldValue(courseData,field)};
      }
      const result={id:randomUUID(),courseId:course.id,versionId:version.id,entry,selector:selection.selector,
        tag:selection.tag,label:(node?normalize(text(node)):selection.text||selection.tag).slice(0,240),textEdit,
        ancestors:selection.ancestors,source,resources,demoId:demo?.id||null,
        renderedSnippet:node?.sourceCodeLocation?exported.slice(node.sourceCodeLocation.startOffset,Math.min(node.sourceCodeLocation.endOffset,node.sourceCodeLocation.startOffset+5000)):''};
      selections.set(result.id,{context:result,fingerprint,created:Date.now()});
      while(selections.size>200)selections.delete(selections.keys().next().value);
      return result;
    },
    async prepareTextEdit(course,id,value){
      if(typeof value!=='string'||!value.trim()||value.length>12000||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value)||/<\/?(?:script|style|iframe|object|svg)\b/i.test(value))throw problem(400,'文字内容无效；这里只能直接编辑可见文字。');
      const context=await this.resolve(course,id),sourceRoot=store.source(course.id),coursePath=join(sourceRoot,'course.json');
      if(!context.textEdit?.supported)throw problem(400,'当前区域不是可直接编辑的静态文字，请使用 AI 修改。');
      const loaded=await loadCourse(coursePath),raw=await safeSource(sourceRoot,'course.json'),data=JSON.parse(raw);
      let file=coursePath,original=await readFile(file),updated;
      if(context.source.kind==='course-json'){
        if(!editableField(context.source.field))throw problem(400,'当前文字字段不可直接编辑。');
        setField(data,context.source.field,value);setField(loaded,context.source.field,value);updated=JSON.stringify(data,null,2)+'\n';
      }else if(context.source.kind==='html'){
        const index=context.textEdit.demoIndex,demo=data.demos[index],html=demo.htmlFile?await safeSource(sourceRoot,demo.htmlFile):demo.html;
        const {start,end}=context.textEdit;const next=html.slice(0,start)+htmlEscape(value)+html.slice(end);loaded.demos[index].html=next.replace(/^\uFEFF/,'');
        if(demo.htmlFile){await safeSource(sourceRoot,demo.htmlFile);file=resolve(sourceRoot,demo.htmlFile);original=await readFile(file);updated=next;}
        else{data.demos[index].html=next;updated=JSON.stringify(data,null,2)+'\n';}
      }else throw problem(400,'当前区域不支持直接文字编辑，请使用 AI 修改。');
      try{validateCourse(loaded);const checks=checkCourse(loaded);if(!checks.ok)throw Error(checks.errors.map(item=>item.message).join('\n'));}
      catch(error){throw problem(400,'文字未保存：'+error.message);}
      return{file,original,updated,data:loaded,context,changed:value!==context.textEdit.text};
    },
    async resolve(course,id){
      const saved=selections.get(id);
      if(!saved||saved.context.courseId!==course.id||saved.context.versionId!==course.versions.at(-1)?.id||Date.now()-saved.created>30*60*1000)throw problem(409,'所选区域已失效，请在当前版本中重新选择。');
      if(await digest(course)!==saved.fingerprint)throw problem(409,'源码已变化，请重新选择区域。');
      return structuredClone(saved.context);
    }
  };
}
