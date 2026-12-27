(() => {
 const $=id=>document.getElementById(id), reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const fine=matchMedia('(hover:hover) and (pointer:fine)');
 const ease='cubic-bezier(.16,1,.3,1)';
 const animate=(node,frames,duration)=>!reduce.matches && node?.animate?.(frames,{duration,easing:ease});
 // One pointer sample per rendered frame. Positions are ephemeral and never transmitted.
 const beam=document.createElement('div');
 beam.className='knovi-light';beam.ariaHidden='true';document.body.append(beam);
 // The two edges share the same sampled curve. Limit both lifetime and
 // arc length, so even fast gestures stay within the small SVG viewport.
 const svgNS='http://www.w3.org/2000/svg';
 const wake=document.createElementNS(svgNS,'svg');
 wake.setAttribute('viewBox','-180 -180 360 360');
 const ribbons=[-1,1].map(()=>{
   const path=document.createElementNS(svgNS,'path');
   wake.append(path);return path;
 });
 beam.append(wake);
 const samples=[];
 let tailFrame=0;
 function smooth(points){
   let d='M'+points[0];
   for(let i=1;i<points.length-1;i++){
     const [a,b]=points[i], [c,dest]=points[i+1];
     d+=' Q'+a+','+b+' '+(a+c)/2+','+(b+dest)/2;
   }
   return d+' L'+points.at(-1)+' Z';
 }
 function flow(now){
   tailFrame=0;
   const points=[],head=samples[0];
   let length=0;
   for(const p of samples){
     const u=p.x-head.x,v=p.y-head.y,prev=points.at(-1);
     if(prev)length+=Math.hypot(u-prev.u,v-prev.v);
     if(length>158||now-p.time>=260)break;
     points.push({u,v,t:Math.max(length/158,(now-p.time)/260)});
   }
   samples.length=points.length;
   if(points.length<2){
     for(const path of ribbons)path.removeAttribute('d');
     return;
   }
   ribbons.forEach((path,index)=>{
     const outer=[],inner=[],side=index?1:-1;
     points.forEach(({u,v,t},i)=>{
       const a=points[i-1]||points[i],b=points[i+1]||points[i];
       const dx=b.u-a.u,dy=b.v-a.v,n=Math.hypot(dx,dy)||1;
       const w=side*(1-t)**1.55;
       const edge=r=>[u-dy*w*r/n,v+dx*w*r/n];
       outer.push(edge(18));inner.push(edge(6));
     });
     path.setAttribute('d',smooth(outer.concat(inner.reverse())));
   });
   tailFrame=requestAnimationFrame(flow);
 }
 function sample(now){
   const p=samples[0];
   if(p&&Math.hypot(p.x-x,p.y-y)<1)return;
   if(p&&(now-p.time>200||Math.hypot(p.x-x,p.y-y)>190))samples.length=0;
   samples.unshift({x,y,time:now});
   samples.length=Math.min(samples.length,64);
   cancelAnimationFrame(tailFrame);flow(now);
 }
 const selector='.landing-demo,.landing-feature,.workspace-tool,.today-goal,.focus-box,.workspace-surface,.nav-btn,.container,.sat-card,.explore-links a,.dashboard-quick-start,#welcome-signin,.option-btn,.fc-card';
 let pending=0,x,y,active;
 function reset(){
   cancelAnimationFrame(tailFrame);tailFrame=0;samples.length=0;
   for(const path of ribbons)path.removeAttribute("d");
   cancelAnimationFrame(pending);pending=0;beam.classList.remove('lit');
   active?.removeAttribute('data-lit');active=null;
 }
 function draw(now){
   pending=0;
   const last=document.elementFromPoint(x,y);
   if(!last?.isConnected)return reset();
   const card=last.closest(selector);
   if(card!==active){active?.removeAttribute('data-lit');active=card}
   beam.style.transform='translate3d('+x+'px,'+y+'px,0)';
   beam.classList.add('lit');
   sample(now);
   if(!card)return;
   const r=card.getBoundingClientRect(),u=x-r.left,v=y-r.top;
   card.dataset.lit='';
   card.style.setProperty('--px',u+'px');card.style.setProperty('--py',v+'px');
   card.style.setProperty('--dx',String(u/Math.max(1,r.width)-.5));
   card.style.setProperty('--dy',String(v/Math.max(1,r.height)-.5));
 }
 document.addEventListener('pointermove',e=>{
   if(reduce.matches||!fine.matches||e.pointerType!=='mouse')return reset();
   x=e.clientX;y=e.clientY;
   if(!pending)pending=requestAnimationFrame(draw);
 },{passive:true});
 document.documentElement.addEventListener('pointerleave',reset);
 document.addEventListener("visibilitychange",reset);
 window.addEventListener('blur',reset);window.addEventListener('scroll',()=>{
   if(beam.classList.contains('lit')&&!pending)pending=requestAnimationFrame(draw);
 },{passive:true});
 reduce.addEventListener('change',reset);fine.addEventListener('change',reset);
 if(document.documentElement.classList.contains('estudioso-signed-out'))return;
 const nav=$('tool-nav'),side=nav.closest('.sidebar'),desktop=matchMedia('(min-width:761px)');
 const groups=[
 ['Practice & review','quiz flashcards academy academy-cards bank exam'],
 ['Study tools','summary tutor academy-sheet academy-video academy-diagrams academy-geography academy-packs'],
 ['Planner & calendar','plan academy-calendar'],
 ['Exam prep','sat scioly academy-ap']
 ];
 nav.querySelectorAll('.nav-group-label').forEach(n=>n.remove());
 document.querySelectorAll('.tab-panel[role=tabpanel]').forEach(p=>p.setAttribute('role','region'));
 nav.removeAttribute('role');nav.removeAttribute('aria-orientation');
 $('nav-analytics').querySelector('.nav-label').textContent='Progress';
 const sections=[];
 for(const [name,ids] of groups){
   const group=document.createElement('details'),summary=document.createElement('summary');
   group.className='nav-section';summary.textContent=name;group.append(summary);
   for(const id of ids.split(' '))group.append($('nav-'+id));
   nav.insertBefore(group,$('nav-analytics'));sections.push(group);
   group.addEventListener('toggle',()=>{
     if(group.open&&!compact())for(const other of sections)if(other!==group)other.open=false;
   });
 }
 function compact(){return desktop.matches&&side.classList.contains('collapsed')}
 function syncGroups(){
   for(const group of sections)group.open=compact()||!!group.querySelector('.active');
 }
 function syncNav(){
   for(const n of nav.querySelectorAll('.nav-btn')){
     n.removeAttribute('role');n.removeAttribute('aria-selected');
     n.tabIndex=0;n.setAttribute('aria-current',n.classList.contains('active')?'page':'false');
     n.title=n.querySelector('.nav-label').textContent.trim();
   }
 }
 syncGroups();syncNav();
 $('toggle-sidebar-btn').addEventListener('click',syncGroups);desktop.addEventListener('change',syncGroups);
 nav.addEventListener('click',e=>{
   const n=e.target.closest('.nav-btn');if(!n||n.hidden)return;
   syncGroups();syncNav();
   animate(n,[{backgroundColor:'#406658',color:'#fff'},{backgroundColor:'#ccf66e',color:'#103d32'}],200);
 });
 const grid=document.querySelector('.workspace-tool-grid'),tools=[...grid.children];
 const more=document.createElement('button');more.type='button';more.className='secondary-btn tools-more';
 grid.id='study-directory';more.setAttribute('aria-controls',grid.id);
 $('tool-shelf-heading').textContent='Quick study tools';
 grid.before(more);
 function expand(open){
   tools.slice(3).forEach(n=>n.hidden=!open);
   more.textContent=open?'Show fewer tools ↑':'All study tools ↓';more.setAttribute('aria-expanded',String(open));
   if(open)animate(grid,[{opacity:.55,translate:'0 8px'},{opacity:1,translate:'0 0'}],220);
 }
 expand(false);more.onclick=()=>expand(more.getAttribute('aria-expanded')!=='true');
 const dial=document.querySelector('.focus-dial');
 new MutationObserver(()=>animate($('clock-mode'),[{opacity:0,translate:'0 5px'},{opacity:1,translate:'0 0'}],200)).observe(dial,{attributes:true,attributeFilter:['data-mode'],attributeOldValue:true});
 const settings=document.querySelector('.focus-box details');
 settings.querySelector('summary').addEventListener('click',e=>{
   if(reduce.matches)return;
   e.preventDefault();
   const expanding=!settings.open,content=settings.querySelector('.today-line');
   if(settings.dataset.busy)return;
   settings.dataset.busy='1';settings.open=true;
   const frames=[{height:'0px',opacity:0},{height:content.scrollHeight+'px',opacity:1}];
   const a=animate(content,expanding?frames:frames.reverse(),240);
   a.finished.finally(()=>{settings.open=expanding;delete settings.dataset.busy});
 });
 const add=$('add-exam'),form=$('exam-form');
 add.setAttribute('aria-controls',form.id);add.setAttribute('aria-expanded','false');
 const updateForm=()=>{add.setAttribute('aria-expanded',String(!form.hidden));add.textContent=form.hidden?'+ Add exam':'Cancel'};
 new MutationObserver(()=>{updateForm();if(form.hidden)add.focus();else animate(form,[{opacity:0,translate:'0 -10px'},{opacity:1,translate:'0 0'}],220)}).observe(form,{attributes:true,attributeFilter:['hidden']});
 add.addEventListener('click',e=>{
   if(form.hidden||reduce.matches)return;
   e.stopImmediatePropagation();
   animate(form,[{opacity:1},{opacity:0,translate:'0 -8px'}],160).finished.then(()=>form.hidden=true);
 },true);
 form.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();add.click()}});
})();
