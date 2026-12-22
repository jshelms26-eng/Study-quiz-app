// Sandbox-only membership UI. This never mutates production membership or credit state.
(function(root) {
  "use strict";
  const allowances = Object.freeze({free:50,plus:500,pro:2000});
  const actions=new Set(["billing_sandbox_status","billing_sandbox_checkout","billing_sandbox_portal"]);
  function enabled({origin,previewOrigin,search}) {
    if(!previewOrigin || origin!==previewOrigin) return false;
    try {
      const u=new URL(previewOrigin);
      if(u.protocol!=="https:" || u.origin!==previewOrigin || u.hostname==="studyknovi.app" || u.hostname.endsWith(".studyknovi.app") || u.hostname==="example.invalid") return false;
      const q=new URLSearchParams(search);
      return q.get("billing_sandbox")==="1" || ["complete","cancelled"].includes(q.get("sandbox_checkout"));
    } catch{return false;}
  }
  function validStatus(s){
    return s?.sandbox===true && Object.hasOwn(allowances,s.tier) && s.allowance===allowances[s.tier] && typeof s.customer==="boolean";
  }
  function destination(value,portal){
    if(value?.sandbox!==true || typeof value.url!=="string") throw Error("Invalid sandbox response");
    const u=new URL(value.url);
    if(u.protocol!=="https:" || u.hostname!==(portal?"billing.stripe.com":"checkout.stripe.com") || u.port || u.username || u.password) throw Error("Invalid sandbox destination");
    if(!portal && !/\/cs_test_[A-Za-z0-9]+(?:\/|$)/.test(u.pathname)) throw Error("Not a test checkout");
    return u.href;
  }
  function bind({panel,status,plus,pro,portal,refresh,open,dialog,request,session,active,redirect,returned}) {
    let revision=0,busy=false,verified=null;
    const current=(token,version)=>active() && session()===token && revision===version;
    function reset(){revision++;verified=null;panel.hidden=true;plus.disabled=pro.disabled=true;portal.hidden=true;}
    async function reload(){
      reset();
      if(!active())return;
      const token=session(), version=revision;
      if(!token)return;
      try{
        const result=await request({action:"billing_sandbox_status"});
        if(!validStatus(result)||!current(token,version))return;
        verified=token;
        status.textContent=(returned==="complete"?"Checkout returned; verified test membership: ":returned==="cancelled"?"Checkout cancelled; current test membership: ":"Test membership: ")+result.tier+" · "+result.allowance.toLocaleString()+" simulated credits";
        panel.hidden=false;portal.hidden=!result.customer;plus.disabled=pro.disabled=busy||result.tier!=="free";
      }catch{}
    }
    async function start(tier){
      if(busy || panel.hidden || !active() || verified!==session() || (tier==="plus"&&plus.disabled) || (tier==="pro"&&pro.disabled) || (tier==="portal"&&portal.hidden)) return;
      busy=true;const token=session(),version=revision;
      plus.disabled=pro.disabled=true;portal.disabled=true;
      try{
        const result=await request(tier==="portal"?{action:"billing_sandbox_portal"}:{action:"billing_sandbox_checkout",tier});
        if(current(token,version))redirect(destination(result,tier==="portal"));
      }catch{if(current(token,version))status.textContent="Test billing unavailable. Refresh status before retrying.";}
      finally{busy=false;portal.disabled=false;}
    }
    plus.addEventListener("click",()=>start("plus"));
    pro.addEventListener("click",()=>start("pro"));
    portal.addEventListener("click",()=>start("portal"));
    refresh.addEventListener("click",reload);
    open.addEventListener("click",reload);
    dialog.addEventListener("close",reset);
    reset();
    return {reload,reset,start};
  }
  const api={enabled,validStatus,destination,bind,actions};
  if(typeof module==="object"&&module.exports)module.exports=api;else root.knoviSandboxBilling=api;
})(typeof window==="object"?window:null);
