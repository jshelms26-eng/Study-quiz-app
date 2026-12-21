import {reading} from './reading.mjs';
import {math} from './math.mjs';
export const DOMAINS={reading:['Information and Ideas','Craft and Structure','Expression of Ideas','Standard English Conventions'],math:['Algebra','Advanced Math','Problem-Solving and Data Analysis','Geometry and Trigonometry']};
export const LABELS={reading:'Reading & Writing',math:'Math'};
export const FORMATS={reading:{count:27,minutes:32,quotas:[7,8,5,7]},math:{count:22,minutes:35,quotas:[8,8,3,3]}};
export const BANK=[...reading,...math], BY_ID=Object.fromEntries(BANK.map(q=>[q.id,q]));
export function shuffle(arr,rng=Math.random){const a=[...arr];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function numeric(s){const value=String(s??'').trim().replace(/−/g,'-').replace(/\s+/g,'');if(!value||value.length>40)return NaN;const pattern='[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)';if(!new RegExp('^'+pattern+'(?:/'+pattern+')?$').test(value))return NaN;const [a,b]=value.split('/').map(Number);return b===undefined?a:b===0?NaN:a/b;}
export function correct(q,answer){if(q.type==='numeric'){const a=numeric(answer),b=numeric(q.answer);return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=(Number.isInteger(b)?1e-8:0.00005+1e-9);}return typeof answer==='string'&&answer===q.answer;}
export function present(q,rng=Math.random){return {id:q.id,options:q.type==='choice'?shuffle([q.answer,...q.distractors],rng):[]};}
function choose(pool,count,seen=[],difficulty='mixed',rng=Math.random,practiceMode='SAT'){
 const excluded=new Set(seen), usedTemplates=new Set();
 const first=shuffle(pool.filter(q=>!excluded.has(q.id)),rng);
 const weight=(q)=>difficulty==='mixed'?(practiceMode==='PSAT'&&q.difficulty==='hard'?.7:1):q.difficulty===difficulty?4:q.difficulty==='medium'?2:.5;
 const ranked=first.map(q=>({q,v:rng()**(1/weight(q))})).sort((a,b)=>b.v-a.v).map(x=>x.q);
 const selected=[];
 const template=q=>q.section==='math'?q.id.split('-').slice(0,2).join('-'):q.id;
 for(const q of ranked){if(selected.length===count)break;const t=template(q);if(!usedTemplates.has(t)){usedTemplates.add(t);selected.push(q);}}
 for(const q of ranked){if(selected.length===count)break;if(!selected.includes(q))selected.push(q);}
 return selected;
}
export function buildModule(section,seen=[],target='mixed',exam='SAT',rng=Math.random){
 const picked=[];DOMAINS[section].forEach((d,i)=>{const pool=BANK.filter(q=>q.domain===d);picked.push(...choose(pool,FORMATS[section].quotas[i],seen,target,rng,exam));});
 if(picked.length<FORMATS[section].count) picked.push(...choose(BANK.filter(q=>q.section===section),FORMATS[section].count-picked.length,[...seen,...picked.map(q=>q.id)],target,rng,exam));
 return picked.map(q=>present(q,rng));
}
export function buildDrill({section='both',domain='all',difficulty='mixed',count=10,skip=[],exam='SAT',rng=Math.random}={}){
 const pool=BANK.filter(q=>(section==='both'||q.section===section)&&(domain==='all'||q.domain===domain)&&(difficulty==='mixed'||q.difficulty===difficulty));
 const selected=choose(pool,Math.min(count,pool.length),skip,'mixed',rng,exam);
 if(selected.length<count)selected.push(...choose(pool,count-selected.length,selected.map(q=>q.id),'mixed',rng,exam));
 return selected.map(q=>present(q,rng));
}
export function grade(items,answers){
 const rows=items.map(item=>{const q=BY_ID[item.id];const answer=answers[item.id]??'';return {id:item.id,domain:q.domain,skill:q.skill,section:q.section,difficulty:q.difficulty,answer,correct:correct(q,answer),answered:String(answer).trim()!==''};});
 return {total:rows.length,correct:rows.filter(q=>q.correct).length,answered:rows.filter(q=>q.answered).length,rows};
}
export const routeDifficulty=(score,exam)=>score.total&&score.correct/score.total>=(exam==='SAT'?.7:.75)?'hard':'easy';
export function nextModule(exam,previous,seen,rng=Math.random){
 const idx=previous.length;
 if(idx>=4)return null;
 const section=idx<2?'reading':'math', paired=idx%2===1;
 return {section,index:idx+1,target:paired?routeDifficulty(previous[idx-1],exam):'mixed',items:buildModule(section,seen,paired?routeDifficulty(previous[idx-1],exam):'mixed',exam,rng)};
}
export function metrics(attempts){
 const byDomain=Object.fromEntries(Object.values(DOMAINS).flat().map(d=>[d,{attempted:0,correct:0,accuracy:null}]));
 const skill={};let total=0,hits=0;
 for(const [id,a] of Object.entries(attempts||{})){const q=BY_ID[id];if(!q||!a||!Number.isInteger(a.attempts)||!Number.isInteger(a.correct)||a.attempts<1||a.correct<0||a.correct>a.attempts)continue;
 const b=byDomain[q.domain];b.attempted+=a.attempts;b.correct+=a.correct;total+=a.attempts;hits+=a.correct;
 const s=skill[q.domain+'|'+q.skill]??={domain:q.domain,skill:q.skill,attempted:0,correct:0};s.attempted+=a.attempts;s.correct+=a.correct;
 }
 for(const b of Object.values(byDomain)) b.accuracy=b.attempted?Math.round(100*b.correct/b.attempted):null;
 return {total,hits,accuracy:total?Math.round(100*hits/total):null,byDomain,skills:Object.values(skill).map(x=>({...x,accuracy:Math.round(100*x.correct/x.attempted)}))};
}
export function recommendedDomains(attempts){
 const m=metrics(attempts);
 return Object.entries(m.byDomain).sort((a,b)=>(a[1].attempted>=3?a[1].accuracy:42)-(b[1].attempted>=3?b[1].accuracy:42)).map(([domain])=>domain);
}
export function studyPlan(attempts,date,minutes=25,now=new Date()){
 const days=Math.max(1,Math.min(14,Math.ceil((Date.parse(date+'T23:59:59')-now.getTime())/86400000)||1));
 const order=recommendedDomains(attempts);
 return Array.from({length:days},(_,i)=>{
 const d=new Date(now);d.setDate(d.getDate()+i);
 let domain=order[i%order.length],full=i===days-1&&days>3;
 return {date:d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}),domain,title:full?'Mixed timed practice':domain,details:full?'Finish with timed mixed questions, then review the error log.':'Read the strategy notes, complete a targeted drill, and correct mistakes.',minutes};
 });
}
