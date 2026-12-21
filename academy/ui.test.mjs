import test from 'node:test';
import assert from 'node:assert/strict';
test('study studio AP, diagram, calendar and tier interface smoke test',async()=>{
 let html='',tier='free',saved={},vals={},handlers={};
 const root={set innerHTML(x){html=x},get innerHTML(){return html},set textContent(x){html=x},querySelector(s){return {value:vals[s.slice(1)]||'',addEventListener(){},focus(){}}},addEventListener(e,f){handlers[e]=f}};
 globalThis.window={estudiosoStorageKey:()=> 'test-key',knoviVerifiedTier:()=>tier,addEventListener(){},knoviNotes(){}};
 globalThis.document={getElementById:id=>id==='academy-root'?root:null,querySelectorAll:()=>[]};
 globalThis.localStorage={getItem:k=>saved[k],setItem:(k,v)=>saved[k]=v};
 await import('./ui.mjs');
 const click=a=>handlers.click({target:{closest:()=>({dataset:{action:a}})}});
 const change=(id,value)=>handlers.change({target:{id,value}});
 assert.match(html,/Your next study session/);await click('page:ap');assert.match(html,/AP course practice/);await click('quiz-start');assert.match(html,/Cell biology|Energetics|Genetics|Evolution|Ecology|Gene expression/);await click('answer:0');assert.match(html,/sat-explain/);await click('quiz-next');assert.match(html,/2\/8/);
 await click('page:diagrams');await click('spot:0');assert.match(html,/Nucleus/);await click('diagram-next');assert.match(html,/Question 2\/4/);
 await change('ac-diagram','2');assert.match(html,/Plus feature/);
 await click('page:calendar');vals={'ac-event':'Chemistry exam','ac-date':'2026-12-23','ac-kind':'Exam'};await click('add-event');assert.match(html,/Chemistry exam/);assert.equal(JSON.parse(saved['test-key']).events.length,1);
 await click('page:video');assert.match(html,/Pro feature/);tier='pro';await click('page:video');assert.match(html,/Build animated lesson/);vals={'ac-notes':'The nucleus contains DNA. Mitochondria produce ATP.'};await click('make-video');assert.match(html,/Scene 1 of 2/);assert.match(html,/Export captioned video/);
 await click('page:cards');vals={'ac-front':'ATP?','ac-back':'Energy transfer molecule'};await click('add-card');await click('flip');assert.match(html,/Energy transfer molecule/);await click('rate:good');assert.equal(JSON.parse(saved['test-key']).cards[0].interval,1);
});
