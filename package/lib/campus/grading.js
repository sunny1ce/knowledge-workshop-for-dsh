import {cleanText,problem} from './database.js';
const units=new Map(Object.entries({
 ms:['time',1],s:['time',1000],'μs':['time',0.001],
 mW:['power',1],W:['power',1000],MW:['power',1e9],
 'Mb/s':['rate',1],'MB/s':['rate',8],'Gb/s':['rate',1000],'kb/s':['rate',0.001]
}));
const normalize=s=>s.normalize('NFC').trim().replace(/毫秒$/,'ms').replace(/(\d)\s+(?=[a-zA-Zμ])/g,'$1');
const parse=s=>normalize(s).match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))([^\d\s.]+(?:\/[^\d\s.]+)?)?$/);
function decimal(s){
 const [whole,fraction='']=s.replace(/^[+-]/,'').split('.');
 return BigInt(whole+fraction)*(s.startsWith('-')?-1n:1n)*10n**BigInt(110-fraction.length);
}
export function practiceRule(input){
 const answer=cleanText(input.answer,'参考答案',100);
 const numeric=input.mode==='numeric',unit=numeric?normalize(cleanText(input.unit,'目标单位',24)):'';
 const aliases=String(input.aliases||'').split(/[,，、]/).map(s=>s.trim()).filter(Boolean);
 const tolerance=String(input.tolerance||'0');
 if(numeric&&(!parse(answer)||parse(answer)[2]||parse('1'+unit)?.[2]!==unit||!/^\d{1,50}(?:\.\d{1,50})?$/.test(tolerance)||
   aliases.some(a=>units.has(a)&&a!==unit||parse('1'+a)?.[2]!==a&&a!=='毫秒')))throw problem(400,'请分别填写数值、单位和非负容差。别名不能覆盖其他计量单位。');
 return {answer,unit,aliases,numeric,tolerance,convert:!!input.convert&&!input.requireUnit,
   ignoreCase:!!input.ignoreCase&&!numeric&&!/\d/.test(answer),
   hint:input.hint?.trim()?cleanText(input.hint,'错答提示',200):''};
}
export function grade(rule,value){
 const given=normalize(cleanText(value,'答案',100)),expected=normalize(rule.answer);
 const a=parse(given),b=parse(expected),target=rule.unit||b?.[2],actual=a?.[2];
 let correct=rule.ignoreCase?given.toLowerCase()===expected.toLowerCase():given===expected;
 let message=rule.hint||'请核对答案及单位。';
 if(rule.numeric){
   if(!a)return {correct:null,message:'暂时无法识别，请交教师复核。'};
   const same=actual===target||rule.aliases.includes(actual);
   const from=units.get(actual),to=units.get(target);
   const convert=rule.convert&&from&&to&&from[0]===to[0];
   correct=!!(same||convert);
   if(correct){
     const factor=x=>BigInt(Math.round(x*1000));
     const base=same?1n:factor(to[1]);
     const diff=decimal(a[1])*(same?1n:factor(from[1]))-decimal(b[1])*base;
     correct=(diff<0n?-diff:diff)<=decimal(rule.tolerance)*base;
     if(!correct)message=rule.hint||'请检查数值和换算倍数。';
   }else message='请按题目要求换成 '+target+'。';
 }
 if(!correct&&target===actual&&units.get(target)?.[0]==='rate'&&/比特|字节/.test(message))message='请检查数值和换算倍数。';
 if(!correct&&target&&target!==actual){
   if(/^(?:M|G|k)?[bB]\/s$/.test(target)&&actual?.toLowerCase()===target.toLowerCase())message='请检查比特与字节的区别，并换成 '+target+'。';
   else if(/比特|字节/.test(message)&&units.get(target)?.[0]!=='rate')message='请检查单位，应使用 '+target+'。';
   else if(!rule.hint)message='请检查单位，应使用 '+target+'。';
 }
 return {correct,message:correct?'回答正确':message+' 请再试一次。'};
}
