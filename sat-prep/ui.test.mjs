import test from 'node:test';
import assert from 'node:assert/strict';
test('UI controller renders and completes sessions, saves state, and resumes',async()=>{
 const listeners={}, storage=new Map();let tier="free";
 let root={innerHTML:'',textContent:'',querySelector:()=>null,closest:()=>({classList:{contains:()=>true}}),addEventListener:(type,fn)=>listeners[type]=fn};
 globalThis.window={estudiosoStorageKey:x=>x+':fixture',knoviVerifiedTier:()=>tier};
 globalThis.document={getElementById:id=>id==='sat-prep-root'?root:null};
 globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
 globalThis.confirm=()=>true;globalThis.alert=()=>{};const originalInterval=globalThis.setInterval;globalThis.setInterval=()=>0;
 const act=action=>listeners.click({target:{closest:()=>({disabled:false,dataset:{action}})}});
 const state=()=>JSON.parse([...storage.values()][0]);
 try{
  await import('./ui.mjs?initial');
  assert.match(root.innerHTML,/SAT \/ PSAT Prep/);
  assert.match(root.innerHTML,/Full practice test · Pro/);act('full');assert.equal(storage.size,0);act('module:reading');assert.equal(storage.size,0);tier='pro';act('diagnostic');assert.equal(state().active.items.length,16);
  let first=state().active.items[0];if(first.options.length){act('option:0');assert.equal(state().active.answers[first.id],first.options[0]);}
  act('bookmark');assert.ok(state().bookmarks.includes(first.id));
  act('next');assert.equal(state().active.index,1);
  await import('./ui.mjs?reload');assert.match(root.innerHTML,/Resume/);
  act('resume');assert.match(root.innerHTML,/Question 2 of 16/);
  act('submit');assert.equal(state().history[0].total,16);assert.match(root.innerHTML,/Practice results/);
  act('full');assert.equal(state().active.items.length,27);
  act('submit');assert.equal(state().active.stage,'between');assert.equal(state().history.length,1);
  act('continue');assert.equal(state().active.items.length,27);act('submit');assert.equal(state().active.stage,'break');
  act('continue');assert.equal(state().active.items.length,22);act('submit');act('continue');assert.equal(state().active.items.length,22);act('submit');
  assert.equal(state().active,null);assert.equal(state().history[0].total,98);assert.equal(new Set(state().history[0].rows.map(r=>r.id)).size,98);
  act('page:progress');assert.match(root.innerHTML,/114/);act('page:guide');assert.match(root.innerHTML,/Worked example/);act('page:review');assert.match(root.innerHTML,/Needs review/);
 }finally{globalThis.setInterval=originalInterval;}
});
