import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
const a=read("app.js"),h=read("index.html"),css=read("workspace.css");
test("workspace navigation, dashboard actions and existing controls are connected",()=>{
  const ids=[...h.matchAll(/\bid="([a-zA-Z0-9_-]+)"/g)].map(m=>m[1]),set=new Set(ids);
  assert.equal(ids.length,set.size);
  const dynamic=["missed-review","missed-questions-btn"];
  assert.ok([...a.matchAll(/\$\("([a-zA-Z0-9_-]+)"\)/g)].every(m=>set.has(m[1])||dynamic.includes(m[1])));
  const nav=[...h.matchAll(/<button id="nav-([^"]+)"[^>]*data-tab="([^"]+)"[^>]*aria-selected="([^"]+)"[^>]*aria-controls="([^"]+)"[^>]*tabindex="([^"]+)"/g)].map(m=>m.slice(1));
  assert.equal(nav.length,8);
  assert.ok(nav.every(([key,target,active,controls])=>target===controls&&set.has(target)&&h.includes('aria-labelledby="nav-'+key+'"')));
  assert.equal(nav.filter(n=>n[2]==="true"&&n[4]==="0").length,1);
  assert.equal(nav[0][0],"dashboard");
  assert.ok([...h.matchAll(/data-open-tab="([^"]+)"/g)].every(m=>nav.some(n=>n[1]===m[1])));
  assert.equal((h.match(/id="credit-balance"/g)||[]).length,1);
});
test("theme and responsive account controls have stylesheet coverage",()=>{
  assert.ok(h.includes('href="workspace.css?v=1"'));
  assert.ok(css.includes(':root[data-theme="dark"]')&&css.includes("prefers-color-scheme:dark"));
  assert.ok(css.includes(".sidebar.collapsed #toggle-sidebar-btn{display:inline-flex"));
  assert.ok(css.includes("@media(max-width:760px)")&&css.includes(".sidebar-footer{display:flex"));
  assert.ok(h.includes('estudioso-signed-out .main-content { display: none !important; }'));
});
const summary=new Function(a.slice(a.indexOf("  function cleanPerformance"),a.indexOf("  function perfEl"))+a.slice(a.indexOf("  function dashboardSummary"),a.indexOf("  function renderDashboardPerformance"))+"\nreturn dashboardSummary;")();
test("dashboard uses measured first attempts, weighted accuracy and sufficient review evidence",()=>{
  const now=Date.UTC(2026,11,17),rec=(i,setId,correct,total,unanswered=0,topic="Cells",age=i)=>({id:"12345678-1234-4234-8234-"+String(i).padStart(12,"0"),setId,kind:"quiz",title:"Synthetic",difficulty:"Medium",completedAt:new Date(now-age*86400000).toISOString(),total,correct,unanswered,topics:[{topic,total,correct}]});
  const r=[rec(1,"A",5,5),rec(2,"A",2,5,1),rec(3,"B",2,5),rec(4,"C",9,10,0,"Genetics",40)];
  const d=summary(r,now);
  assert.deepEqual([d.attempts,d.questions,d.accuracy],[2,9,40]);
  assert.equal(d.latest[0].isRepeat,true);
  assert.equal(d.priority.topic,"Cells");
  assert.equal(summary([],now).accuracy,null);
  assert.equal(summary([r[1]],now).priority,null);
});
test("review timing and streaks follow local calendar days",()=>{
  const fns=a.slice(a.indexOf("  function nextReview("),a.indexOf("  const dailyKey="));
  const date=a.slice(a.indexOf("  function localDate("),a.indexOf("\n",a.indexOf("  function localDate(")));
  const {nextReview,localDay,dayRun}=new Function(fns+date+"\nreturn {nextReview,localDay,dayRun}")();
  const now=new Date(2026,11,31,23,59).getTime();
  let last=null;
  for(const days of [1,3,7,14,30,60,60]){
    last=nextReview(last,true,now);
    assert.equal(localDay(0,last.due),localDay(days,now));
  }
  assert.deepEqual(nextReview(last,false,now),{step:0,due:now+600000});
  const history={"2026-12-29":[1],"2026-12-30":[1]};
  assert.equal(dayRun(history,now),2);
  history["2026-12-31"]=[1,2];
  assert.equal(dayRun(history,now),3);
  assert.equal(dayRun(history,new Date(2027,0,2).getTime()),0);
});
test("Knovi sign-in card is reversible and needs no service",()=>{
  assert.ok(h.includes("<title>Knovi | Study workspace</title>"));
  const answer={hidden:true},button={setAttribute(k,v){this[k]=v;}};
  const script=h.slice(h.indexOf('      const reveal=document.getElementById("sample-reveal")'),h.indexOf("      function openTab("));
  new Function("document",script)({getElementById:id=>id==="sample-reveal"?button:answer});
  button.onclick();assert.equal(answer.hidden,false);assert.equal(button["aria-expanded"],"true");
  button.onclick();assert.equal(answer.hidden,true);assert.equal(button["aria-expanded"],"false");
});
