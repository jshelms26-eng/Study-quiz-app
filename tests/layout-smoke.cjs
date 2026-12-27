// Responsive layout tests against the real production markup and styles, with no API requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function fixture(){
  return read('index.html')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
    .replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/gi,(_,url)=>'<style>'+read(url.split('?')[0].replace(/^\//,''))+'</style>');
}
async function run(){
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 await page.route('**/*',r=>r.abort()); // no network access, credentials or personal data
 await page.setContent(fixture());
 try {
  // Real signed-out markup, with the answer expanded to catch wrapping and overflow.
  await page.evaluate(()=>document.documentElement.classList.add('estudioso-signed-out'));
  assert.equal(await page.locator('#welcome-signin').isVisible(),true);
  assert.match(await page.locator('.landing-hero .knovi-intro').evaluate(e=>getComputedStyle(e).animationName),/signature-copy/);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('.landing-hero .knovi-intro').evaluate(e=>getComputedStyle(e).animationName),'none');
  for(const theme of ['light','dark']){
   for(const width of [320,390,600,900,1365,1600]){
    await page.setViewportSize({width,height:900});
    const view=await page.evaluate(theme=>{
     const root=document.documentElement;root.dataset.theme=theme;
     document.querySelector('#sample-solution').hidden=false;
     const hero=document.querySelector('.landing-hero').getBoundingClientRect();
     const action=document.querySelector('#welcome-signin').getBoundingClientRect();
     return {scroll:root.scrollWidth,width:root.clientWidth,hero:hero.width,actionRight:action.right,heading:document.querySelector('#welcome-heading').textContent};
    },theme);
    assert.ok(view.scroll<=view.width+1,theme+' landing '+width+' overflow '+JSON.stringify(view));
    assert.ok(view.actionRight<=view.width+1,'CTA clipped '+width);
    assert.match(view.heading,/Turn your notes into practice/);
    assert.equal(await page.locator('.landing-explore').isVisible(),true);
    assert.equal(await page.locator('#landing-bottom-signin').isVisible(),true);
    assert.equal(await page.locator('.floating-note').evaluate(e=>getComputedStyle(e).animationName),'none');
   }
  }
  await page.evaluate(()=>document.documentElement.classList.remove('estudioso-signed-out'));
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.match(await page.locator('#dashboard-tab').evaluate(e=>getComputedStyle(e).animationName),/knovi-enter/);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('#dashboard-tab').evaluate(e=>getComputedStyle(e).animationName),'none');
  console.log('PASS: 12 landing widths/themes + reduced-motion behavior');
  for(const mode of ['light','dark']) {
   await page.emulateMedia({colorScheme:mode,reducedMotion:'reduce'});
   for(const season of ['','winter']) {
    const colors=await page.evaluate(season=>{
     const root=document.documentElement;root.dataset.theme='system';
     if(season)root.dataset.season=season;else delete root.dataset.season;
     const style=getComputedStyle(root),canvas=style.getPropertyValue('--bg-canvas').trim(),surface=style.getPropertyValue('--surface').trim();
     const pair=el=>{const c=getComputedStyle(el);return [c.color,c.backgroundColor]};
     return {canvas,surface,sidebar:pair(document.querySelector('.sidebar')),active:pair(document.querySelector('.nav-btn.active')),tools:[...document.querySelectorAll('.workspace-tool:nth-child(-n+3)')].map(pair),text:style.getPropertyValue('--text').trim()};
    },season);
    assert.equal(colors.canvas,mode==='light'?'#e7edeb':'#0e151e','system canvas '+mode+' '+season);
    assert.equal(colors.surface,mode==='light'?'#fcfdfc':'#202d3b');
    const rgb=v=>v.startsWith('#')?v.slice(1).match(/../g).map(x=>parseInt(x,16)):v.match(/[\d.]+/g).slice(0,3).map(Number);
    const luminance=v=>rgb(v).map(c=>{c/=255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
    const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
    for(const [fg,bg] of [[colors.text,colors.canvas],colors.sidebar,colors.active,...colors.tools])assert.ok(ratio(fg,bg)>=4.5,'low contrast '+mode+' '+fg+' '+bg);
   }
  }
  console.log('PASS: system light/dark, seasonal override and WCAG AA contrast of key surfaces');
  for(const theme of ['light','dark']){
   for(const season of ['','winter']){
    for(const width of [320,390,600,768,900,1100,1365,1600]){
     await page.setViewportSize({width,height:900});
     const stats=await page.evaluate(({theme,season})=>{
      const root=document.documentElement;root.dataset.theme=theme;
      if(season)root.dataset.season=season;else delete root.dataset.season;
      document.querySelector('.sidebar').classList.add('menu-open');
      document.querySelector('#workspace-credit').textContent='1,800 credits';
      document.querySelector('#daily-count').textContent='2 / 10 complete';
      const all=[...document.querySelectorAll('.tool-shelf .workspace-tool')];
      const icons=all.map(b=>getComputedStyle(b.querySelector('.tool-icon')).backgroundColor);
      const clipped=all.filter(b=>{
       const l=b.querySelector('strong'),box=b.getBoundingClientRect(),v=l.getBoundingClientRect();
       return v.right>box.right-5||l.scrollWidth>l.clientWidth+1||getComputedStyle(l).whiteSpace!=='nowrap';
      }).map(b=>b.querySelector('strong').textContent);
      const cols=getComputedStyle(document.querySelector('.tool-shelf .workspace-tool-grid')).gridTemplateColumns.split(' ').length;
      const hero=document.querySelector('.dashboard-intro').getBoundingClientRect(),cta=document.querySelector('.dashboard-quick-start').getBoundingClientRect();
      return {width:root.clientWidth,scroll:root.scrollWidth,clipped,icons:[...new Set(icons)].length,buttons:all.length,cols,ctaFits:cta.right<=hero.right&&cta.bottom<=hero.bottom};
     },{theme,season});
     const label=theme+' '+season+' '+width;
     assert.equal(stats.buttons,18,label);
     assert.ok(stats.icons>=4,label+' distinct featured tool colors');
     assert.deepEqual(stats.clipped,[],label+' clipped tool labels');
     assert.ok(stats.scroll<=stats.width+1,label+' horizontal overflow '+JSON.stringify(stats));
     assert.ok(stats.cols>=1&&stats.cols<=3,label+' grid columns');
     assert.ok(stats.ctaFits,label+' hero action clipped');
    }
   }
  }
  // Static feature entry screens, real markup, with mobile menu closed.
  for(const width of [320,390,768,1365]){
   await page.setViewportSize({width,height:900});
   const issues=await page.evaluate(()=>{
    document.querySelector('.sidebar').classList.remove('menu-open');
    const panels=[...document.querySelectorAll('.tab-panel')],issues=[];
    for(const panel of panels){
     panels.forEach(p=>p.classList.toggle('active',p===panel));
     const root=document.documentElement;
     if(root.scrollWidth>root.clientWidth+1)issues.push({panel:panel.id,width:root.clientWidth,scroll:root.scrollWidth});
    }
    return issues;
   });
   assert.deepEqual(issues,[],width+' feature pages overflow');
  }
  console.log('PASS: 32 dashboard theme/width cases; 4 widths across all static feature panels');
 } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
