// Billing candidate UI. Does not activate without an owner-configured endpoint.
(function(root) {
  "use strict";
  const allowances = Object.freeze({free:50,plus:500,pro:2000});
  const actions=new Set(["billing_status","billing_checkout","billing_portal"]);
  function enabled({origin,endpoint}) {
    try {
      const u=new URL(endpoint);
      return origin==="https://studyknovi.app"&&u.protocol==="https:"&&/^[a-z0-9]+\.lambda-url\.us-east-2\.on\.aws$/.test(u.hostname)&&u.pathname==="/"&&!u.search&&!u.hash&&!u.port&&!u.username&&!u.password;
    }catch{return false;}
  }
  // Opt-in is a visibility preference only; the signed backend authorizes every action.
  function pilotRequested({origin,endpoint,search,account,storedAccount,publicEnabled=false}){
    if(!enabled({origin,endpoint})||typeof account!=="string"||!account)return false;
    const params=new URLSearchParams(search);
    return publicEnabled===true||(params.getAll("billing_pilot").length===1&&params.get("billing_pilot")==="1")||storedAccount===account;
  }
  function validStatus(s){
    return s?.sandbox===false && Object.hasOwn(allowances,s.tier) && s.allowance===allowances[s.tier] && typeof s.customer==="boolean";
  }
  function destination(value,portal){
    if(value?.sandbox!==false || typeof value.url!=="string") throw Error("Invalid billing response");
    const u=new URL(value.url);
    if(u.protocol!=="https:" || u.hostname!==(portal?"billing.stripe.com":"checkout.stripe.com") || u.port || u.username || u.password) throw Error("Invalid billing destination");
    if(!portal && !/\/cs_live_[A-Za-z0-9]+(?:\/|$)/.test(u.pathname)) throw Error("Not a live checkout");
    return u.href;
  }
  function bind({panel,status,plus,pro,portal,refresh,open,dialog,request,session,active,redirect,returned,canCheckout=()=>true}) {
    let revision=0,busy=false,verified=null;
    const current=(token,version)=>active() && session()===token && revision===version;
    function reset(){revision++;verified=null;panel.hidden=true;plus.disabled=pro.disabled=true;portal.hidden=true;}
    async function reload(){
      reset();
      if(!active())return;
      const token=session(), version=revision;
      if(!token)return;
      try{
        const result=await request({action:"billing_status"});
        if(!validStatus(result)||!current(token,version))return;
        verified=token;
        status.textContent=(returned==="complete"?"Checkout returned; verified subscription: ":returned==="cancelled"?"Checkout cancelled; current subscription: ":"Subscription: ")+result.tier+" · "+result.allowance.toLocaleString()+" monthly plan credits";
        panel.hidden=false;portal.hidden=!result.customer;plus.disabled=pro.disabled=busy||result.tier!=="free"||!canCheckout();
      }catch{}
    }
    async function start(tier){
      if(busy || panel.hidden || !active() || verified!==session() || (tier!=="portal"&&!canCheckout()) || (tier==="plus"&&plus.disabled) || (tier==="pro"&&pro.disabled) || (tier==="portal"&&portal.hidden)) return;
      busy=true;const token=session(),version=revision;
      plus.disabled=pro.disabled=true;portal.disabled=true;
      try{
        const result=await request(tier==="portal"?{action:"billing_portal"}:{action:"billing_checkout",tier});
        if(current(token,version))redirect(destination(result,tier==="portal"));
      }catch{if(current(token,version))status.textContent="Billing unavailable. Refresh status before retrying.";}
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
  const api={enabled,pilotRequested,validStatus,destination,bind,actions};
  if(typeof module==="object"&&module.exports)module.exports=api;else root.knoviBillingCandidate=api;
})(typeof window==="object"?window:null);
