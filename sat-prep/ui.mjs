import {BANK,BY_ID,DOMAINS,LABELS,FORMATS,buildDrill,buildModule,grade,nextModule,metrics,recommendedDomains,studyPlan,present,correct,shuffle} from './engine.mjs';
import {GUIDE,FORMULAS} from './guide.mjs';
import {calculate} from './calculator.mjs';

const root=document.getElementById('sat-prep-root');
if(root)setup(root);
function setup(root){
 const key=window.estudiosoStorageKey?.('knovi.satprep.v1');
 const pro=()=>["pro","unlimited"].includes(window.knoviVerifiedTier?.());
 const plus=()=>["plus","pro","unlimited"].includes(window.knoviVerifiedTier?.());
 const owns=()=>key&&key===window.estudiosoStorageKey?.('knovi.satprep.v1');
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const defaults=()=>({exam:'SAT',attempts:{},bookmarks:[],history:[],active:null,examDate:'',minutes:25});
 let data=defaults(),page='home',tool='',storageError=false,review=null,guideDomain='Algebra',calcInput='',calcResult='';
 try{if(owns()){let old=JSON.parse(localStorage.getItem(key)||'null');if(old&&old.version===1){data={...defaults(),...old};if(!['SAT','PSAT'].includes(data.exam))data.exam='SAT';if(!data.attempts||typeof data.attempts!=='object')data.attempts={};if(!Array.isArray(data.bookmarks))data.bookmarks=[];if(!Array.isArray(data.history))data.history=[];if(data.active&&(!Array.isArray(data.active.items)||!data.active.items.length||data.active.items.some(x=>!BY_ID[x.id])||!Array.isArray(data.active.results)))data.active=null;}}}catch{storageError=true;}
 function save(){if(!owns())return;try{localStorage.setItem(key,JSON.stringify({...data,version:1}));storageError=false;}catch{storageError=true;}}
 const button=(name,action,kind='secondary',extra='')=>`<button type="button" class="sat-btn sat-${kind}" data-action="${esc(action)}" ${extra}>${esc(name)}</button>`;
 const pill=x=>`<span class="sat-pill">${esc(x)}</span>`;
 const secOf=domain=>Object.keys(DOMAINS).find(s=>DOMAINS[s].includes(domain));
 const prog=(p)=>`<div class="sat-meter"><span style="width:${Math.max(0,Math.min(100,p||0))}%"></span></div>`;
 const percent=(a,b)=>b?Math.round(a*100/b):0;
 const dateLabel=d=>new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric'});
 const timerLabel=ms=>{const seconds=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');};
 function shell(body){
   if(!owns()){root.textContent='Sign in to use SAT / PSAT Prep.';return;}
   root.innerHTML=`<div class="sat-shell">${body}${storageError?'<p class="sat-note" role="alert">Progress could not be saved on this device.</p>':''}</div>`;
 }
 const header=(title,subtitle)=>`<header class="sat-header"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="sat-segment" aria-label="Choose test">${['SAT','PSAT'].map(x=>`<button type="button" data-action="exam:${x}" aria-pressed="${data.exam===x}">${x}</button>`).join('')}</div></header>`;
 const tabs=()=>`<nav class="sat-tabs" aria-label="Prep workspace">${[['home','Overview'],['practice','Practice'],['guide','Skill lessons'],['progress','Progress'],['review','Mistakes & saved']].map(([id,label])=>`<button type="button" class="${page===id?'active':''}" data-action="page:${id}" aria-current="${page===id?'page':'false'}">${label}</button>`).join('')}</nav>`;
 function activeCard(){
 return data.active?`<div class="sat-resume"><div><strong>${esc(data.active.exam)} ${esc(data.active.kind==='full'?'full practice test':data.active.kind==='module'?'timed module':'practice session')}</strong><p>${data.active.stage==='questions'?`Question ${data.active.index+1} of ${data.active.items.length}`:'Ready to continue'} · Saved on this device</p></div><div>${button('Resume','resume','primary')} ${button('Discard','discard')}</div></div>`:'';
 }
 function home(){
 const m=metrics(data.attempts), rec=recommendedDomains(data.attempts)[0], last=data.history[0];
 shell(header('SAT / PSAT Prep','Build test-ready skills with independent, original practice.')+tabs()+activeCard()+`
 <section class="sat-hero"><div><span class="sat-kicker">YOUR TEST PREP WORKSPACE</span><h2>Practice with a purpose.</h2><p>Learn each skill, build accuracy, and rehearse the digital test under realistic time limits.</p><div class="sat-actions">${button(pro()?'Start full practice test':'Full practice test · Pro','full','primary',pro()?'':'disabled')}${button('Quick diagnostic','diagnostic')}</div><small>98 questions · 134 minutes · optional 10-minute break</small></div><div class="sat-hero-aside"><span>YOUR ACCURACY</span><strong>${m.accuracy===null?'—':m.accuracy+'%'}</strong>${prog(m.accuracy)}<p>${m.total?m.total+' graded answers':'Complete a practice session to establish a baseline.'}</p></div></section>
 <div class="sat-stat-grid"><div class="sat-card"><small>Original question bank</small><strong>${BANK.length}</strong><p>${BANK.filter(q=>q.section==="reading").length} Reading & Writing · ${BANK.filter(q=>q.section==="math").length} Math questions</p></div><div class="sat-card"><small>Practice sessions</small><strong>${data.history.length}</strong><p>${last?'Last: '+dateLabel(last.date):'No completed practice yet'}</p></div><div class="sat-card"><small>Needs attention</small><strong class="sat-stat-text">${esc(rec)}</strong><p>${m.total?'Based on your practice history':'Start with a quick diagnostic'}</p></div></div>
 <div class="sat-two"><section class="sat-card"><h3>Practice by section</h3><div class="sat-section-link"><div><strong>Reading & Writing</strong><p>4 domains · 27 questions per timed module</p></div>${button('Practice','section:reading')}</div><div class="sat-section-link"><div><strong>Math</strong><p>4 domains · multiple choice and numeric responses</p></div>${button('Practice','section:math')}</div></section>
 <section class="sat-card"><h3>Plan your preparation</h3><label class="sat-label">Test date<input id="sat-date" type="date" value="${esc(data.examDate)}"></label><label class="sat-label">Study time per day<select id="sat-minutes">${[15,25,40,60].map(n=>`<option value="${n}" ${data.minutes===n?'selected':''}>${n} minutes</option>`).join('')}</select></label>${button('Generate study plan','plan','primary')}</section></div>
 <div class="sat-disclaimer">Independent practice inspired by the published test format. Progress and unfinished sessions are saved in this browser only. Not affiliated with College Board; raw accuracy is not an official SAT or PSAT score. <a href="https://satsuite.collegeboard.org/practice" target="_blank" rel="noopener noreferrer">Official practice resources</a>.</div>`);
 }
 function practice(section='both'){
 shell(header('Practice','Choose your target, or rehearse a complete digital test module.')+tabs()+activeCard()+`
 <div class="sat-two"><section class="sat-card"><h3>Targeted skill drill</h3><p>Untimed practice with immediate feedback and worked explanations.</p>
 <label class="sat-label">Section<select id="sat-section"><option value="both" ${section==='both'?'selected':''}>Both sections</option><option value="reading" ${section==='reading'?'selected':''}>Reading & Writing</option><option value="math" ${section==='math'?'selected':''}>Math</option></select></label>
 <label class="sat-label">Skill domain<select id="sat-domain"><option value="all">All domains</option>${Object.entries(DOMAINS).filter(([s])=>section==='both'||s===section).flatMap(([,ds])=>ds).map(d=>`<option>${esc(d)}</option>`).join('')}</select></label>
 <div class="sat-two sat-small-gap"><label class="sat-label">Difficulty<select id="sat-difficulty"><option value="mixed">Mixed</option><option value="easy">Foundational</option><option value="medium">Intermediate</option><option value="hard">Challenging</option></select></label><label class="sat-label">Questions<select id="sat-count"><option>5</option><option selected>10</option><option>15</option><option>20</option></select></label></div>
 ${button('Start skill drill','drill','primary')}</section>
 <section class="sat-card"><h3>Timed practice</h3><p>Train your pacing. Answers and detailed review appear when you finish.</p><div class="sat-section-link"><div><strong>Reading & Writing module</strong><p>27 questions · 32 minutes</p></div>${button(plus()?'Start':'Plus','module:reading','secondary',plus()?'':'disabled')}</div><div class="sat-section-link"><div><strong>Math module</strong><p>22 questions · 35 minutes</p></div>${button(plus()?'Start':'Plus','module:math','secondary',plus()?'':'disabled')}</div><div class="sat-section-link"><div><strong>Full digital practice</strong><p>4 modules · adaptive-style difficulty · 98 questions</p></div>${button(pro()?'Start':'Pro','full','secondary',pro()?'':'disabled')}</div><div class="sat-section-link"><div><strong>Quick diagnostic</strong><p>16 mixed questions · check all eight domains</p></div>${button('Start','diagnostic')}</div></section></div>`);
 }
 function guides(){
 const g=GUIDE[guideDomain];
 shell(header('Skill lessons','Learn a strategy, then apply it to the matching questions.')+tabs()+`<div class="sat-guide"><aside class="sat-card sat-guide-menu">${Object.entries(DOMAINS).map(([section,ds])=>`<small>${LABELS[section]}</small>${ds.map(d=>`<button class="${d===guideDomain?'active':''}" data-action="guide:${esc(d)}" type="button">${esc(d)}</button>`).join('')}`).join('')}</aside><article class="sat-card sat-lesson"><span class="sat-kicker">${LABELS[secOf(guideDomain)]}</span><h2>${esc(guideDomain)}</h2><p>${esc(g.intro)}</p><h3>Skills to master</h3><ul>${g.skills.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><h3>Method</h3><ol>${g.method.map(x=>`<li>${esc(x)}</li>`).join('')}</ol><div class="sat-example"><strong>Worked example</strong><p>${esc(g.example)}</p></div><div class="sat-tip"><strong>Common trap</strong><p>${esc(g.trap)}</p></div>${button('Practice this domain','domain:'+guideDomain,'primary')}</article></div>`);
 }
 function progress(){
 const m=metrics(data.attempts);
 shell(header('Your progress','Raw accuracy and skill-level trends from your completed sessions.')+tabs()+`
 <div class="sat-stat-grid"><div class="sat-card"><small>Accuracy</small><strong>${m.accuracy===null?'—':m.accuracy+'%'}</strong></div><div class="sat-card"><small>Answers graded</small><strong>${m.total}</strong></div><div class="sat-card"><small>Correct answers</small><strong>${m.hits}</strong></div></div>
 <div class="sat-two">${Object.entries(DOMAINS).map(([s,ds])=>`<section class="sat-card"><h3>${LABELS[s]}</h3>${ds.map(d=>{const p=m.byDomain[d];return `<div class="sat-domain-row"><div><span>${esc(d)}</span><strong>${p.accuracy===null?'Not practiced':p.accuracy+'%'}</strong></div>${prog(p.accuracy)}<small>${p.attempted} graded answers</small>${button('Practice','domain:'+d)}</div>`;}).join('')}</section>`).join('')}</div>
 <section class="sat-card"><h3>Skill breakdown</h3>${m.skills.length?`<div class="sat-scroll"><table class="sat-table"><thead><tr><th>Skill</th><th>Domain</th><th>Accuracy</th><th>Questions</th></tr></thead><tbody>${m.skills.sort((a,b)=>a.accuracy-b.accuracy).map(x=>`<tr><td>${esc(x.skill)}</td><td>${esc(x.domain)}</td><td>${x.accuracy}%</td><td>${x.attempted}</td></tr>`).join('')}</tbody></table></div>`:'<p>Complete your first practice session to see individual skills here.</p>'}</section>
 <section class="sat-card"><h3>Recent sessions</h3>${data.history.length?data.history.slice(0,15).map(h=>`<div class="sat-section-link"><div><strong>${esc(h.exam)} · ${esc(h.title)}</strong><p>${dateLabel(h.date)} · ${h.correct}/${h.total} correct</p></div><strong>${percent(h.correct,h.total)}%</strong>${button('Review','history:'+h.id)}</div>`).join(''):'<p>No completed sessions.</p>'}</section>`);
 }
 function mistakeList(){
 const missed=Object.entries(data.attempts).filter(([id,a])=>BY_ID[id]&&!a.lastCorrect).map(([id])=>id),saved=data.bookmarks.filter(id=>BY_ID[id]);
 const one=(id)=>{let q=BY_ID[id];return `<article class="sat-section-link"><div><strong>${esc(q.skill)}</strong><p>${esc(q.prompt.slice(0,150))}${q.prompt.length>150?'…':''}</p><small>${esc(q.domain)}</small></div>${button('Review','single:'+id)}</article>`;};
 shell(header('Mistakes & saved questions','Revisit your most recent misses and the questions you flagged.')+tabs()+`<div class="sat-two"><section class="sat-card"><h3>Needs review (${missed.length})</h3>${missed.length?button('Retry missed questions','retry-missed','primary')+missed.slice(0,30).map(one).join(''):'<p>Nothing to review yet. Incorrect answers from completed practice appear here.</p>'}</section><section class="sat-card"><h3>Saved questions (${saved.length})</h3>${saved.length?button('Practice saved questions','retry-saved','primary')+saved.slice(0,30).map(one).join(''):'<p>Bookmark any question to return to it later.</p>'}</section></div>`);
 }
 function planPage(){
 const days=studyPlan(data.attempts,data.examDate,data.minutes);
 shell(header('Your study plan','A flexible day-by-day schedule based on your current practice history.')+tabs()+`<div class="sat-card"><h3>${esc(data.exam)} · ${data.minutes} minutes per day</h3><p>Focus on weaker domains first; this plan covers up to the next 14 days. Regenerate it as your results change.</p>${days.map(day=>`<div class="sat-plan-row"><strong>${esc(day.date)}</strong><div><b>${esc(day.title)}</b><p>${esc(day.details)}</p></div>${button('Study','domain:'+day.domain)}</div>`).join('')}</div>`);
 }
 function renderPage(){if(page==='home')home();else if(page==='practice')practice();else if(page==='guide')guides();else if(page==='progress')progress();else if(page==='review')mistakeList();else if(page==='plan')planPage();else if(page==='session')session();else if(page==='results')results();}
 function create(kind,items,section=null,minutes=0){
 if(data.active){if(!confirm('Discard your unfinished prep session and start a new one?'))return;}
 if(!items.length){alert('No questions match this selection. Try another difficulty or domain.');return;}
 data.active={id:crypto.randomUUID(),exam:data.exam,kind,section,items,index:0,answers:{},checked:{},flagged:[],results:[],seen:items.map(q=>q.id),stage:'questions',started:Date.now(),deadline:minutes?Date.now()+minutes*60000:null,title:kind==='full'?'Full practice test':kind==='module'?LABELS[section]+' module':kind==='diagnostic'?'Quick diagnostic':'Skill drill'};
 tool='';page='session';save();session();
 }
 function startFull(){const module=nextModule(data.exam,[],[]);create('full',module.items,module.section,FORMATS[module.section].minutes);}
 function startDrill(domain=null){
 const section=domain?secOf(domain):root.querySelector('#sat-section')?.value||'both';const d=domain||root.querySelector('#sat-domain')?.value||'all';const difficulty=domain?'mixed':root.querySelector('#sat-difficulty')?.value||'mixed',count=Number(root.querySelector('#sat-count')?.value)||10;
 create('drill',buildDrill({section,domain:d,difficulty,count,skip:Object.keys(data.attempts),exam:data.exam}),section);
 }
 function startDiagnostic(){const ds=Object.values(DOMAINS).flat();const items=shuffle(ds.flatMap(domain=>buildDrill({section:secOf(domain),domain,count:2,skip:Object.keys(data.attempts),exam:data.exam})));create('diagnostic',items);}
 function finishModule(force=false){
 const a=data.active;if(!a||a.stage!=='questions')return;
 if(!force&&a.items.some(x=>!String(a.answers[x.id]??'').trim())&&!confirm('Some questions are unanswered. Submit this session anyway?'))return;
 const score=grade(a.items,a.answers);a.results.push({...score,section:a.section});a.deadline=null;
 if(a.kind==='full'&&a.results.length<4){
   a.stage=a.results.length===2?'break':'between';if(a.stage==='break')a.deadline=Date.now()+600000;
   save();session();return;
 }
 const rows=a.results.flatMap(x=>x.rows);
 for(const r of rows){const old=data.attempts[r.id]||{attempts:0,correct:0};data.attempts[r.id]={attempts:old.attempts+1,correct:old.correct+(r.correct?1:0),lastCorrect:r.correct,lastAnswer:r.answer,date:Date.now()};}
 const h={id:a.id,exam:a.exam,title:a.title,date:Date.now(),total:rows.length,correct:rows.filter(x=>x.correct).length,rows,modules:a.results.map(x=>({section:x.section,correct:x.correct,total:x.total}))};
 data.history.unshift(h);data.history=data.history.slice(0,35);data.active=null;review=h;page='results';save();results();
 }
 function advanceModule(){
 const a=data.active;if(!a||!['between','break'].includes(a.stage))return;
 const m=nextModule(a.exam,a.results,a.seen);if(!m)return;
 a.items=m.items;a.seen.push(...m.items.map(q=>q.id));a.section=m.section;a.index=0;a.answers={};a.checked={};a.flagged=[];a.stage='questions';a.deadline=Date.now()+FORMATS[m.section].minutes*60000;tool='';save();session();
 }
 function explanation(q,r){return `<div class="sat-explain ${r.correct?'good':'bad'}"><strong>${r.correct?'Correct':'Review this question'}</strong><p><b>Correct answer:</b> ${esc(q.answer)}</p><p>${esc(q.explanation)}</p><small>${esc(q.domain)} · ${esc(q.skill)}</small></div>`;}
 function toolPanel(q){
 if(!tool||q.section!=='math')return '';
 if(tool==='formulas')return `<aside class="sat-card sat-tool"><h3>Math reference</h3>${FORMULAS.map(([n,txt])=>`<p><strong>${esc(n)}</strong><br>${esc(txt)}</p>`).join('')}</aside>`;
 return `<aside class="sat-card sat-tool"><h3>Scientific calculator</h3><p>Use +, −, ×, ÷, ^, sqrt(), sin(), cos(), tan(), pi. Angles in degrees.</p><label class="sat-label">Expression<input id="sat-calc" value="${esc(calcInput)}" placeholder="sqrt(25) + 2^3" autocomplete="off"></label>${button('Calculate','calculate','primary')}<output id="sat-calc-result" class="sat-calc-output">${esc(calcResult)}</output></aside>`;
 }
 function session(){
 const a=data.active;if(!a){page='home';return home();}
 if(a.stage!=='questions'){
 const isBreak=a.stage==='break';
 shell(`<div class="sat-exam-top"><h2>${isBreak?'Take a break':'Module complete'}</h2>${button('Back to overview','page:home')}</div><section class="sat-card sat-between"><h3>${a.results.length} of 4 modules complete</h3>${prog(25*a.results.length)}<p>${isBreak?'A 10-minute break separates Reading & Writing and Math. You can begin Math earlier if you prefer.':'Your next module uses adaptive-style difficulty based on the previous module within the same section. Answers will be available after the full test.'}</p>${isBreak?'<div id="sat-timer" class="sat-break-timer">'+timerLabel(a.deadline-Date.now())+'</div>':''}${button(isBreak?'Begin Math':'Begin next module','continue','primary')}</section>`);return;
 }
 const item=a.items[a.index],q=BY_ID[item.id],val=a.answers[item.id]??'',checked=a.checked[item.id]===true,timed=!!a.deadline;
 const count=a.items.filter(x=>String(a.answers[x.id]??'').trim()).length;
 shell(`<div class="sat-exam-top"><div><small>${esc(a.exam)} · ${esc(a.kind==='full'?'Module '+(a.results.length+1)+' of 4':a.title)}</small><h2>${LABELS[q.section]}</h2></div><div class="sat-timer-wrap">${timed?`<span class="sat-timer-label">TIME REMAINING</span><strong id="sat-timer">${timerLabel(a.deadline-Date.now())}</strong>`:pill('Untimed')}${button('Exit to overview','page:home')}</div></div>
 <div class="sat-progress-line"><div>${prog(percent(count,a.items.length))}<small>${count} answered · ${a.items.length} total</small></div><small>${esc(q.domain)} · ${esc(q.difficulty)}</small></div>
 <div class="sat-question-layout"><article class="sat-card sat-question"><div class="sat-question-header"><strong>Question ${a.index+1} of ${a.items.length}</strong><div>${button(a.flagged.includes(q.id)?'Unflag':'Flag for review','flag')}${button(data.bookmarks.includes(q.id)?'Saved ✓':'Save question','bookmark')}</div></div>
 ${q.passage?`<blockquote class="sat-passage">${esc(q.passage)}</blockquote>`:''}<h3>${esc(q.prompt)}</h3>
 ${q.type==='choice'?`<div class="sat-options" role="group" aria-label="Answer choices">${item.options.map((v,i)=>`<button type="button" class="sat-option ${val===v?'chosen':''} ${checked&&v===q.answer?'right':''} ${checked&&val===v&&v!==q.answer?'wrong':''}" data-action="option:${i}" aria-pressed="${val===v}" ${checked?'disabled':''}><span>${'ABCD'[i]}</span><b>${esc(v)}</b></button>`).join('')}</div>`:`<label class="sat-label">Your answer<input id="sat-answer" value="${esc(val)}" autocomplete="off" maxlength="40" placeholder="Enter a number, decimal or fraction" ${checked?'disabled':''}></label><small>Use a number or fraction, such as 0.75 or 3/4. Do not include units.</small>`}
 ${a.kind==='drill'&&!checked?button('Check answer','check','primary'):''}${checked?explanation(q,{correct:correct(q,val)}):''}
 <div class="sat-question-footer">${button('Previous','previous','secondary',a.index===0?'disabled':'')}${a.index===a.items.length-1?button('Submit practice','submit','primary'):button('Next','next','primary')}</div></article>
 <aside class="sat-card sat-navigator"><h3>Question navigator</h3><div class="sat-nav-grid">${a.items.map((x,i)=>`<button type="button" class="${i===a.index?'current':''} ${String(a.answers[x.id]??'').trim()?'answered':''} ${a.flagged.includes(x.id)?'flagged':''}" data-action="jump:${i}" aria-label="Question ${i+1}${a.flagged.includes(x.id)?', flagged':''}">${i+1}</button>`).join('')}</div><p><small>Filled = answered · dot = flagged</small></p>${q.section==='math'?button('Formula sheet','tool:formulas')+button('Calculator','tool:calculator'):''}${button('Submit module','submit','primary')}</aside></div>${toolPanel(q)}`);
 }
 function results(){
 if(!review){page='progress';return progress();}
 const h=review, domains=Object.values(DOMAINS).flat().map(d=>({d,rs:h.rows.filter(r=>r.domain===d)})).filter(x=>x.rs.length);
 shell(header('Practice results','Review the reasoning behind every answer, and focus your next session.')+tabs()+`<div class="sat-hero sat-result-hero"><div><span class="sat-kicker">${esc(h.exam)} · ${esc(h.title)}</span><h2>${h.correct} / ${h.total} correct</h2><p>${h.rows.filter(r=>r.answered).length} answered · ${h.total-h.rows.filter(r=>r.answered).length} unanswered</p>${button('Review misses','misses-only','primary')} ${button('All answers','all-answers')}</div><div class="sat-hero-aside"><span>RAW ACCURACY</span><strong>${percent(h.correct,h.total)}%</strong>${prog(percent(h.correct,h.total))}<p>Not an official scaled score</p></div></div>
 <div class="sat-two">${domains.map(({d,rs})=>`<div class="sat-card"><strong>${esc(d)}</strong><p>${rs.filter(r=>r.correct).length}/${rs.length} correct</p>${prog(percent(rs.filter(r=>r.correct).length,rs.length))}${button('Target this skill','domain:'+d)}</div>`).join('')}</div>
 <section class="sat-card"><h3>Answer review</h3><div id="sat-results-list">${reviewRows(h.rows)}</div></section>`);
 }
 function reviewRows(rows){return rows.length?rows.map((r,i)=>{const q=BY_ID[r.id];if(!q)return '';return `<details class="sat-answer-review" ${!r.correct?'open':''}><summary><span class="${r.correct?'sat-correct':'sat-incorrect'}">${r.correct?'Correct':r.answered?'Incorrect':'Unanswered'}</span> · ${esc(q.skill)}</summary>${q.passage?`<p class="sat-passage">${esc(q.passage)}</p>`:''}<h4>${esc(q.prompt)}</h4><p><b>Your answer:</b> ${esc(r.answer||'Not answered')}</p>${explanation(q,r)}${button(data.bookmarks.includes(q.id)?'Saved ✓':'Save question','bookmark:'+q.id)}</details>`;}).join(''):'<p>No questions in this filter.</p>';}
 function reRender(){if(page==='session')session();else renderPage();}
 function toggleBookmark(id){data.bookmarks=data.bookmarks.includes(id)?data.bookmarks.filter(x=>x!==id):[...data.bookmarks,id];save();reRender();}
 root.addEventListener('change',e=>{
  if(e.target.id==='sat-section'){const select=root.querySelector('#sat-domain');const s=e.target.value;select.innerHTML='<option value="all">All domains</option>'+Object.entries(DOMAINS).filter(([k])=>s==='both'||k===s).flatMap(([,d])=>d).map(d=>`<option>${esc(d)}</option>`).join('');}
  if(e.target.id==='sat-date'){data.examDate=e.target.value;save();}
  if(e.target.id==='sat-minutes'){data.minutes=Number(e.target.value);save();}
 });
 root.addEventListener('input',e=>{
  if(!owns())return;
  if(e.target.id==='sat-answer'&&data.active?.stage==='questions'){const a=data.active,id=a.items[a.index].id;if(!a.checked[id]){a.answers[id]=e.target.value.slice(0,40);save();const n=a.items.filter(x=>String(a.answers[x.id]??'').trim()).length;root.querySelector('.sat-progress-line .sat-meter span').style.width=percent(n,a.items.length)+'%';root.querySelector('.sat-progress-line small').textContent=n+' answered · '+a.items.length+' total';root.querySelector('.sat-nav-grid .current')?.classList.toggle('answered',!!e.target.value.trim());}}
  if(e.target.id==='sat-calc')calcInput=e.target.value;
 });
 root.addEventListener('click',e=>{
  const b=e.target.closest('button[data-action]');if(!b||b.disabled||!owns())return;
  const action=b.dataset.action,[k,...rest]=action.split(':'),v=rest.join(':');const a=data.active;
  if(k==='page'){page=v;renderPage();return;}
  if(k==='exam'){data.exam=v;save();renderPage();return;}
  if(k==='section'){page='practice';practice(v);return;}
  if(k==='guide'){guideDomain=v;guides();return;}
  if(k==='domain'){startDrill(v);return;}
  if(k==='drill'){startDrill();return;}
  if(k==='diagnostic'){startDiagnostic();return;}
  if(k==='full'){if(pro())startFull();return;}
  if(k==='module'){if(!plus())return;create('module',buildModule(v,[], 'mixed',data.exam),v,FORMATS[v].minutes);return;}
  if(k==='plan'){if(!data.examDate||Date.parse(data.examDate+'T23:59:59')<Date.now()){alert('Choose a future test date first.');return;}page='plan';planPage();return;}
  if(k==='resume'){page='session';session();return;}
  if(k==='discard'){if(confirm('Discard this unfinished session?')){data.active=null;save();renderPage();}return;}
  if(k==='continue'){advanceModule();return;}
  if(k==='history'){review=data.history.find(h=>h.id===v);page='results';results();return;}
  if(k==='single'){let q=BY_ID[v];if(!q)return;const r=data.attempts[v];review={exam:data.exam,title:'Saved question',total:1,correct:r?.lastCorrect?1:0,rows:[{id:v,domain:q.domain,answer:r?.lastAnswer||'',correct:!!r?.lastCorrect,answered:!!r?.lastAnswer}]};page='results';results();return;}
  if(k==='retry-missed'||k==='retry-saved'){const ids=k==='retry-saved'?data.bookmarks:Object.keys(data.attempts).filter(id=>!data.attempts[id].lastCorrect);create('drill',shuffle(ids.filter(id=>BY_ID[id])).slice(0,25).map(id=>present(BY_ID[id])));return;}
  if(k==='misses-only'||k==='all-answers'){root.querySelector('#sat-results-list').innerHTML=reviewRows(k==='misses-only'?review.rows.filter(r=>!r.correct):review.rows);return;}
  if(k==='bookmark'&&v){toggleBookmark(v);return;}
  if(!a||a.stage!=='questions')return;
  const item=a.items[a.index],id=item.id,q=BY_ID[id];
  if(k==='option'&&!a.checked[id]){const choice=item.options[Number(v)];if(choice!==undefined){a.answers[id]=choice;save();session();}return;}
  if(k==='check'){if(!String(a.answers[id]??'').trim()){alert('Enter or select an answer first.');return;}a.checked[id]=true;save();session();return;}
  if(k==='bookmark'){toggleBookmark(id);return;}
  if(k==='flag'){a.flagged=a.flagged.includes(id)?a.flagged.filter(x=>x!==id):[...a.flagged,id];save();session();return;}
  if(k==='tool'){tool=tool===v?'':v;session();return;}
  if(k==='calculate'){try{calcResult=calculate(calcInput);}catch(err){calcResult=err.message;}root.querySelector('#sat-calc-result').textContent=calcResult;return;}
  if(k==='submit'){finishModule();return;}
  if(k==='next'||k==='previous'||k==='jump'){const i=k==='next'?a.index+1:k==='previous'?a.index-1:Number(v);if(Number.isInteger(i)&&i>=0&&i<a.items.length){a.index=i;save();session();root.querySelector('.sat-question h3')?.focus?.();}return;}
 });
 const tick=()=>{if(!owns())return;const a=data.active;if(!a?.deadline)return;const left=a.deadline-Date.now();if(left<=0){if(a.stage==='break'){if(page==='session')advanceModule();else{a.deadline=null;save();}}else if(a.stage==='questions'){const was=page;finishModule(true);if(!root.closest('.tab-panel')?.classList.contains('active'))page=was;}return;}const el=root.querySelector('#sat-timer');if(el&&page==='session'){el.textContent=timerLabel(left);el.classList.toggle('urgent',left<60000);}};
 setInterval(tick,250);
 document.getElementById('nav-sat')?.addEventListener('click',()=>{if(!owns()){root.textContent="Sign in to use SAT / PSAT Prep.";return;}renderPage();tick();});
 if(owns())home();
}
