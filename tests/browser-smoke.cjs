// Real Chromium UI regression with synthetic account, intercepting every external request.
// Run: node tests/browser-smoke.cjs (requires Playwright and Chromium).
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const notes='In ideal gases, molecules move continuously. At constant volume, raising absolute temperature increases pressure because collisions with container walls become more frequent and more energetic. At constant temperature, doubling volume halves pressure. The ideal gas equation is PV=nRT.';
const qs=[
['Why does warming a sealed rigid container increase gas pressure?','Molecules collide with walls more energetically',['The container expands','Molecules lose kinetic energy','The amount of gas doubles'],'At fixed volume, average kinetic energy grows with temperature; faster molecules exert greater pressure.'],
['What happens when volume doubles at constant temperature?','Pressure halves',['Pressure doubles','Pressure becomes zero','Pressure remains unchanged'],'Boyle’s law gives P₁V₁=P₂V₂. Doubling V halves P.'],
['Which variable must stay constant for pressure to be directly proportional to absolute temperature?','Volume',['Pressure','Temperature','Kinetic energy'],'For a fixed amount of ideal gas, P=nRT/V. At fixed volume, P scales with T.'],
['Which measurement scale should be used for absolute temperature?','Kelvin',['Celsius','Meters','Liters'],'The ideal gas law requires absolute temperature in kelvin.'],
['What causes gas pressure at the molecular level?','Collisions with container walls',['Light emitted by the gas','Molecules becoming heavier','The absence of motion'],'Collisions transfer momentum to walls; force per area is pressure.']
].map(([question,answer,other,explanation])=>({question,answer,options:[answer,...other],explanation,topic:'Gas laws'}));
const script=['IDEA | Gas pressure | Particles > Wall collisions | Gas pressure is produced by particles transferring momentum to the walls of their container.','WHY | Temperature | Faster particles > Higher pressure | Higher temperature increases particle motion, causing more frequent and more energetic collisions at fixed volume.','EXAMPLE | Double volume | Double volume > Half pressure | For example, if a gas doubles its volume at constant temperature, its pressure falls to half its original value.','RECAP | Remember | Temperature > Particle speed | Remember to use absolute temperature and identify which variables are held constant before applying a gas law.'].join('\n');
async function main(){
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const f=path.join(root,u.pathname==='/'?'index.html':decodeURIComponent(u.pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.statusCode=404;return res.end('Not found')}res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp'})[path.extname(f)]||'application/octet-stream');res.end(fs.readFileSync(f));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r)); const origin='http://127.0.0.1:'+server.address().port;server.unref();
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1365,height:900},acceptDownloads:true});const page=await context.newPage();page.setDefaultTimeout(6000);const errors=[],actions=[],store=new Map();let mockTier='pro';
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===origin)return route.continue();
  const json=(x,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS'},body:JSON.stringify(x)});
  if(req.method()==='OPTIONS')return json({});
  if(req.method()!=='POST')return route.abort();
  let b;try{b=req.postDataJSON()}catch{return route.abort()}
  if(url.hostname.startsWith('cognito-identity.')){
    const target=req.headers()['x-amz-target']||'';
    return json(target.endsWith('GetId')?{IdentityId:'us-east-2:local-qa'}:{Credentials:{AccessKeyId:'LOCAL_TEST',SecretKey:'not-a-real-secret',SessionToken:'local-fixture'}});
  }
  if(url.hostname.startsWith('dynamodb.')){
   const target=(req.headers()['x-amz-target']||'').split('.').pop(),key=b.Key?.itemId?.S;
   if(target==='PutItem'){store.set(b.Item.itemId.S,b.Item);return json({})}
   if(target==='DeleteItem'){store.delete(key);return json({})}
   if(target==='GetItem')return json({Item:store.get(key)});
   if(target==='Query'){
    const pref=Object.values(b.ExpressionAttributeValues||{}).find(x=>x.S&&x.S.endsWith('#'))?.S;
    return json({Items:[...store.entries()].filter(([k])=>!pref||k.startsWith(pref)).map(([,v])=>v)});
   }
   return json({});
  }
  if(url.hostname.endsWith('.lambda-url.us-east-2.on.aws')){
   actions.push(b.action);
   assert.ok(!String(b.action).startsWith('billing_'),'No billing is permitted in test');
   if(b.action==='credit_status')return json({credits:{tier:mockTier,allowance:2000,remaining:1800,resetAt:new Date(Date.now()+86400000).toISOString(),planCost:6,examCost:10,flashcardCost:4,summaryCost:4,tutorCost:2,tutorAvailable:true,quizCosts:{5:2,8:4,10:5,20:8}}});
   assert.ok(b.requestId,'generations require request ID');
   assert.equal(b.notes.trim(),notes);
   if(b.action==='quiz')return json({questions:qs});
   if(b.action==='flashcards')return json({cards:qs.map(q=>({front:q.question,back:q.explanation})).concat(qs.map(q=>({front:'Apply: '+q.question,back:q.answer+' — '+q.explanation})))});
   if(b.action==='summary')return json({summary:{overview:'Gas behavior follows relationships between pressure, volume and absolute temperature.',sections:[{heading:'Pressure and temperature',points:[qs[0].explanation,qs[2].explanation]},{heading:'Boyle’s law',points:[qs[1].explanation]}],terms:[{term:'Pressure',definition:'Force per area due to gas collisions.'}],takeaways:['Identify the fixed variables before applying an equation.']}});
   if(b.action==='tutor')return json({answer:b.question.includes('KIND')?script:'At constant volume, warmer particles move faster and collide more energetically. Thus pressure rises. For example, doubling absolute temperature doubles pressure.'});
   if(b.action==='exam')return json({questions:Array.from({length:b.count},(_,i)=>i%2?{question:'Scenario '+(i+1)+': At fixed temperature, doubling volume halves pressure.',topic:'Gas laws',options:['True','False'],answer:'True',explanation:qs[1].explanation}:{...qs[i%5],question:'Scenario '+(i+1)+': '+qs[i%5].question})});
   if(b.action==='study_plan'){
    const days=Math.round((Date.parse(b.examDate)-Date.parse(b.startDate))/86400000);
    return json({plan:{overview:'Build understanding and practice applying gas laws.',examDate:b.examDate,minutes:b.minutes,days:Array.from({length:days},(_,i)=>({day:i+1,date:new Date(Date.parse(b.startDate)+i*86400000).toISOString().slice(0,10),focus:'Gas laws',tasks:[{kind:'practice',topic:'Gas laws',instruction:'Solve a new pressure–volume problem.',minutes:10},{kind:'recall',topic:'Gas laws',instruction:'Explain why heating raises pressure.',minutes:10}]}))}});
   }
   return json({error:'Unknown QA fixture action'},400);
  }
  return route.abort(); // no external calls
 });
 try{
  await page.goto(origin);await page.waitForSelector('#welcome-signin',{state:'visible'});assert.equal(await page.locator('.main-content').isVisible(),false);
  assert.equal(await page.locator('#landing-signin').isVisible(),true);
  assert.equal(await page.locator('.explore-links a').count(),3);
  assert.equal(await page.locator('.landing-bottom-cta button').isVisible(),true);
  await page.locator('[data-tilt]').hover({position:{x:20,y:40}});
  await page.waitForFunction(()=>document.querySelector('[data-tilt]').style.getPropertyValue('--tilt-x')!=='');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator(".knovi-light").count(),0);
  await page.waitForFunction(()=>document.querySelector('[data-tilt]').style.getPropertyValue('--tilt-x')==='');
  assert.equal(await page.locator('.floating-note').evaluate(e=>getComputedStyle(e).animationName),'none');
  assert.equal(await page.locator('#demo-replay').isVisible(),false);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('#demo-replay').click();
  assert.equal(await page.locator('.demo-assembly').evaluate(e=>getComputedStyle(e).animationName),'signature-assembly');
  await page.locator('#sample-reveal').click();assert.equal(await page.locator('#sample-solution').isVisible(),true);assert.equal(await page.locator('#sample-reveal').getAttribute('aria-expanded'),'true');
  await page.locator('#sample-reveal').click();assert.equal(await page.locator('#sample-solution').isVisible(),false);
  for(const p of ['/privacy.html','/terms.html','/contact.html']){await page.goto(origin+p);assert.equal(await page.locator('h1').count(),1);}
  await page.goto(origin);
  await page.evaluate(()=>{let token=['header',btoa(JSON.stringify({iss:'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x',aud:'3rnfhleib6217ns4gdoit1edb1',token_use:'id',exp:Math.floor(Date.now()/1000)+3600,sub:'LOCAL-QA-FIXTURE'})),'synthetic'].join('.');sessionStorage.setItem('estudioso.session',JSON.stringify({idToken:token,expires:Date.now()+3600000}));});
  await page.reload();await page.waitForFunction(()=>window.knoviVerifiedTier?.()==='pro');
  for(const theme of ['light','dark','system']){
    await page.locator('#theme-select').selectOption(theme);
    assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  }
  console.log('PASS: appearance selector, motion replay and reduced-motion fallback');
  const click=async s=>{
    const el=page.locator(s).first();
    if(s.startsWith('#nav-')&&await el.evaluate(n=>n.closest('details')?.open===false))await el.locator('xpath=../summary').click();
    await el.click();
  },fill=(s,v)=>page.locator(s).fill(v),nav=id=>click('#nav-'+id),shown=s=>page.locator(s).waitFor({state:'visible'});
  // The overview background is visible, responds across the workspace and leaves controls accessible.
  assert.equal(await page.locator('.feature-atmosphere').evaluate(e=>getComputedStyle(e).display),'none');
  assert.equal(await page.locator('.feature-field').evaluate(e=>e.dataset.mode),'inactive');
  assert.equal(await page.locator('.overview-landscape').evaluate(e=>getComputedStyle(e).display),'block');
  assert.equal(await page.evaluate(async()=>{const i=new Image();i.src='/overview-contours.webp';await i.decode();return i.naturalWidth===1400}),true);
  await page.waitForFunction(()=>document.querySelector('.main-content').hasAttribute('data-wave-drawn'));
  const wave=page.locator('.overview-wave-hero');
  assert.equal(await wave.evaluate(c=>c.width>0&&c.height>0&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>30)),true);
  // Independent of mouse events, the contours should actually redraw.
  const firstFrame=await wave.evaluate(c=>c.toDataURL());
  await page.waitForFunction(frame=>document.querySelector('.overview-wave-hero').toDataURL()!==frame,firstFrame);
  await page.locator('.dashboard-intro h1').hover();
  await page.waitForFunction(()=>document.querySelector('.main-content').hasAttribute('data-overview-live'));
  const start=await page.locator('.main-content').evaluate(e=>e.style.getPropertyValue('--atlas-x'));
  await page.locator('.dashboard-quick-start').hover();
  await page.waitForFunction(start=>document.querySelector('.main-content').style.getPropertyValue('--atlas-x')!==start,start);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>!document.querySelector('.main-content').hasAttribute('data-overview-live')&&getComputedStyle(document.querySelector('.overview-contours')).transform==='none'&&!document.querySelector('.main-content').hasAttribute('data-wave-drawn')&&getComputedStyle(document.querySelector('.overview-wave-hero')).display==='none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await click('.tools-more');assert.equal(await page.locator('.workspace-tool:visible').count(),18);
  await click('.tools-more');assert.equal(await page.locator('.workspace-tool:visible').count(),3);
  await page.locator('.workspace-tool').first().hover();
  await page.waitForSelector('.workspace-tool[data-lit]');
  assert.equal(await page.locator('.knovi-light').count(),0);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>!document.querySelector('[data-lit]'));
  await page.emulateMedia({reducedMotion:'no-preference'});
  for(const tool of await page.locator('.workspace-tool:visible').all()){
    await tool.hover();
    await page.waitForFunction(()=>{const n=document.querySelector('.workspace-tool:hover');if(!n)return false;const s=getComputedStyle(n,'::before');return s.display!=='none' && s.content!=='none' && s.transform!=='none' && Math.hypot(new DOMMatrix(s.transform).a,new DOMMatrix(s.transform).b)>1.2});
  }
  await click('#clock-start');await shown('.focus-dial[data-state=running]');
  assert.equal(await page.locator('.focus-dial').evaluate(e=>getComputedStyle(e,'::before').animationName),'focus-start-ring');
  assert.equal(await page.locator('#clock-face').evaluate(e=>getComputedStyle(e).animationName),'focus-start-number');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('#clock-face').evaluate(e=>getComputedStyle(e).animationName),'none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await click('#clock-start');await shown('.focus-dial[data-state=paused]');await click('#clock-reset');
  await click('#clock-switch');await shown('.focus-dial[data-mode=break]');await click('#clock-switch');
  await click('#add-exam');await shown('#exam-form');await click('#add-exam');await page.locator('#exam-form').waitFor({state:'hidden'});
  console.log('PASS: tool expansion, cursor response, focus states and exam drawer');
  // Visit every sidebar panel, confirm exclusive selection and visible panel.
  const tabs=await page.locator('.nav-btn[data-tab]:not([hidden])').evaluateAll(ns=>ns.map(n=>({id:n.id,tab:n.dataset.tab})));
  for(const t of tabs){await click('#'+t.id);await shown('#'+t.tab);assert.equal(await page.locator('.tab-panel.active').count(),1,t.id);assert.equal(await page.locator('.feature-atmosphere').evaluate(e=>getComputedStyle(e).display),t.tab==='dashboard-tab'?'none':'block',t.id);
    if(t.tab!=='dashboard-tab')await page.waitForFunction(()=>{const c=document.querySelector('.feature-field');return c.dataset.mode==='animated'&&c.getBoundingClientRect().width>0&&getComputedStyle(c).transform==='none'});
  }
  assert.equal(await page.locator('.overview-landscape').evaluate(e=>getComputedStyle(e).display),'none');
  assert.equal(await page.locator('.main-content').getAttribute('data-wave-drawn'),null);
  console.log('PASS: live contour frames, pointer response, reduced motion and visibility limited to dashboard');
  console.log('PASS: signed-out public pages + '+tabs.length+' sidebar panels');
  // Test actual file input change, AI response rendering, quiz scoring and cloud-save fixture.
  await nav('quiz');await page.locator('#notes-file').setInputFiles({name:'physics.txt',mimeType:'text/plain',buffer:Buffer.from(notes)});
  await page.waitForFunction(n=>document.getElementById('notes-input').value.includes(n),notes);
  await fill('#topic-input','Gas laws QA');await click('#generate-btn');await shown('#quiz-view');
  for(let i=0;i<5;i++){await click('#options-list button');await click('#next-btn')}
  await shown('#results-view');assert.match(await page.locator('#final-score').innerText(),/5/);
  console.log('PASS: text upload, generation fixtures, quiz answer/score');
  await nav('flashcards');await fill('#fc-notes',notes);await page.locator('#fc-count').selectOption('10');await click('#fc-generate');await shown('#fc-study');await click('#fc-card');await click('#fc-known');
  await nav('summary');await shown('#summary-tab .feature-masthead');await shown('#summary-tab .summary-library');
  assert.equal(await page.locator('#summary-tab .feature-emblem i').first().evaluate(e=>getComputedStyle(e).animationName),'feature-object');
  const feature=page.locator('.feature-field');
  await page.waitForFunction(()=>document.querySelector('.feature-field').dataset.mode==='animated'&&document.querySelector('.feature-atmosphere').hasAttribute('data-rendered'));
  const bounds=await feature.evaluate(c=>{const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,transform:getComputedStyle(c).transform,stageWidth:c.parentElement.clientWidth,stageHeight:c.parentElement.clientHeight,viewport:innerHeight}});
  assert.equal(bounds.transform,'none');assert.ok(Math.abs(bounds.w-bounds.stageWidth)<2);assert.ok(bounds.h>=Math.min(bounds.viewport,bounds.stageHeight)-2);
  // Every vertical strip, including both edges, must contain full-height linework.
  const coverage=()=>feature.evaluate(c=>{
    const ctx=c.getContext('2d'),xs=[0,.08,.25,.5,.75,.92,1];
    return xs.map(f=>{const x=Math.max(0,Math.min(c.width-3,Math.round(f*(c.width-3))));const pixels=ctx.getImageData(x,0,3,c.height).data;
      let occupied=0,gap=0,maxGap=0;for(let y=0;y<c.height;y++){let found=false;for(let k=0;k<3;k++)if(pixels[(y*3+k)*4+3]>10)found=true;if(found){occupied++;gap=0}else{gap++;maxGap=Math.max(maxGap,gap)}}return {occupied,maxGap,limit:Math.ceil(c.height*.16)};});
  });
  assert.ok((await coverage()).every(x=>x.occupied>10&&x.maxGap<x.limit),'feature field has a seam or blank region');
  const signature=()=>feature.evaluate(c=>{const p=c.getContext('2d').getImageData(Math.floor(c.width*.72),0,3,c.height).data;let sum=0;for(let j=3;j<p.length;j+=4)sum=(sum*31+p[j])>>>0;return sum;});
  const initial=await signature();
  await page.waitForFunction(v=>{const c=document.querySelector('.feature-field'),p=c.getContext('2d').getImageData(Math.floor(c.width*.72),0,3,c.height).data;let s=0;for(let j=3;j<p.length;j+=4)s=(s*31+p[j])>>>0;return s!==v},initial);
  await page.locator('#summary-tab .feature-masthead').hover({position:{x:50,y:50}});
  await page.waitForFunction(()=>document.querySelector('.main-content').hasAttribute('data-feature-live'));
  const pointerBounds=await feature.evaluate(c=>{const r=c.getBoundingClientRect();return [r.x,r.y,r.width,r.height,getComputedStyle(c).transform]});
  await page.locator('#summary-tab .feature-masthead').hover({position:{x:350,y:50}});
  await page.waitForTimeout(250);
  assert.deepEqual(await feature.evaluate(c=>{const r=c.getBoundingClientRect();return [r.x,r.y,r.width,r.height,getComputedStyle(c).transform]}),pointerBounds,'pointer moved the background rectangle');
  assert.ok((await coverage()).every(x=>x.occupied>10&&x.maxGap<x.limit),'feature field has seam after pointer motion');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>!document.querySelector('.main-content').hasAttribute('data-feature-live')&&document.querySelector('.feature-field').dataset.mode==='static');
  const staticFrame=await signature();await page.waitForTimeout(220);assert.equal(await signature(),staticFrame,'reduced-motion field still changes');
  assert.equal(await page.locator('#summary-tab .feature-emblem i').first().evaluate(e=>getComputedStyle(e).animationName),'none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  console.log('PASS: feature field edge coverage, continuous redraw, stationary geometry, reduced-motion freeze');
  await fill('#sum-notes',notes);await click('#sum-generate');await shown('#sum-result');assert.match(await page.locator('#sum-content').innerText(),/Boyle/);
  await nav('tutor');await click('#tutor-tab details summary');await fill('#tutor-notes',notes);await fill('#tutor-question','Why does pressure rise?');await click('#tutor-send');await page.waitForFunction(()=>document.querySelector('#tutor-chat').innerText.includes('warmer particles'));
  await nav('exam');await fill('#exam-notes',notes);await click('#exam-generate');await shown('#exam-ready');await click('#exam-start');await shown('#exam-attempt');await click('#exam-options input');await click('#exam-next');await click('#exam-submit');await shown('#exam-results');
  console.log('PASS: flashcard reveal/rate, study guide, tutor, exam attempt and score');
  await nav('plan');await click('#planner-mode-ai');await fill('#ap-notes',notes);await fill('#ap-date',new Date(Date.now()+3*86400000).toISOString().slice(0,10));await click('#ap-generate');await shown('#ap-result');
  console.log('PASS: AI study plan generation fixture');
  const ac=a=>click('#academy-root [data-action="'+a+'"]');
  await nav('academy-geography');await page.locator('#ac-geo-topic').selectOption('Map skills');await page.locator('#ac-geo-count').selectOption('5');await ac('geo-start');
  for(let i=0;i<5;i++){await ac('answer:0');await ac('quiz-next')}
  assert.match(await page.locator('#academy-root').innerText(),/\/5 correct/);
  await nav('academy-diagrams');for(let i=0;i<16;i++){await page.locator('#ac-diagram').selectOption(String(i));assert.equal(await page.locator('.ac-spot').count(),4);for(let j=0;j<4;j++){await ac('spot:0');await shown('.sat-explain');await ac('diagram-next')}}
  await nav('academy-ap');await ac('quiz-start');await ac('answer:0');await ac('quiz-next');
  await nav('academy');await ac('adaptive-start');await ac('answer:0');
  await nav('academy-calendar');await shown('.ac-calendar-hero');
  const dateAction=await page.locator('.ac-day button').first().getAttribute('data-action');
  await ac(dateAction);assert.equal(await page.locator('.ac-date-ring strong').innerText(),String(Number(dateAction.slice(-2))));assert.equal(await page.locator('.ac-day button[aria-pressed=true]').getAttribute('data-action'),dateAction);
  await fill('#ac-event','QA exam');await ac('next-month');assert.equal(await page.locator('#ac-event').inputValue(),'QA exam');
  await ac('prev-month');await ac('today-month');
  await page.locator('#ac-kind').selectOption('Exam');await fill('#ac-date','2027-01-04');await ac('add-event');assert.equal(await page.locator('.ac-date-ring strong').innerText(),'4');assert.match(await page.locator('.ac-month-stats').innerText(),/1\s+Exam/);assert.match(await page.locator('#ac-day-agenda').innerText(),/QA exam/);
  assert.equal(await page.locator('.ac-day button[aria-pressed=true]').getAttribute('data-action'),'date:2027-01-04');
  assert.match(await page.locator('.ac-all-dates').innerText(),/QA exam/);
  await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.ac-calendar-contours').evaluate(e=>getComputedStyle(e).animationName),'none');await page.emulateMedia({reducedMotion:'no-preference'});
  for(const width of [320,390,768,1365]){
    await page.setViewportSize({width,height:844});
    const overflow=await page.evaluate(()=>{const w=document.documentElement.clientWidth;return {width:w,scroll:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('.app-shell *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>w+2&&getComputedStyle(e).position!=='absolute'&&!e.closest('.feature-atmosphere,.ac-calendar-contours')}).slice(0,12).map(e=>[e.id||e.className?.baseVal||e.className,Math.round(e.getBoundingClientRect().right)])}});
    assert.ok(overflow.scroll<=overflow.width+2,'calendar horizontal overflow '+width+' '+JSON.stringify(overflow));
    assert.ok(await page.locator('.ac-calendar').evaluate(e=>e.scrollWidth<=e.clientWidth+2),'calendar grid overflow '+width);
    await page.waitForFunction(()=>{const c=document.querySelector('.feature-field'),r=c.getBoundingClientRect();return c.width>1&&Math.abs(r.width-c.parentElement.clientWidth)<2&&getComputedStyle(c).transform==='none'});
    assert.ok(await page.locator('.feature-field').evaluate(c=>c.getBoundingClientRect().height>=Math.min(innerHeight,c.parentElement.clientHeight)-2),'calendar field coverage '+width);
  }
  await page.setViewportSize({width:1365,height:900});
  await page.locator('.ac-all-dates').scrollIntoViewIfNeeded();
  assert.ok(await page.locator('.feature-field').evaluate(c=>{const r=c.getBoundingClientRect(),p=c.parentElement.getBoundingClientRect();return r.top<=Math.max(0,p.top)+2&&r.bottom>=Math.min(innerHeight,p.bottom)-2}),'seam at calendar scroll position');
  const download=page.waitForEvent('download');await ac('export-calendar');assert.equal((await download).suggestedFilename(),'knovi-calendar.ics');
  await nav('academy-cards');await fill('#ac-front','Pressure?');await fill('#ac-back','Force per area');await ac('add-card');await ac('flip');await ac('rate:good');
  await nav('academy-sheet');await fill('#ac-notes',notes);await ac('make-sheet');assert.match(await page.locator('#academy-root').innerText(),/molecules/i);
  await nav('academy-packs');const pack=page.waitForEvent('download');await ac('export-pack');assert.equal((await pack).suggestedFilename(),'knovi-study-pack.json');
  await nav('academy-video');await fill('#ac-notes',notes);await ac('make-video');await page.waitForFunction(()=>document.querySelector('#academy-root').innerText.includes('Scene 1 of 4'));await ac('video-next');await ac('video-prev');
  console.log('PASS: geography, all 64 diagram hotspot questions, AP, adaptive, calendar export, spaced review, reference sheet, pack export, animated lesson scene navigation');
  await nav('scioly');await click('#scioly-root [data-action="event:disease"]');await click('#scioly-root [data-action="start"]');
  await nav('sat');await click('#sat-prep-root [data-action="diagnostic"]');await shown('#sat-prep-root .sat-navigator');
  console.log('PASS: Science Olympiad and SAT practice start');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#nav-academy-geography').evaluate(n=>n.click());await shown('#academy-geography-tab');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'mobile horizontal overflow');
  assert.equal(errors.length,0,errors.join('\n'));assert.ok(['quiz','flashcards','summary','tutor','exam','study_plan'].every(a=>actions.includes(a)));
  console.log('PASS: mobile geography layout; '+actions.length+' intercepted API calls, no uncaught browser errors');
 } finally{await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1});
