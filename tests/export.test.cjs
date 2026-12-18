"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname,"../app.js"), "utf8");
const start=source.indexOf("  const exportPrefixes =");
const end=source.indexOf("  let cloudQuizzes =",start);
assert.ok(start>=0&&end>start);
const handlerSource=source.slice(start,end);
async function scenario(mode) {
  let handler, file, downloads=0, queries=0, current=true;
  const button={disabled:false,addEventListener:(_,f)=>{handler=f;}},status={textContent:""};
  const own="fixture-owner-a";const storageKey="studyPlatform.savedQuizzes.v1:fixture-sub-a";
  const local=new Map([
    ["studyPlatform.savedQuizzes.v1:fixture-sub-a",JSON.stringify([{dummy:"own"}])],
    ["studyPlatform.savedQuizzes.v1:fixture-sub-b",JSON.stringify([{dummy:"unrelated"}])],
    ["noteToQuizPlanProgressV6:fixture-sub-a",JSON.stringify({day:2})],
    [storageKey+".daily.v1",JSON.stringify({daily:1})],
    ["estudioso.session","DO_NOT_EXPORT"]
  ]);
  const prefixes=[];
  const context={
    $:id=>id==="account-export"?button:status,
    ownsStorage:()=>current,
    STORAGE_KEY:storageKey,
    window:{estudiosoStorageKey:base=>base+":fixture-sub-a"},
    localStorage:{getItem:key=>local.get(key)??null},
    db:async (action,build)=>{
      assert.equal(action,"Query");const params=build(own);queries++;
      assert.equal(params.ExpressionAttributeValues[":u"].S,own);
      const prefix=params.ExpressionAttributeValues[":p"].S;
      if(!params.ExclusiveStartKey)prefixes.push(prefix);
      if(mode==="error"&&queries===3)throw Error("fake network failure");
      if(mode==="expired"&&queries===3)current=false;
      const key=prefix+(params.ExclusiveStartKey?"2":"1");
      return {Items:[{userId:{S:own},itemId:{S:key},data:{S:JSON.stringify({content:"dummy "+key})}}],...(prefix==="quiz#"&&!params.ExclusiveStartKey?{LastEvaluatedKey:{userId:{S:own},itemId:{S:key}}}:{})};
    },
    Blob, URL:{createObjectURL:b=>{file=b;return "blob:fixture";},revokeObjectURL:()=>{}},
    document:{body:{appendChild:()=>{}},createElement:()=>({click:()=>downloads++,remove:()=>{}})},
    setTimeout:()=>{},Date,JSON,Object,Error
  };
  vm.runInNewContext(handlerSource,context);
  await handler();
  assert.equal(button.disabled,false);
  return {status:status.textContent,file,downloads,queries,prefixes};
}
(async()=>{
  const r=await scenario("ok");
  assert.equal(r.downloads,1);assert.equal(r.queries,8);
  assert.deepEqual(r.prefixes,["quiz#","flashcards#","summary#","exam#","aiplan#","result#","plan#"]);
  const data=JSON.parse(await r.file.text());
  assert.equal(data.records.length,8);assert.ok(data.device["studyPlatform.savedQuizzes.v1"]);
  assert.ok(!JSON.stringify(data).includes("DO_NOT_EXPORT"));assert.ok(!JSON.stringify(data).includes("unrelated"));
  for(const mode of ["error","expired"]){const t=await scenario(mode);assert.equal(t.downloads,0);assert.match(t.status,/No partial file/);}
  console.log("PASS: actual export handler mocked pagination, seven categories, account-specific storage, session isolation, and no partial download on failures.");
})().catch(e=>{console.error(e);process.exitCode=1;});
