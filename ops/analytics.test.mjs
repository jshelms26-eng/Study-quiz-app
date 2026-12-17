import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../app.js",import.meta.url),"utf8");
const start=source.indexOf("  function cleanPerformance");
const end=source.indexOf("  function perfEl",start);
assert.ok(start>=0&&end>start,"Analytics pure-function section must exist");
const {cleanPerformance,summarizePerformance,performanceTopics,performanceKey}=new Function(source.slice(start,end)+"\nreturn {cleanPerformance,summarizePerformance,performanceTopics,performanceKey};")();
const make=(i,setId,correct,total,topic="Cells",kind="quiz")=>({id:"12345678-1234-4234-8234-"+String(i).padStart(12,"0"),setId,kind,title:"Synthetic set "+setId,difficulty:"Medium",completedAt:new Date(Date.UTC(2026,11,i)).toISOString(),correct,total,unanswered:0,topics:[{topic,correct,total}]});
const r1=make(1,"A",2,5),r2=make(2,"A",5,5),r3=make(3,"B",15,20,"CELLS","exam"),r4=make(4,"C",1,5,"Energy"),r5=make(5,"D",3,5,"Energy");
const rows=[r5,r3,r2,r1,r4],now=Date.UTC(2026,11,17);
test("analytics validates totals and saves only aggregate fields",()=>{
  assert.equal(cleanPerformance({...r1,correct:6}),null);
  assert.equal(cleanPerformance({...r1,topics:[{topic:"Cells",total:5,correct:3}]}),null);
  assert.ok(cleanPerformance({...r1,topics:[]}));
  assert.equal(Object.hasOwn(cleanPerformance({...r1,notes:"synthetic private text"}),"notes"),false);
  assert.equal(performanceKey(r1),"result#"+r1.completedAt+"#"+r1.id);
});
test("weighted scores exclude retakes by default and classify before date filtering",()=>{
  const first=summarizePerformance(rows,{now});
  assert.deepEqual([first.selected.length,first.total,first.correct,first.accuracy],[4,35,21,60]);
  assert.equal(summarizePerformance(rows,{now,repeat:"all"}).accuracy,65);
  assert.equal(summarizePerformance(rows,{now,repeat:"repeat"}).accuracy,100);
  assert.equal(summarizePerformance(rows,{now,kind:"exam"}).accuracy,75);
  assert.equal(summarizePerformance([r1,r2],{now:Date.UTC(2026,11,9),days:"7"}).selected.length,0);
});
test("topic priorities require sufficient evidence and normalize equivalent labels",()=>{
  const first=summarizePerformance(rows,{now});
  assert.equal(first.topics[0].topic,"Energy");
  assert.equal(first.topics[0].eligible,true);
  assert.deepEqual([first.topics[1].total,first.topics[1].correct],[25,17]);
  assert.equal(summarizePerformance(rows,{now,kind:"exam"}).topics[0].eligible,false);
  assert.deepEqual(performanceTopics([{topic:"Cells",answer:"A"},{topic:" cells ",answer:"B"},{answer:"C"}],["A","A","C"]),[{topic:"Cells",total:2,correct:1}]);
});

test("adaptive recall prioritizes eligible topics in the notes and skips completed days",()=>{
  const extract=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
  const {apPriorityContext,recallSchedule}=new Function("summarizePerformance",
    extract("  function apPriorityContext(","  function plannerMatches(")+
    extract("  function recallSchedule(","  window.estudiosoRecallSchedule")+
    "return {apPriorityContext,recallSchedule}")(summarizePerformance);
  assert.deepEqual(apPriorityContext("Cell",rows,now),[]);
  assert.deepEqual(apPriorityContext("Cells",[r1,r2],now),[]);
  const priorities=apPriorityContext("Cells and energy",rows,now);
  assert.deepEqual(priorities.map(t=>t.topic),["Energy","Cells"]);
  const slots=recallSchedule(priorities,5,{2:{done:true}});
  assert.deepEqual(slots.map(t=>t?.topic),["Energy",undefined,"Cells","Energy","Cells"]);
  assert.notEqual(slots[0].prompt,slots[3].prompt);
  assert.deepEqual(recallSchedule([],1,{}),[null]);
});

test("selected misconception feedback survives a quiz reload without leaking into other answers",()=>{
  const {cleanQuestion,explainAnswer}=new Function(source.slice(source.indexOf("  function cleanContrast("),source.indexOf("  async function readFile("))+"return {cleanQuestion,explainAnswer}")();
  const q={question:"Which is even?",options:["2","3","5","7"],answer:"2",explanation:"Two is divisible by two.",contrast:{choice:"3",reason:"Three leaves a remainder."}};
  const saved=cleanQuestion(JSON.parse(JSON.stringify(q)));
  assert.match(explainAnswer(saved,"3"),/Three leaves/);
  for(const selected of ["2","5",null]) assert.equal(explainAnswer(saved,selected),q.explanation);
  assert.deepEqual(cleanQuestion({...q,contrast:{choice:"2",reason:"Bad hint"}}).contrast,undefined);
  assert.equal(explainAnswer({...q,contrast:undefined},"3"),q.explanation);
});
