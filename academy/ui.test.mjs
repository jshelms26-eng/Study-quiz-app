import test from 'node:test';
import assert from 'node:assert/strict';
test('study studio AP, diagram, calendar and tier interface smoke test',async()=>{
 let html='',tier='free',saved={},vals={},handlers={};
 const script=[
 'IDEA | Energy transfer | ATP > Cell work | ATP transfers energy to cellular processes by coupling energy release with work.',
 'WHY | How ATP supports work | ATP breakdown > Energy transfer | Breaking down ATP can release usable energy when the reaction is coupled to cellular work.',
 'EXAMPLE | Muscle contraction | ATP > Muscle movement | For example, a muscle cell uses ATP to power the cycle that lets muscle fibers contract.',
 'RECAP | What to remember | ATP > Cellular work | Remember that ATP is an energy carrier rather than a long-term energy storage molecule.'
 ].join('\n');
 const root={set innerHTML(x){html=x},get innerHTML(){return html},set textContent(x){html=x},querySelector(s){return {value:vals[s.slice(1)]||'',addEventListener(){},focus(){}}},addEventListener(e,f){handlers[e]=f}};
 globalThis.window={estudiosoStorageKey:()=> 'test-key',knoviVerifiedTier:()=>tier,knoviRequestLesson:async()=>script,knoviLessonQuote:()=>"2 credits",addEventListener(){},knoviNotes(){}};
 globalThis.document={getElementById:id=>id==='academy-root'?root:null,querySelectorAll:()=>[]};
 globalThis.localStorage={getItem:k=>saved[k],setItem:(k,v)=>saved[k]=v};
 await import('./ui.mjs');
 const click=a=>handlers.click({target:{closest:()=>({dataset:{action:a}})}});
 const change=(id,value)=>handlers.change({target:{id,value}});
 assert.match(html,/Your next study session/);await click('page:ap');assert.match(html,/AP course practice/);await click('quiz-start');assert.match(html,/Cell biology|Energetics|Genetics|Evolution|Ecology|Gene expression/);await click('answer:0');assert.match(html,/sat-explain/);await click('quiz-next');assert.match(html,/2\/8/);
 await click('page:diagrams');await click('spot:0');assert.match(html,/Nucleus/);await click('diagram-next');assert.match(html,/Question 2\/4/);
 await change('ac-diagram','2');assert.match(html,/Plus feature/);
 await click('page:calendar');vals={'ac-event':'Chemistry exam','ac-date':'2026-12-23','ac-kind':'Exam'};await click('add-event');assert.match(html,/Chemistry exam/);assert.equal(JSON.parse(saved['test-key']).events.length,1);
 await click('page:video');assert.match(html,/Pro feature/);tier='pro';await click('page:video');assert.match(html,/Build animated lesson/);vals={'ac-notes':'The nucleus contains DNA. Mitochondria produce ATP. Cells use ATP to transfer energy for cellular processes.'};await click('make-video');assert.match(html,/Scene 1 of 4/);assert.match(html,/Export captioned video/);
 await click('page:cards');vals={'ac-front':'ATP?','ac-back':'Energy transfer molecule'};await click('add-card');await click('flip');assert.match(html,/Energy transfer molecule/);await click('rate:good');assert.equal(JSON.parse(saved['test-key']).cards[0].interval,1);
});

test('each sidebar destination opens its own panel without duplicating shared state',async()=>{
 let html='',handlers={},saved={},vals={};
 const pages=['adaptive','ap','cards','calendar','diagrams','geography','sheet','video','packs'];
 const nodes={};
 const root={set innerHTML(x){html=x},get innerHTML(){return html},set textContent(x){html=x},parentElement:null,querySelector(s){return {value:vals[s.slice(1)]||'',addEventListener(){},focus(){}}},addEventListener(e,f){handlers[e]=f}};
 nodes['academy-root']=root;
 for(const page of pages){const id=page==='adaptive'?'nav-academy':'nav-academy-'+page,tab=page==='adaptive'?'academy-tab':'academy-'+page+'-tab';nodes[tab]={append(r){r.parentElement=this}};const calls=[];nodes[id]={id,dataset:{academyPage:page},addEventListener(e,f){if(e==='click')calls.push(f)},click(){calls.forEach(f=>f())}};}
 root.parentElement=nodes['academy-tab'];
 globalThis.window={estudiosoStorageKey:()=> 'sidebar-test-key',knoviVerifiedTier:()=> 'pro',addEventListener(){},knoviNotes(){}};
 globalThis.document={getElementById:id=>nodes[id]||null,querySelectorAll:()=>Object.values(nodes).filter(n=>n.dataset)};
 globalThis.localStorage={getItem:k=>saved[k],setItem:(k,v)=>saved[k]=v};
 await import('./ui.mjs?sidebar-routing');
 const titles=['Adaptive Practice','AP Prep','Spaced Review','Academic Calendar','Diagram Quizzes','Geography Quizzes','Reference Sheets','Animated Lessons','Study Packs'];
 for(let i=0;i<pages.length;i++){const page=pages[i],id=page==='adaptive'?'nav-academy':'nav-academy-'+page,tab=page==='adaptive'?'academy-tab':'academy-'+page+'-tab';nodes[id].click();assert.equal(root.parentElement,nodes[tab]);assert.ok(html.includes('<h1>'+titles[i]+'</h1>'));assert.ok(!html.includes('aria-label="Study Studio"'));}
 nodes['nav-academy'].click();await handlers.click({target:{closest:()=>({dataset:{action:'page:calendar'}})}});assert.equal(root.parentElement,nodes['academy-calendar-tab']);
 vals={'ac-event':'Quiz day','ac-date':new Date(Date.now()+2*86400000).toISOString().slice(0,10),'ac-kind':'Exam'};await handlers.click({target:{closest:()=>({dataset:{action:'add-event'}})}});nodes['nav-academy'].click();assert.match(html,/Quiz day/);
 await handlers.click({target:{closest:()=>({dataset:{action:'adaptive-start'}})}});assert.match(html,/<h1>Adaptive Practice<\/h1>/);assert.match(html,/sat-option/);
});
