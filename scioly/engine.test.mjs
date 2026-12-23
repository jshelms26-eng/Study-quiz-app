import test from 'node:test';
import assert from 'node:assert/strict';
import {EVENTS,BY_EVENT} from './catalog.mjs';
import {BANK,BY_ID} from './bank.mjs';
import {available,buildQuiz,correct,grade,stats,weakest,practicePlan} from './engine.mjs';
test('2027 catalog covers both complete event slates',()=>{
 assert.equal(EVENTS.length,32);
 for(const d of ['B','C'])assert.equal(EVENTS.filter(e=>e.divisions.includes(d)).length,23);
 for(const e of EVENTS){assert.ok(available(e.id).length>=4);for(const t of e.topics)assert.ok(available(e.id,t).length>0,e.id+' '+t);}
});
test('bank questions are unique, complete and correctly grade their declared answer',()=>{
 assert.equal(BANK.length,555);assert.equal(new Set(BANK.map(q=>q.id)).size,BANK.length);assert.equal(new Set(BANK.map(q=>q.prompt)).size,BANK.length);
 for(const q of BANK){assert.ok(BY_EVENT[q.event].topics.includes(q.topic));assert.ok(q.explanation&&q.prompt&&q.answer);assert.ok(correct(q,q.answer),q.id);if(q.type==='choice'){assert.equal(new Set([q.answer,...q.distractors]).size,4,q.id);for(const d of q.distractors)assert.equal(correct(q,d),false);}}
});
test('all quiz combinations respect exact event, topic, difficulty and unique IDs',()=>{
 for(const e of EVENTS)for(const t of ['all',...e.topics])for(const l of ['mixed','easy','medium','hard']){
  const items=buildQuiz({event:e.id,topic:t,level:l,count:40});
  assert.equal(items.length,Math.min(40,available(e.id,t,l).length));
  assert.equal(new Set(items.map(x=>x.id)).size,items.length);
  for(const x of items){const q=BY_ID[x.id];assert.equal(q.event,e.id);assert.ok(t==='all'||q.topic===t);assert.ok(l==='mixed'||q.difficulty===l);}
 }
});
test('numeric and case-insensitive text grading reject invalid inputs',()=>{
 assert.equal(correct({type:'numeric',answer:'0.5'},'1/2'),true);
 assert.equal(correct({type:'numeric',answer:'2'},'2 A'),false);
 assert.equal(correct({type:'numeric',answer:'2'},'1/0'),false);
 assert.equal(correct({type:'numeric',answer:'2'},'2.01'),false);
 assert.equal(correct({type:'text',answer:'HELLO'},' hello '),true);
 const items=buildQuiz({event:'chem',count:25});
 assert.equal(grade(items,Object.fromEntries(items.map(x=>[x.id,BY_ID[x.id].answer]))).correct,25);
 assert.equal(grade(items,{}).correct,0);
});
test('quantitative variants verified independently for cohort, odds ratio, rate factors and Caesar',()=>{
 for(const q of BANK.filter(q=>q.family==='variant-1')){let [,a,b]=q.prompt.match(/(\d+) illnesses among 100 exposed people and (\d+) among 100/);assert.equal(+q.answer,a/b);}
 for(const q of BANK.filter(q=>q.family==='variant-2')){let [a,b,c,d]=[...q.prompt.matchAll(/(\d+) (?:exposed|unexposed)/g)].map(x=>+x[1]);assert.equal(+q.answer,a*d/(b*c));}
 for(const q of BANK.filter(q=>q.family==='variant-6')){let n=+q.prompt.match(/factor of (\d+)/)[1];assert.equal(+q.answer,n*n);}
 for(const q of BANK.filter(q=>q.family==='variant-19')){const [,s,w]=q.prompt.match(/forward (\d+) places. Decode ([A-Z]+)/);assert.equal([...w].map(c=>String.fromCharCode(65+(c.charCodeAt(0)-65-Number(s)+26)%26)).join(''),q.answer);}
});
test('event-specific progress and bounded plans',()=>{
 const q=available('protein')[0],r=available('disease')[0],attempts={[q.id]:{total:3,hits:2,lastCorrect:false},[r.id]:{total:1,hits:1,lastCorrect:true}};
 assert.equal(stats(attempts,'protein').accuracy,67);assert.equal(stats(attempts,'disease').accuracy,100);
 assert.equal(weakest('protein',attempts).length,BY_EVENT.protein.topics.length);
 assert.equal(practicePlan('protein',attempts,'2027-02-01',new Date('2026-12-20T12:00:00')).length,14);
});
