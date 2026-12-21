(() => {
  'use strict';
  // Enable only after the production billing API and Stripe account are verified.
  const API_BASE = ''; // AWS BillingBaseUrl output, never a secret.
  const origin = 'https://studyknovi.app';
  const panel=document.getElementById('billing-panel'), status=document.getElementById('billing-status');
  if(!panel||!status)return;
  const buttons=[...panel.querySelectorAll('button[data-billing]')];
  const dialog=document.getElementById('credit-dialog');
  function session(){
    try {const s=JSON.parse(sessionStorage.getItem('estudioso.session'));return s?.idToken&&s.expires>Date.now()?s:null;}catch{return null;}
  }
  function configured(){return location.origin===origin&&/^https:\/\/[a-z0-9]+\.execute-api\.us-east-2\.amazonaws\.com\/prod$/.test(API_BASE);}
  async function call(path,data){
    const s=session(); if(!s)throw Error('Sign in to Knovi first.');
    const r=await fetch(API_BASE+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+s.idToken},body:JSON.stringify(data||{}),signal:AbortSignal.timeout(30000),cache:'no-store',credentials:'omit'});
    const result=await r.json();
    if(session()?.idToken!==s.idToken)throw Error('Your sign-in changed. Try again.');
    if(!r.ok)throw Error(result.error||'Billing is unavailable.');
    return result;
  }
  async function refresh(){
    buttons.forEach(b=>b.disabled=true);
    if(!configured()){status.textContent='Membership checkout is not available yet.';return;}
    try{
      const r=await call('/status');
      if(r.managed && r.hasCustomer){buttons.find(b=>b.dataset.billing==='portal').disabled=false;}
      else if(r.tier==='free'){
        buttons.filter(b=>b.dataset.billing!=='portal').forEach(b=>b.disabled=false);
        if(r.hasCustomer)buttons.find(b=>b.dataset.billing==='portal').disabled=false;
      }
      status.textContent=r.managed?'Manage your Stripe subscription.':r.tier==='free'?'Choose a monthly membership.':'Your current membership does not require payment.';
    }catch(e){status.textContent=e.message;}
  }
  for(const b of buttons)b.addEventListener('click',async()=>{
    if(b.disabled||!configured())return;
    buttons.forEach(x=>x.disabled=true);status.textContent='Opening Stripe…';
    try{
      const kind=b.dataset.billing;
      const r=await call(kind==='portal'?'/portal':'/checkout',kind==='portal'?{}:{plan:kind});
      const dest=new URL(r.url);
      const valid=kind==='portal'?'billing.stripe.com':'checkout.stripe.com';
      if(dest.protocol!=='https:'||dest.hostname!==valid)throw Error('Unexpected payment destination.');
      location.assign(dest.href);
    }catch(e){status.textContent=e.message;await refresh();}
  });
  if(dialog)new MutationObserver(()=>{if(dialog.open)void refresh();}).observe(dialog,{attributes:true,attributeFilter:['open']});
  if(configured()&&new URL(location.href).searchParams.has('billing')){
    const q=new URL(location.href);const outcome=q.searchParams.get('billing');q.searchParams.delete('billing');history.replaceState(null,'',q);
    if(outcome==='success')status.textContent='Payment confirmation is being processed. Refresh your credits.';
    if(outcome==='cancel')status.textContent='Checkout cancelled.';
    if(session()&&dialog&&!dialog.open)dialog.showModal();
  }
})();
