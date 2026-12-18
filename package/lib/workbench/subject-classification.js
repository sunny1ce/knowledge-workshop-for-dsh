import {assessCyberRequest} from './scope.js';
import {subjectDirections} from './subjects.js';
import {matchCurriculum} from './curriculum.js';

const rules=[
 ['cryptography',/(?:\b(?:AES|RSA|MD5|SHA(?:-?\d+)?|HMAC|SM[2349]|Merkle|ChaCha20|ECC)\b|密码学|分组密码|流密码|国密|哈希|散列|同态|零知识|数字签名|密钥扩展|完整性校验)/ig,5],
 ['network',/(?:\b(?:TLS|SSL|VPN|WAF|IDS|IPS|DDoS|IPSec|WPA[23]?)\b|网络攻防|防火墙|无线安全|网络分区|网络边界|零信任|网络钓鱼|洪泛)/ig,7],
 ['system',/(?:系统安全|主机安全|内存隔离|进程隔离|缓冲区|内存安全|提权|文件权限|最小权限|访问控制|\b(?:Linux|RBAC|ABAC)\b)/ig,5],
 ['application',/(?:\b(?:XSS|CSRF|SQLi|OWASP)\b|SQL\s*注入|代码审计|安全编程|软件安全|Web\s*安全|网页安全|反序列化|软件供应链|模糊测试)/ig,6],
 ['data',/(?:数据安全|个人信息|脱敏|隐私保护|差分隐私|隐私计算|安全多方计算|数据库安全)/ig,6],
 ['operations',/(?:数字取证|取证|应急响应|应急处置|威胁检测|安全运营|威胁情报|告警|日志分析|\b(?:SIEM|SOC|EDR|ATT&CK)\b)/ig,6],
 ['governance',/(?:等级保护|等保|安全合规|合规|治理|风险评估|网络安全法|数据安全法|法律法规)/ig,6],
 ['foundations',/(?:二进制|模运算|异或)/ig,4]
];
const normalize=value=>String(value||'').normalize('NFKC').slice(0,16000);
export function inferSubject(course={},extra=''){
 const title=normalize(course.title),brief=course.brief||{};
 if(assessCyberRequest(title).decision==='decline')return{subjectId:null,tags:[],confidence:'uncertain',blocked:true,reason:'主题不属于学院课程教学，待教师确认。'};
 const recent=(course.messages||[]).filter(m=>m.role==='user'&&!m.scope&&assessCyberRequest(m.text,course).decision==='allow').slice(-4).map(m=>normalize(m.text));
 const context=normalize([brief.objectives,brief.prerequisites,brief.demoPreference,...recent,extra].filter(Boolean).join('\n'));
 if(context&&assessCyberRequest(context).decision==='decline')return{subjectId:null,tags:[],confidence:'uncertain',blocked:true,reason:'教学要求或材料摘要包含明确无关主题，保留待分类。'};
 const scored=rules.map(([id,pattern,weight])=>{
  const inTitle=[...title.matchAll(pattern)].map(m=>m[0]);const inContext=[...context.matchAll(pattern)].map(m=>m[0]);
  return{id,score:new Set(inTitle.map(s=>s.toLowerCase())).size*weight*3+new Set(inContext.map(s=>s.toLowerCase())).size*weight,hits:[...new Set([...inTitle,...inContext])].slice(0,5)};
 });
 const titleMatch=matchCurriculum(title),contextMatch=matchCurriculum(context);
 for(const direction of subjectDirections){
  const titleCourses=titleMatch.courses.filter(c=>c.direction===direction.id),contextCourses=contextMatch.courses.filter(c=>c.direction===direction.id);
  const titleConcept=titleMatch.directions.includes(direction.id),contextConcept=contextMatch.directions.includes(direction.id);
  const score=titleCourses.length*30+contextCourses.length*7+(titleConcept?14:0)+(contextConcept?3:0);
  if(!score)continue;
  let entry=scored.find(s=>s.id===direction.id);if(!entry){entry={id:direction.id,score:0,hits:[]};scored.push(entry);}
  entry.score+=score;entry.hits=[...new Set([...titleCourses.map(c=>c.name),...contextCourses.map(c=>c.name),...entry.hits,...(titleConcept||contextConcept?[direction.name]:[])])].slice(0,5);
 }
 scored.sort((a,b)=>b.score-a.score);
 const positive=scored.filter(s=>s.score>0);
 const first=positive[0],second=positive[1],certain=first&&(!second||first.score>=second.score+2);
 return{subjectId:certain?first.id:null,tags:positive.map(s=>s.id).slice(0,4),confidence:certain?'high':'uncertain',reason:certain?`根据 ${first.hits.join('、')} 识别为${subjectDirections.find(s=>s.id===first.id).name}。`:first?'涉及多个教学方向，暂留待分类，可指定主方向。':'尚无足够的课程主题信息，暂留待分类。'};
}

export function modelSubjectSuggestion(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||!subjectDirections.some(s=>s.id===input.subjectId)||typeof input.reason!=='string'||input.reason.length>400)return null;
 const tags=Array.isArray(input.tags)?input.tags.filter(id=>subjectDirections.some(s=>s.id===id)).slice(0,4):[];
 return{subjectId:input.subjectId,tags:[...new Set([input.subjectId,...tags])],confidence:'model',reason:input.reason};
}
