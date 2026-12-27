/* A continuous contour field. No translated textures, tiles, or moving mask edges. */
(function(root,factory){
  const field=factory();
  if(typeof module==='object'&&module.exports)module.exports=field;
  else root.knoviFeatureField=field;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function lineY(x,base,w,h,phase,pointer){
    const u=x/w,v=base/h-.5;
    const amplitude=Math.min(116,h*.14,w*.16);
    const y=base+amplitude*(Math.sin(u*4.6+phase+v*1.5)+.38*Math.sin(u*9.1-phase*.63+v*2.2)+.12*Math.sin(v*5))
      +(u-.5)*Math.min(110,w*.11);
    if(!pointer||pointer.power<=.001)return y;
    const rx=clamp(w*.23,145,330),ry=clamp(h*.27,125,240);
    const dx=(x-pointer.x)/rx,dy=(y-pointer.y)/ry;
    // A bounded, differentiable displacement. Adjacent contours stay ordered.
    return y+62*pointer.power*Math.exp(-(dx*dx+dy*dy))*Math.sin(dy*1.12);
  }
  function create({canvas,workspace,overview,reduce,contrast,fine}){
    const ctx=canvas?.getContext('2d');
    if(!ctx)return {point(){},settle(){},sync(){}};
    const stage=canvas.parentElement,scheme=matchMedia('(prefers-color-scheme: dark)');
    let frame=0,last=0,phase=.7,requested=null,position={x:0,y:0,power:0},visible=true;
    let cachedW=0,cachedH=0,cachedDark=null,major=null,minor=null;
    function active(){return !overview.classList.contains('active')&&!document.documentElement.classList.contains('estudioso-signed-out')&&!contrast.matches&&!document.hidden&&visible;}
    function moving(){return active()&&!reduce.matches;}
    function mode(value){if(canvas.dataset.mode!==value)canvas.dataset.mode=value;}
    function prepare(w,h,dark){
      const dpr=Math.min(devicePixelRatio||1,1.5,Math.sqrt(1400000/(w*h)));
      const bw=Math.max(1,Math.round(w*dpr)),bh=Math.max(1,Math.round(h*dpr));
      if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;cachedW=0;}
      ctx.setTransform(bw/w,0,0,bh/h,0,0);
      if(cachedW!==w||cachedH!==h||cachedDark!==dark){
        function gradient(strong){
          const g=ctx.createLinearGradient(0,0,w,0);
          const colors=dark
            ? [strong?'rgba(112,222,172,.37)':'rgba(102,215,166,.20)',strong?'rgba(100,207,160,.25)':'rgba(99,208,160,.13)',strong?'rgba(139,244,184,.54)':'rgba(119,229,173,.34)']
            : [strong?'rgba(22,123,86,.31)':'rgba(24,132,96,.19)',strong?'rgba(25,128,93,.20)':'rgba(25,128,93,.12)',strong?'rgba(18,122,85,.53)':'rgba(21,132,93,.31)'];
          g.addColorStop(0,colors[0]);g.addColorStop(.48,colors[1]);g.addColorStop(1,colors[2]);return g;
        }
        major=gradient(true);minor=gradient(false);cachedW=w;cachedH=h;cachedDark=dark;
      }
    }
    function render(time){
      const rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height;
      if(w<2||h<2)return false;
      const theme=document.documentElement.dataset.theme;
      const dark=theme==='dark'||((!theme||theme==='system')&&scheme.matches);
      prepare(w,h,dark);ctx.clearRect(0,0,w,h);
      const p={x:position.x-rect.left,y:position.y-rect.top,power:position.power};
      const spacing=clamp(h/34,19,31),overscan=250,step=clamp(w/115,7,15);
      const rows=Math.ceil((h+overscan*2)/spacing);
      // Overscan in path coordinates, not a clipped image. Every contour
      // begins outside the viewport and ends beyond the opposite boundary.
      for(let row=0;row<=rows;row++){
        const base=row*spacing-overscan,emphasis=row%4===0;
        ctx.beginPath();
        for(let x=-step;x<w+step;x+=step){
          const y=lineY(x,base,w,h,time,p);
          if(x===-step)ctx.moveTo(x,y);else ctx.lineTo(x,y);
        }
        ctx.lineTo(w+step,lineY(w+step,base,w,h,time,p));
        ctx.strokeStyle=emphasis?major:minor;
        ctx.lineWidth=emphasis?1.55:1.05;ctx.stroke();
      }
      if(!stage.hasAttribute('data-rendered'))stage.setAttribute('data-rendered','');
      return true;
    }
    function stop(){if(frame)cancelAnimationFrame(frame);frame=0;last=0;}
    function clearPointer(){requested=null;position.power=0;workspace.removeAttribute('data-feature-live');}
    function tick(now){
      frame=0;
      if(!moving()){sync();return;}
      const responsive=requested&&now-requested.at<500;
      // About 30fps at rest, up to display cadence for actual pointer changes.
      if(!last||now-last>=(responsive?12:30)){
        const dt=last?Math.min(55,now-last):32;last=now;
        phase=(phase+dt*.00029)%(Math.PI*200);
        const blend=1-Math.exp(-dt/145),fade=1-Math.exp(-dt/220);
        if(requested){
          position.x+=(requested.x-position.x)*blend;
          position.y+=(requested.y-position.y)*blend;
        }
        position.power+=((requested?1:0)-position.power)*fade;
        if(!requested&&position.power<.001)position.power=0;
        render(phase);
      }
      frame=requestAnimationFrame(tick);
    }
    function sync(){
      if(!active()){stop();clearPointer();mode('inactive');return;}
      if(reduce.matches){
        stop();clearPointer();mode('static');render(.7);return;
      }
      mode('animated');
      if(!frame)frame=requestAnimationFrame(tick);
    }
    function point(x,y){
      if(!moving()||!fine.matches)return;
      // On re-entry blend strength up from zero; never yank an active field.
      if(!requested&&position.power<.015){position.x=x;position.y=y;}
      requested={x,y,at:performance.now()};
      workspace.setAttribute('data-feature-live','');
      sync();
    }
    function settle(){
      requested=null;workspace.removeAttribute('data-feature-live');
      // The running loop eases the existing deformation away instead of snapping.
      if(!moving())clearPointer();
    }
    new MutationObserver(sync).observe(overview,{attributes:true,attributeFilter:['class']});
    new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','class']});
    if('ResizeObserver' in window)new ResizeObserver(sync).observe(canvas);
    if('IntersectionObserver' in window)new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}).observe(stage);
    for(const mq of [scheme,reduce,contrast])mq.addEventListener('change',sync);
    fine.addEventListener('change',settle);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('resize',sync,{passive:true});
    sync();
    return {point,settle,sync};
  }
  return {lineY,create};
});
