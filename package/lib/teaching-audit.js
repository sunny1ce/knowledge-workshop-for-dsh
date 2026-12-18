import {interactionSeconds,pageBudget} from '../web/focus/timing.js';
export {interactionSeconds};
const guidance = /^(?:请输入第一条教学要点|输入第一条教学要点|填写本页讲授提示|本节课的主题|输入标题|示例内容|新的教学要点|掌握本课知识点|未命名课件|输入教学要点|填写讲稿|请输入标题|点击输入标题)[。.!！…]*$/u;

function collectText(value, path, rows) {
  if (typeof value === 'string') rows.push({ path, text: value });
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (['id', 'source', 'html', 'snapshot', 'resources', 'base64', 'code', 'originalText', 'modifiedText'].includes(key)) continue;
      collectText(child, Array.isArray(value) ? path + '[' + key + ']' : path + '.' + key, rows);
    }
  }
  return rows;
}

function textOnPage(course, slide, index) {
  const rows = collectText(slide, 'slides[' + index + ']', []);
  const demo = course.demos.find(item => item.id === slide.demoId);
  if (demo) collectText(demo, 'demos[' + course.demos.indexOf(demo) + ']', rows);
  for (const block of slide.blocks || []) {
    const i = course.modules.findIndex(item => item.id === block.moduleId);
    collectText(course.modules[i], 'modules[' + i + ']', rows);
  }
  return rows;
}

export function placeholderIssues(course) {
  const found = [];
  function scan(rows, page) {
    for (const {path,text} of rows) {
      if (!text.split(/\r?\n/).some(line => guidance.test(line.trim()))) continue;
      found.push({page, path, code:'editor-guidance', severity:'error',
        message:'第 ' + page + ' 页（' + path + '）疑似含编辑提示。请核对原文，改为教学内容或清空可选字段后再导出。'});
    }
  }
  for (const key of ['title','audience','prerequisites','objectives']) scan(collectText(course[key], key, []), 1);
  course.slides.forEach((slide,index) => scan(textOnPage(course,slide,index),index+2));
  return found;
}

// Only recompute literal arithmetic. Never evaluate course code or symbolic expressions.
const expression = /(?<![\w.+\-*/×÷^%])(-?\d+(?:\.\d+)?)\s*([+\-*/×÷])\s*(-?\d+(?:\.\d+)?)\s*[=＝]\s*(-?\d+(?:\.\d+)?)(?![\w.]|\s*[+\-×÷*/^%])/gu;
function calculate(a, op, b) {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': case '×': return a * b;
    case '/': case '÷': return a / b;
  }
}

export function binaryTrace(values, target) {
  const rounds = [];
  let low = 0, high = values.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    rounds.push({low, high, mid, value:values[mid]});
    if (values[mid] === target) return {values, target, rounds, result:mid};
    if (values[mid] < target) low = mid + 1;
    else high = mid - 1;
  }
  return {values, target, rounds, result:-1};
}

function targetsIn(text) {
  const matches=text.matchAll(/(?:目标(?:值|元素)?|查找(?:值|元素)?|找|\btarget\b)\s*(?:为|是|[=:：＝])?\s*(-?\d+)(?:\s*(?:和|与|、)\s*(-?\d+))?/gi);
  return [...new Set([...matches].flatMap(m=>m.slice(1).filter(Boolean).map(Number)))];
}

function pageExamples(title,rows,page) {
  const text=[title,...rows.filter(r=>!/\.(mistake|transition)$/.test(r.path)).map(r=>r.text)].join('\n');
  if(!/二分查找|折半查找|binary search/i.test(text))return {};
  if(/左闭右开|向上取整|下标从\s*1|从\s*1\s*开始编号/.test(text))return {reason:'区间、编号或取中规则不支持自动复算'};
  const arrays=new Map(),names=new Set();
  for(const m of text.matchAll(/(?:\b([a-zA-Z]\w*)\s*[=＝]\s*)?[\[【]\s*(-?\d+(?:\s*[,，]\s*-?\d+){2,})\s*[\]】]/g)){
    const values=m[2].split(/[,，]/).map(Number);
    arrays.set(values.join(','),values);
    if(m[1])names.add(m[1]);
  }
  const targets=targetsIn(text);
  if(arrays.size!==1||names.size>1||!targets.length)return {reason:'无法唯一关联本页的数组、变量或查找目标'};
  const [values]=arrays.values();
  if(values.some((v,i)=>!Number.isSafeInteger(v)||i&&values[i-1]>=v)||!targets.every(Number.isSafeInteger))return {reason:'数组不是严格升序整数或目标超出安全范围'};
  return {name:[...names][0],traces:targets.map(target=>({page,...binaryTrace(values,target)}))};
}

export function auditTeaching(course) {
  const pages = course.slides.map((slide,i) => textOnPage(course,slide,i));
  const issues = [],examples=[],manual=[],checkedPages=[],timing=[];
  let checked = 0;
  for (const [index,rows] of pages.entries()) {
    const slide = course.slides[index], page = index+2;
    const before=checked;
    const {name,traces=[],reason}=pageExamples(course.title,rows,page);
    examples.push(...traces);
    const add = (path,code,message,severity='warning') => issues.push({page,path,code,message,severity});
    function compare(path, code, label, given, expected) {
      checked++;
      if (given !== expected) add(path, code, label + '写为 ' + given + '，本地复算为 ' + expected + '。请同步核对图解、讲稿与答案。','error');
    }
    for (const {text,path} of rows) {
      const next=course.slides[index+1];
      if(/答案见下一页|下一页(?:会|将)?(?:给出|揭晓)答案/.test(text)){
        const target=course.slides.findIndex((s,i)=>i>index&&s.kind==='quiz');
        if(!next||next.kind==='summary'||target>index+1)
          add(path,'stale-reference','讲稿指向下一页，但'+(next?'下一页是《'+next.title+'》':'本页已是末页')+(target>index+1?'，练习在第 '+(target+2)+' 页':'')+'。请核对答案位置。','error');
      }
      if(/马上(?:要)?做迁移题|下一页(?:是|做)迁移题/.test(text)&&next?.kind==='summary')
        add(path,'stale-transition','下一页是总结，请调整讲稿衔接，再引入迁移题。');
      if(!path.endsWith('.mistake'))for(const m of text.matchAll(/(?<![\d.+×*/÷-])(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?){2,})\s*[=＝]\s*(\d+(?:\.\d+)?)(?![\d.]|\s*[+×*/÷-])/g)){
        const sum=m[1].split('+').reduce((a,b)=>a+Number(b),0);
        if(!Number.isSafeInteger(Math.trunc(sum)))continue;
        const context=text.slice(Math.max(0,m.index-40),m.index+m[0].length+80);
        if(/错例|误算|误以为|错误思路/.test(context)&&/应为|纠正|正确(?:是|的结果)|原因是/.test(context))continue;
        checked++;
        if(Math.abs(sum-Number(m[2]))>1e-9)add(path,'arithmetic',m[0]+' 的复算结果为 '+Number(sum.toPrecision(12))+'。若为错例，请说明错误原因与纠正方法。','error');
      }
      if (/\.(mistake|transition)$/.test(path) || path.includes('.choices[') || /错误示例|反例|误以为|错误地认为/.test(text)&&!text.includes('\n')) continue;
      for (const match of text.matchAll(expression)) {
        const [whole,a,op,b,result]=match;
        if (/[+\-×÷*/^%]\s*$/.test(text.slice(0,match.index))) continue;
        const value = calculate(Number(a),op,Number(b));
        if (![Number(a),Number(b),Number(result)].every(n => Math.abs(n) <= Number.MAX_SAFE_INTEGER)) continue;
        checked++;
        if (!Number.isFinite(value) || Math.abs(value-Number(result)) > 1e-10*Math.max(1,Math.abs(value))) {
          add(path,'arithmetic',whole + ' 的复算结果为' + (Number.isFinite(value) ? Number(value.toPrecision(12)) : '未定义') + '。请核对算式与答案。','error');
        }
      }
      if(!traces.length)continue;
      if(name){
        const wrong=[...text.matchAll(/\b([a-zA-Z]\w*)\s*\[\s*(?:mid|\d+)\s*\]/g)].find(m=>m[1]!==name);
        if(wrong)compare(path,'binary-variable','数组变量',wrong[1],name);
      }
      const checkIndex=path.match(/\.checks\[(\d+)\]/)?.[1];
      const question=slide.teaching?.checks?.[checkIndex]?.question||'';
      for(const line of text.split(/\n/)){
        if(/错误示例|反例|误以为|错误地认为/.test(line))continue;
        const targets=targetsIn(question||line);
        const candidates=targets.length?traces.filter(t=>targets.includes(t.target)):traces;
        const possible=candidates.length>1&&/未命中|查找失败|没有找到/.test(line)?candidates.filter(t=>t.result===-1):candidates;
        if(possible.length!==1){
          if(/返回下标\s*\d|第[一二三四五六七八九\d]+轮.{0,10}mid/.test(line))manual.push({page,path,reason:'本段有多个查找目标，无法确定推演属于哪一题'});
          continue;
        }
        const [trace]=possible;
        const sentence=line.replaceAll('−','-').replace(/第([一二三四五六七八九十])轮/g,(_,n)=>'第'+('一二三四五六七八九十'.indexOf(n)+1)+'轮');
        for (const m of sentence.matchAll(/(?:比较(?:了)?\s*(\d+)\s*次|比较次数\s*(?:为|是|[:：=])?\s*(\d+)|共\s*(\d+)\s*(?:轮|次比较))/g))
          compare(path,'binary-rounds','二分查找比较次数',Number(m[1] || m[2] || m[3]),trace.rounds.length);
        for (const m of sentence.matchAll(/(?:最终返回(?:值|下标)?|目标下标|返回(?:下标|值)?)\s*(?:为|是|[=:：＝])?\s*(-?\d+)/g))
          compare(path,'binary-result','二分查找返回下标',Number(m[1]),trace.result);
        for(const m of sentence.matchAll(/\[\s*(\d+)\s*[,，]\s*(\d+)\s*\]\s*(?:取)?\s*mid\s*=\s*(\d+)/gi)){
          const round=trace.rounds.find(r=>r.low===+m[1]&&r.high===+m[2]);
          if(round)compare(path,'binary-mid','区间 ['+m[1]+','+m[2]+'] 中点下标',+m[3],round.mid);
          else add(path,'binary-range','查找 '+trace.target+' 的推演未经过区间 ['+m[1]+','+m[2]+']。','error');
        }
        for (const m of sentence.matchAll(/第\s*(\d+)\s*轮([^。；\n]{0,100})/g)) {
          const round = trace.rounds[Number(m[1])-1];
          if (!round) { compare(path,'binary-termination','查找 '+trace.target+' 的终止轮次',+m[1],trace.rounds.length); continue; }
          const mid = m[2].match(/(?:mid|中点(?:下标)?)\s*[=＝:：为是]\s*(\d+)/i);
          if (mid) compare(path,'binary-mid','第 ' + m[1] + ' 轮中点下标',Number(mid[1]),round.mid);
          const bounds = m[2].match(/^\s*[：:]?\s*区间\s*(?:为|是|[:：=])?\s*\[\s*(\d+)\s*[,，]\s*(\d+)\s*\]/);
          if (bounds) compare(path,'binary-range','第 ' + m[1] + ' 轮区间',[+bounds[1],+bounds[2]].join('–'),[round.low,round.high].join('–'));
        }
      }
    }
    for (const [i,item] of (slide.teaching?.checks || []).entries()) {
      const path = 'slides['+index+'].teaching.checks['+i+']';
      const q = item.question.match(/(?:求|计算|变量)\s*([a-zA-Z])\b/), a = item.answer.match(/^\s*([a-zA-Z])\s*[=＝]/);
      if (q && a && q[1] !== a[1]) add(path,'answer-variable','问题中的变量为 '+q[1]+'，参考答案使用 '+a[1]+'。请核对变量名称。');
      const numeric=item.question.match(/^(?:请)?(?:计算|求)?\s*(-?\d+)\s*([+\-*/×÷])\s*(-?\d+)\s*(?:等于多少|是多少|[=＝])?\s*[？?。]?$/);
      const answer=item.answer.match(/^\s*(?:答案(?:是|为|[:：])?)?\s*(-?\d+(?:\.\d+)?)\s*[。.]?\s*$/);
      if(numeric&&answer){
        const value=calculate(Number(numeric[1]),numeric[2],Number(numeric[3]));
        if(Number.isFinite(value))compare(path+'.answer','exercise-answer','练习答案',Number(answer[1]),Number(value.toPrecision(12)));
      }
      if (item.answer.length >= 4 && item.question.includes(item.answer)) add(path,'answer-exposed','问题包含完整参考答案。请将答案保留在讲稿中。');
    }
    const {reserved,buffer,available,speaking}=pageBudget(slide);
    timing.push({page,reserved,buffer,available,speaking});
    if (speaking>available||reserved+buffer>slide.minutes*60) add('slides['+index+'].teaching.script','script-duration','本页预留互动 '+reserved+' 秒，机动 '+buffer+' 秒，可讲 '+available+' 秒，正文预计 '+speaking+' 秒。建议精简至约 '+Math.floor(available*260/60)+' 字或调整时间。');
    if(checked>before)checkedPages.push(page);
    if(reason||checked===before)manual.push({page,reason:reason||'未识别可复算的算式或推演结论，请教师核对'});
  }
  const trace=examples[0];
  return {checked,checkedPages,manual,examples,issues,timing,...(trace ? {binarySearch:{...trace,assumptions:'升序、下标从 0 开始、闭区间、中点向下取整，未找到返回 -1'}} : {})};
}
