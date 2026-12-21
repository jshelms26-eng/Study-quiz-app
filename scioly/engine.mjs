import {EVENTS,BY_EVENT} from './catalog.mjs';
import {BANK,BY_ID} from './bank.mjs';
export const LEVELS=['easy','medium','hard'];
export const LEVEL_LABEL={easy:'Foundation',medium:'Invitational',hard:'Challenge'};
export function shuffle(a,rng=Math.random){const x=[...a];for(let i=x.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[x[i],x[j]]=[x[j],x[i]];}return x;}
export const available=(event,topic='all',level='mixed')=>BANK.filter(q=>q.event===event&&(topic==='all'||q.topic===topic)&&(level==='mixed'||q.difficulty===level));
export function present(q,rng=Math.random){return {id:q.id,options:q.type==='choice'?shuffle([q.answer,...q.distractors],rng):[]};}
export function buildQuiz({event,topic='all',level='mixed',count=15,attempts={},rng=Math.random}){
 const pool=available(event,topic,level);
 const unseen=shuffle(pool.filter(q=>!attempts[q.id]),rng),seen=shuffle(pool.filter(q=>attempts[q.id]),rng).sort((a,b)=>Number(attempts[a.id].lastCorrect)-Number(attempts[b.id].lastCorrect));
 const all=[...unseen,...seen],chosen=[],families=new Set();
 // Prefer a spread of independent problem formats before variants of one template.
 for(const q of all){if(chosen.length>=count)break;const family=q.family||q.id;if(!families.has(family)){families.add(family);chosen.push(q);}}
 for(const q of all){if(chosen.length>=count)break;if(!chosen.includes(q))chosen.push(q);}
 return shuffle(chosen,rng).map(q=>present(q,rng));
}
const num=v=>{const s=String(v??'').trim().replace(/−/g,'-');if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\/[+-]?(?:\d+(?:\.\d*)?|\.\d+))?$/.test(s))return NaN;const [a,b]=s.split('/').map(Number);return b===undefined?a:b===0?NaN:a/b;};
export function correct(q,v){
 if(q.type==='numeric'){const a=num(v),b=num(q.answer);return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=(Number.isInteger(b)?1e-8:.00005+1e-9);}
 if(q.type==='text')return String(v??'').trim().toUpperCase()===q.answer.toUpperCase();
 return q.answer===v;
}
export function grade(items,answers){const rows=items.map(({id})=>{const q=BY_ID[id],answer=answers[id]??'';return {id,answer,correct:correct(q,answer),answered:String(answer).trim()!==''};});return {rows,total:rows.length,correct:rows.filter(r=>r.correct).length};}
export function stats(attempts,event=null){
 const out={tried:0,hits:0,total:0,unique:0,accuracy:null,topics:{}};
 if(event)for(const t of BY_EVENT[event]?.topics||[])out.topics[t]={total:0,hits:0,unique:0,accuracy:null};
 for(const [id,a] of Object.entries(attempts||{})){let q=BY_ID[id];if(!q||(event&&q.event!==event)||!Number.isInteger(a?.total)||!Number.isInteger(a?.hits)||a.total<1||a.hits<0||a.hits>a.total)continue;out.unique++;out.total+=a.total;out.hits+=a.hits;const t=out.topics[q.topic]??={total:0,hits:0,unique:0,accuracy:null};t.total+=a.total;t.hits+=a.hits;t.unique++;}
 out.accuracy=out.total?Math.round(out.hits/out.total*100):null;
 for(const t of Object.values(out.topics))t.accuracy=t.total?Math.round(t.hits/t.total*100):null;
 return out;
}
export const weakest=(event,attempts)=>Object.entries(stats(attempts,event).topics).sort((a,b)=>(a[1].total?a[1].accuracy:35)-(b[1].total?b[1].accuracy:35)).map(([name])=>name);
export function practicePlan(event,attempts,date,now=new Date()){
 const days=Math.max(1,Math.min(14,Math.ceil((Date.parse(date+'T23:59:59')-now.getTime())/86400000)||1)),topics=weakest(event,attempts);
 return Array.from({length:days},(_,i)=>{const d=new Date(now);d.setDate(d.getDate()+i);return {date:d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}),topic:topics[i%topics.length],review:i===days-1&&days>2};});
}
