import test from 'node:test';
import assert from 'node:assert/strict';
test('UI controller supports event selection, answers, bookmarking, resuming, timed auto-submit and progress',async()=>{
 const listeners={},storage=new Map(), els=new Map();let tick,now=Date.now(),tier="free";
 const root={innerHTML:'',textContent:'',querySelector:k=>els.get(k)||null,addEventListener:(type,fn)=>listeners[type]=fn};
 globalThis.window={estudiosoStorageKey:x=>x+':fixture',knoviVerifiedTier:()=>tier};
 globalThis.document={getElementById:id=>id==='scioly-root'?root:null};
 globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
 globalThis.confirm=()=>true;globalThis.alert=()=>{};
 const timer=globalThis.setInterval,oldNow=Date.now;globalThis.setInterval=fn=>{tick=fn;return 0;};Date.now=()=>now;
 const act=action=>listeners.click({target:{closest:()=>({disabled:false,dataset:{action}})}});
 const change=(id,value)=>listeners.change({target:{id,value}});
 const state=()=>JSON.parse([...storage.values()][0]);
 try{
  await import('./ui.mjs?initial');assert.match(root.innerHTML,/Science Olympiad/);assert.match(root.innerHTML,/Protein Modeling/);
  act('division:B');assert.match(root.innerHTML,/Heredity/);assert.doesNotMatch(root.innerHTML,/Protein Modeling/);
  act('event:disease');assert.match(root.innerHTML,/Disease Detectives/);
  act('start');assert.equal(state().active.items.length,15);
  const first=state().active.items[0];if(first.options.length){act('option:0');act('check');assert.match(root.innerHTML,/Correct answer:/);}
  act('save');assert.ok(state().saved.includes(first.id));act('flag');assert.ok(state().active.flags.includes(first.id));act('next');
  await import('./ui.mjs?reload');assert.match(root.innerHTML,/Resume/);act('resume');assert.match(root.innerHTML,/Question 2 of 15/);
  act('submit');assert.equal(state().history[0].total,15);assert.equal(state().active,null);assert.match(root.innerHTML,/Practice results/);
  act('event:disease');assert.match(root.innerHTML,/Timed — review after submission \(Plus\)/);change('sci-mode','timed');act('start');assert.equal(state().active,null);tier='plus';change('sci-mode','timed');change('sci-duration','10');act('start');assert.equal(state().active.mode,'timed');assert.doesNotMatch(root.innerHTML,/Check answer/);
  now+=600001;tick();assert.equal(state().active,null);assert.equal(state().history.length,2);
  act('page:progress');assert.match(root.innerHTML,/Event performance/);act('page:review');assert.match(root.innerHTML,/Missed questions/);
 }finally{globalThis.setInterval=timer;Date.now=oldNow;}
});
