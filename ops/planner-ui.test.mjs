import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const a=readFileSync(new URL("../app.js",import.meta.url),"utf8");
const h=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const extract=new Function(a.slice(a.indexOf("  function checkpointSource("),a.indexOf("  function renderPlanSourceStatus("))+"\nreturn checkpointSource;")();
test("planner modes share one navigation entry and preserve existing controls",()=>{
  assert.equal((h.match(/data-tab="plan-tab"/g)||[]).length,1);
  assert.ok(!h.includes('data-tab="advanced-plan-tab"'));
  const region=h.slice(h.indexOf('<section id="plan-tab"'),h.indexOf('<section id="flashcards-tab"'));
  assert.ok(region.includes('id="planner-standard"'));
  assert.ok(region.includes('id="planner-ai" hidden'));
  const ids=new Set([...h.matchAll(/\bid="([a-zA-Z0-9_-]+)"/g)].map(m=>m[1]));
  assert.ok([...a.matchAll(/\$\("((?:ap|planner)-[a-z0-9-]+)"\)/g)].every(m=>ids.has(m[1])));
});
test("checkpoint extracts relevant original notes and never invents fallback content",()=>{
  const notes="Photosynthesis converts light energy.\n\nCellular respiration produces ATP.\n\nGeometry studies shapes.";
  assert.equal(extract(notes,["Photosynthesis"]),notes.split("\n\n")[0]);
  assert.equal(extract(notes,[" cellular RESPIRATION "]),notes.split("\n\n")[1]);
  assert.equal(extract(notes,["photo"]),"");
  assert.equal(extract(notes,["Unknown"]),"");
  assert.equal(extract(notes,[],true),notes);
  assert.equal(extract("",["Photosynthesis"]),"");
});
test("checkpoint handoff does not invoke paid generation",()=>{
  const code=a.slice(a.indexOf("  window.estudiosoPrepareCheckpoint ="),a.indexOf("  const safeRead"));
  assert.ok(!code.includes("signedQuizRequest")&&!code.includes("generate.click"));
  assert.ok(code.includes("confirm("));
});
