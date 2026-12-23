import test from 'node:test';
import assert from 'node:assert/strict';
import {BANK,BY_ID,DOMAINS,FORMATS,buildDrill,grade,nextModule,correct,numeric,metrics,studyPlan} from './engine.mjs';
import {calculate} from './calculator.mjs';
test('668 unique, complete, gradeable questions across all eight domains',()=>{
 assert.equal(BANK.length,668);
 assert.equal(new Set(BANK.map(q=>q.id)).size,668);
 for(const d of Object.values(DOMAINS).flat()) {
  const qs=BANK.filter(q=>q.domain===d);
  assert.ok(qs.length>=16);
  assert.equal(new Set(qs.map(q=>q.difficulty)).size,3);
 }
 for(const q of BANK){assert.ok(q.prompt&&q.explanation&&q.skill);assert.ok(correct(q,q.answer),q.id);if(q.type==='choice'){assert.equal(new Set([q.answer,...q.distractors]).size,4,q.id);for(const d of q.distractors)assert.equal(correct(q,d),false,q.id);}}
});
test('SAT and PSAT full practice lengths, section balance and adaptive routes',()=>{
 for(const exam of ['SAT','PSAT'])for(const perfect of [false,true])for(let j=0;j<20;j++){
  const previous=[],seen=[];
  for(let i=0;i<4;i++){const m=nextModule(exam,previous,seen);assert.equal(m.section,i<2?'reading':'math');assert.equal(m.items.length,FORMATS[m.section].count);
   if(i%2)assert.equal(m.target,perfect?'hard':'easy');
   DOMAINS[m.section].forEach((d,k)=>assert.equal(m.items.filter(q=>BY_ID[q.id].domain===d).length,FORMATS[m.section].quotas[k]));
   const answers=perfect?Object.fromEntries(m.items.map(q=>[q.id,BY_ID[q.id].answer])):{};
   const g=grade(m.items,answers);assert.equal(g.correct,perfect?m.items.length:0);previous.push(g);seen.push(...m.items.map(q=>q.id));
  }
  assert.equal(seen.length,98);assert.equal(new Set(seen).size,98);assert.equal(nextModule(exam,previous,seen),null);
 }
});
test('targeted drills respect domain and difficulty even when revisiting',()=>{
 const drill=buildDrill({section:'math',domain:'Algebra',difficulty:'hard',count:10,skip:BANK.map(q=>q.id)});
 assert.equal(drill.length,10);assert.equal(new Set(drill.map(x=>x.id)).size,10);
 for(const item of drill){assert.equal(BY_ID[item.id].domain,'Algebra');assert.equal(BY_ID[item.id].difficulty,'hard');}
});
test('numeric response parsing, fractional equivalence and rejection',()=>{
 assert.equal(numeric('-3/4'),-.75);assert.equal(numeric('0.75'),.75);assert.ok(Number.isNaN(numeric('1/0')));assert.ok(Number.isNaN(numeric('1+2')));
 assert.ok(correct({type:'numeric',answer:'0.75'},'3/4'));assert.ok(correct({type:'numeric',answer:'0.33333'},'1/3'));assert.equal(correct({type:'numeric',answer:'2'},'2.001'),false);
});
test('calculator supports operator precedence and safely rejects non-math',()=>{
 assert.equal(calculate('sqrt(25)+2^3'),'13');assert.equal(calculate('-2^2'),'-4');assert.equal(calculate('2^3^2'),'512');assert.equal(calculate('sin(30)'),'0.5');assert.throws(()=>calculate('1/0'));assert.throws(()=>calculate('alert(1)'));
});
test('progress and bounded study plan',()=>{
 const q=BANK[0],m=metrics({[q.id]:{attempts:3,correct:2}});assert.equal(m.accuracy,67);assert.equal(m.byDomain[q.domain].attempted,3);
 assert.equal(studyPlan({},'2027-02-01',25,new Date('2026-12-20T12:00:00')).length,14);
});
test('new math families independently checked for all 144 parameter sets',()=>{
 for(let n=1;n<=12;n++){
  const a=n+2,b=n+4;
  const expected=[n+4,2*a,a*(n+5),n+3,n+4,(n+3)*(n+5),13*(n+2),3*(n+1)**2,50,n+8,(a/(a+b))**2,60*(n+4)];
  for(let j=0;j<expected.length;j++){
   const item=BY_ID['math-'+(37+j)+'-'+n];assert.ok(item,item?.id);
   assert.ok(Math.abs(numeric(item.answer)-expected[j])<1e-8,item.id+' '+item.answer+' expected '+expected[j]);
  }
 }
});
