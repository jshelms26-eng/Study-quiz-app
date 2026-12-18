"use strict";
// Pure fixture only: no AWS API calls, credentials, network, or real account records.
const assert = require("node:assert/strict");
const sample = () => ({
  study: [{id:"fixture-identity-a",key:"quiz#1"},{id:"fixture-identity-a",key:"exam#2"},{id:"fixture-identity-b",key:"quiz#3"}],
  credits: [{id:"fixture-sub-a",key:"balance"},{id:"fixture-sub-b",key:"balance"}],
  stageCredits: [{id:"fixture-sub-a",key:"balance"},{id:"fixture-sub-b",key:"balance"}],
  usage: [{id:"fixture-sub-a",key:"day-1"},{id:"fixture-sub-b",key:"day-1"}]
});
const verified = {study:"fixture-identity-a",credits:"fixture-sub-a",stageCredits:"fixture-sub-a",usage:"fixture-sub-a"};
function simulate(data, mapping, {confirmed,failOn}={}) {
  if (!confirmed || !mapping || Object.keys(data).some(table => typeof mapping[table] !== "string" || !mapping[table])) throw Error("Unverified account");
  const report={deleted:[],failed:[]};
  for (const [table,rows] of Object.entries(data)) {
    const keys=rows.filter(r=>r.id===mapping[table]).map(r=>r.key);
    for (const key of keys) {
      if (failOn===table) {report.failed.push(table); continue;}
      const at=rows.findIndex(r=>r.id===mapping[table]&&r.key===key);
      if (at>=0) {rows.splice(at,1);report.deleted.push(table);}
    }
  }
  report.complete=report.failed.length===0&&Object.entries(data).every(([table,rows])=>rows.every(r=>r.id!==mapping[table]));
  return report;
}
const data=sample();
assert.throws(()=>simulate(data,verified,{confirmed:false}),/Unverified/);
assert.throws(()=>simulate(data,{study:"fixture-identity-a"},{confirmed:true}),/Unverified/);
assert.deepEqual(data,sample());
const partial=simulate(data,verified,{confirmed:true,failOn:"credits"});
assert.equal(partial.complete,false);
assert.deepEqual(data.credits,sample().credits);
const retry=simulate(data,verified,{confirmed:true});
assert.equal(retry.complete,true);
assert.equal(simulate(data,verified,{confirmed:true}).deleted.length,0);
for (const [table,rows] of Object.entries(data)) {
  assert.deepEqual(rows,sample()[table].filter(r=>r.id.endsWith("-b")));
}
console.log("PASS: fixture deletion requires explicit confirmation and verified IDs; partial failure stays incomplete; retry is idempotent; unrelated accounts untouched.");
