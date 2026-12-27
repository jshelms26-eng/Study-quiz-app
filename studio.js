(() => {
 const $=id=>document.getElementById(id), reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const fine=matchMedia('(hover:hover) and (pointer:fine)');
 const ease='cubic-bezier(.16,1,.3,1)';
 const animate=(node,frames,duration)=>!reduce.matches && node?.animate?.(frames,{duration,easing:ease});
 // One pointer sample per rendered frame. Positions are ephemeral and never transmitted.
 const beam=document.createElement('div');
 beam.className='knovi-light';beam.ariaHidden='true';document.body.append(beam);
 // A small, device-pixel-aware canvas follows the pointer. Its dot grid
 // is anchored to viewport coordinates and bends around the pointer.
 const texture=document.createElement('canvas');
 texture.width=texture.height=360*Math.min(devicePixelRatio||1,2);
 beam.append(texture);
 const ctx=texture.getContext('2d');
 const stamp=document.createElement('canvas');
 stamp.width=stamp.height=96;
 const ink=stamp.getContext('2d');
 if(ink){
   const g=ink.createRadialGradient(48,48,0,48,48,48);
   g.addColorStop(0,'#27d6a6');g.addColorStop(.35,'#27d6a680');
   g.addColorStop(.7,'#27d6a61c');g.addColorStop(1,'#27d6a600');
   ink.fillStyle=g;ink.fillRect(0,0,96,96);
 }
 const samples=[],size=360,center=size/2,spacing=10;
 const clamp=v=>Math.max(0,Math.min(1,v));
 const easeInOut=v=>v*v*(3-2*v);
 let tailFrame=0;
 const contrast=matchMedia('(forced-colors: active)');
 function clearTexture(){
   cancelAnimationFrame(tailFrame);tailFrame=0;samples.length=0;
   if(ctx){ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,texture.width,texture.height)}
   texture.dataset.flow='idle';
 }
 function flow(now){
   tailFrame=0;
   if(reduce.matches||contrast.matches||!fine.matches)return reset();
   if(!ctx||!samples.length)return;
   const head=samples[0],trail=[];
   let length=0,previous=head;
   for(const p of samples){
     length+=Math.hypot(p.x-previous.x,p.y-previous.y);previous=p;
     if(length>125||now-p.time>320)break;
     if(p!==head){
       const life=(1-clamp((now-p.time)/320))*(1-clamp(length/125));
       if(life>.015)trail.push({x:p.x-head.x,y:p.y-head.y,life});
     }
   }
   // Keep the head for the static field, even after the tail expires.
   if(!trail.length)samples.length=1;
   const scale=texture.width/size;
   ctx.setTransform(scale,0,0,scale,0,0);
   ctx.clearRect(0,0,size,size);ctx.save();ctx.translate(center,center);
   if(ink)for(let i=trail.length-1;i>=0;i-=2){
     const p=trail[i],r=30+20*p.life;
     ctx.globalAlpha=.16*p.life;
     ctx.drawImage(stamp,p.x-r,p.y-r,r*2,r*2);
   }
   // Screen-aligned points grow near the light, and gently flow around
   // its centre. Use both teal and mint for visibility on mixed surfaces.
   const sx=-(head.x%spacing),sy=-(head.y%spacing);
   const wake=trail.filter((_,i)=>i%3===0);
   for(let gy=sy-160;gy<=165;gy+=spacing)for(let gx=sx-160;gx<=165;gx+=spacing){
     const d=Math.hypot(gx,gy),inner=easeInOut(clamp((d-8)/14));
     if(!inner)continue;
     const bloom=easeInOut(clamp(1-d/107));
     let tail=0;
     for(const p of wake){
       const dist=Math.hypot(gx-p.x,gy-p.y);
       tail=Math.max(tail,easeInOut(clamp(1-dist/48))*p.life);
     }
     const intensity=Math.min(1,bloom+tail*.82)*inner;
     if(intensity<.035)continue;
     const pull=8*easeInOut(clamp(1-d/66))*inner;
     const px=gx+(gx-gy*.48)/Math.max(d,1)*pull;
     const py=gy+(gy+gx*.48)/Math.max(d,1)*pull;
     const radius=.57+intensity*.94;
     ctx.globalAlpha=.49*intensity;ctx.fillStyle='#087e6c';
     ctx.beginPath();ctx.arc(px,py,radius,0,Math.PI*2);ctx.fill();
     ctx.globalAlpha=.66*intensity;ctx.fillStyle='#a0f5d3';
     ctx.beginPath();ctx.arc(px+.23,py-.23,radius*.53,0,Math.PI*2);ctx.fill();
   }
   ctx.restore();ctx.globalAlpha=1;
   texture.dataset.flow=trail.length?'moving':'idle';
   if(trail.length)tailFrame=requestAnimationFrame(flow);
 }
 function sample(now){
   const p=samples[0];
   if(p&&Math.hypot(p.x-x,p.y-y)<1)return;
   if(p&&(now-p.time>320||Math.hypot(p.x-x,p.y-y)>160))samples.length=0;
   samples.unshift({x,y,time:now});
   samples.length=Math.min(samples.length,32);
   cancelAnimationFrame(tailFrame);flow(now);
 }
 const overview=$('dashboard-tab'),workspace=overview?.closest('.main-content');
 let overviewWaves=null;
 // Draw the contours themselves, so a pointer sweep bends the field rather
 // than sliding a flat image. Static line art remains the no-motion fallback.
 function setupOverviewWaves(){
   const hero=overview.querySelector('.overview-hero-art');
   const landscape=workspace.querySelector('.overview-landscape');
   const makeStage=(parent,isHero)=>{
     const canvas=document.createElement('canvas');
     canvas.className='overview-wave-canvas'+(isHero?' overview-wave-hero':' overview-wave-field');
     canvas.setAttribute('aria-hidden','true');parent.append(canvas);
     return {canvas,ctx:canvas.getContext('2d'),hero:isHero,w:0,h:0,visible:true};
   };
   const stages=[makeStage(landscape,false),makeStage(hero,true)];
   const scheme=matchMedia('(prefers-color-scheme: dark)');
   let pointer=null,position={x:0,y:0,power:0},frame=0,last=0,previous=0,dark=false;
   const updateTheme=()=>{
     const theme=document.documentElement.dataset.theme;
     dark=theme==='dark'||((!theme||theme==='system')&&scheme.matches);
   };
   const allowed=()=>overview.classList.contains('active')&&!document.hidden&&!reduce.matches&&!contrast.matches&&fine.matches;
   function ready(stage){
     const w=stage.canvas.clientWidth,h=stage.canvas.clientHeight;
     if(!w||!h||!stage.ctx)return false;
     const scale=Math.min(devicePixelRatio||1,1.5,Math.sqrt(1600000/(w*h)));
     if(stage.w!==w||stage.h!==h||stage.scale!==scale){
       stage.w=w;stage.h=h;stage.scale=scale;
       stage.canvas.width=Math.round(w*scale);stage.canvas.height=Math.round(h*scale);
     }
     stage.ctx.setTransform(stage.canvas.width/w,0,0,stage.canvas.height/h,0,0);
     return true;
   }
   function renderStage(stage,time,dt){
     if(!stage.visible||!ready(stage))return false;
     const {ctx,w,h}=stage,hero=stage.hero;
     const rect=stage.canvas.getBoundingClientRect();
     const px=hero?clamp((position.x-rect.left)/w)*w:position.x-rect.left;
     const py=hero?clamp(position.y/Math.max(innerHeight,1))*h:position.y-rect.top;
     const power=position.power;
     const phase=time*.72;
     const count=hero?18:35,step=hero?Math.max(10,h/13):h/29;
     const amplitude=hero?Math.min(34,h*.19):Math.min(76,h*.09);
     const radiusX=hero?Math.max(110,w*.24):260,radiusY=hero?Math.max(85,h*.68):170;
     ctx.clearRect(0,0,w,h);
     const normal=ctx.createLinearGradient(0,0,w,0);
     normal.addColorStop(0,hero?'rgba(103,220,174,.025)':dark?'rgba(85,215,172,.12)':'rgba(19,137,104,.13)');
     normal.addColorStop(.42,hero?'rgba(131,236,184,.18)':dark?'rgba(92,225,182,.24)':'rgba(20,143,108,.23)');
     normal.addColorStop(1,hero?'rgba(179,249,190,.49)':dark?'rgba(126,241,188,.29)':'rgba(23,156,115,.26)');
     // A travelling highlight follows the swell at rest and moves toward the mouse.
     const highlightCenter=clamp((.52+.35*Math.sin(phase*.8))*(1-power)+clamp(px/w)*power);
     const glow=ctx.createLinearGradient(0,0,w,0);
     const span=hero?.24:.2;
     const low=Math.max(0,highlightCenter-span),high=Math.min(1,highlightCenter+span);
     glow.addColorStop(low,'rgba(154,249,187,0)');
     glow.addColorStop(highlightCenter,hero?'rgba(193,255,163,.83)':dark?'rgba(145,247,189,.57)':'rgba(21,159,112,.46)');
     glow.addColorStop(high,'rgba(154,249,187,0)');
     for(let i=0;i<count;i++){
       ctx.beginPath();
       for(let xx=-16;xx<=w+18;xx+=Math.max(8,w/130)){
         const u=xx/w;
         let yy=h*.49+(i-(count-1)/2)*step+
           amplitude*Math.sin(u*4.9+phase+i*.105)+
           amplitude*.55*Math.sin(u*9.0-phase*.82+i*.19);
         const dx=xx-px,dy=yy-py;
         const influence=power*Math.exp(-((dx/radiusX)**2+(dy/radiusY)**2));
         const distance=Math.hypot(dx,dy);
         // Bend toward the input and send a smooth wave through neighboring lines.
         yy+=dy*-0.68*influence+(hero?29:46)*influence*Math.sin(distance*.027-phase*2);
         if(xx===-16)ctx.moveTo(xx,yy);else ctx.lineTo(xx,yy);
       }
       ctx.strokeStyle=normal;ctx.lineWidth=i%4===0?1.45:.85;ctx.stroke();
       if(i%4===0){
         ctx.strokeStyle=glow;ctx.lineWidth=hero?2.1:1.5;ctx.stroke();
       }
     }
     return true;
   }
   function stop(){
     cancelAnimationFrame(frame);frame=0;last=0;previous=0;
     pointer=null;position.power=0;
     workspace.removeAttribute('data-wave-drawn');
   }
   function drawWaves(now){
     frame=0;
     if(!allowed()){if(reduce.matches||contrast.matches||!fine.matches)reset();stop();return}
     const moving=!!pointer&&now-pointer.time<550;
     // Use full refresh while responding to the pointer; ambient motion is
     // capped to ~30 renders/sec to avoid spending frames on idle decoration.
     if(!previous||now-previous>=(moving?12:32)){
       const dt=last?Math.min(50,now-last):32;
       last=now;previous=now;
       const blend=1-Math.exp(-dt/85);
       if(pointer){
         position.x+=(pointer.x-position.x)*blend;
         position.y+=(pointer.y-position.y)*blend;
       }
       position.power+=((pointer?1:0)-position.power)*blend;
       let drawn=false;
       for(const stage of stages)drawn=renderStage(stage,now/1000,dt)||drawn;
       if(drawn&&!workspace.hasAttribute('data-wave-drawn'))workspace.setAttribute('data-wave-drawn','');
     }
     frame=requestAnimationFrame(drawWaves);
   }
   function sync(){
     if(!allowed()||!stages.some(s=>s.visible)){if(reduce.matches||contrast.matches||!fine.matches)reset();stop();return}
     if(!frame)frame=requestAnimationFrame(drawWaves);
   }
   updateTheme();
   new MutationObserver(()=>{updateTheme();sync()}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
   new MutationObserver(sync).observe(overview,{attributes:true,attributeFilter:['class']});
   scheme.addEventListener('change',updateTheme);
   for(const mq of [reduce,fine,contrast])mq.addEventListener('change',sync);
   document.addEventListener('visibilitychange',sync);
   if('IntersectionObserver' in window){
     const observer=new IntersectionObserver(entries=>{
       for(const e of entries){const stage=stages.find(s=>s.canvas===e.target);if(stage)stage.visible=e.isIntersecting}
       sync();
     });
     for(const stage of stages)observer.observe(stage.canvas);
   }
   sync();
   return {
     point(x,y){
       if(!pointer&&position.power<.1){position.x=x;position.y=y}
       pointer={x,y,time:performance.now()};sync();
     },
     settle(){pointer=null}
   };
 }

 function settleLandscape(){
   if(!workspace)return;
   overviewWaves?.settle();
   workspace.removeAttribute('data-overview-live');
   workspace.style.removeProperty('--atlas-x');workspace.style.removeProperty('--atlas-y');
 }
 function moveLandscape(target){
   if(!workspace||!overview.classList.contains('active')||(!workspace.contains(target)||target.closest('dialog'))){
     if(workspace?.hasAttribute('data-overview-live'))settleLandscape();
     return;
   }
   const r=workspace.getBoundingClientRect();
   const localX=x-r.left,localY=y-r.top;
   workspace.style.setProperty('--atlas-x',((clamp(localX/Math.max(r.width,1))-.5)*52).toFixed(1)+'px');
   workspace.style.setProperty('--atlas-y',((clamp(y/Math.max(innerHeight,1))-.5)*42).toFixed(1)+'px');
   workspace.style.setProperty('--atlas-lx',localX+'px');workspace.style.setProperty('--atlas-ly',localY+'px');
   workspace.setAttribute('data-overview-live','');overviewWaves?.point(x,y);
 }
 const selector='.landing-demo,.landing-feature,.workspace-tool,.today-goal,.focus-box,.workspace-surface,.nav-btn,.container,.sat-card,.explore-links a,.dashboard-quick-start,#welcome-signin,.option-btn,.fc-card';
 let pending=0,x,y,active;
 function reset(){
   clearTexture();settleLandscape();
   cancelAnimationFrame(pending);pending=0;beam.classList.remove('lit');
   active?.removeAttribute('data-lit');active=null;
 }
 function draw(now){
   pending=0;
   if(reduce.matches||contrast.matches||!fine.matches)return reset();
   const last=document.elementFromPoint(x,y);
   if(!last?.isConnected)return reset();
   const card=last.closest(selector);
   if(card!==active){active?.removeAttribute('data-lit');active=card}
   beam.style.transform='translate3d('+x+'px,'+y+'px,0)';
   beam.classList.add('lit');
   sample(now);moveLandscape(last);
   if(!card)return;
   const r=card.getBoundingClientRect(),u=x-r.left,v=y-r.top;
   card.dataset.lit='';
   card.style.setProperty('--px',u+'px');card.style.setProperty('--py',v+'px');
   card.style.setProperty('--dx',String(u/Math.max(1,r.width)-.5));
   card.style.setProperty('--dy',String(v/Math.max(1,r.height)-.5));
 }
 document.addEventListener('pointermove',e=>{
   if(reduce.matches||contrast.matches||!fine.matches||e.pointerType!=='mouse')return reset();
   x=e.clientX;y=e.clientY;
   if(!pending)pending=requestAnimationFrame(draw);
 },{passive:true});
 document.documentElement.addEventListener('pointerleave',reset);
 document.addEventListener("visibilitychange",reset);
 window.addEventListener('blur',reset);window.addEventListener('scroll',()=>{
   if(beam.classList.contains('lit')&&!pending)pending=requestAnimationFrame(draw);
 },{passive:true});
 reduce.addEventListener('change',reset);fine.addEventListener('change',reset);contrast.addEventListener('change',reset);
 if(document.documentElement.classList.contains('estudioso-signed-out'))return;
 overviewWaves=setupOverviewWaves();
 new MutationObserver(()=>{if(!overview.classList.contains('active'))settleLandscape()}).observe(overview,{attributes:true,attributeFilter:['class']});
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
