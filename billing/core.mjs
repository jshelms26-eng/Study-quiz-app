import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';

export const PLANS = Object.freeze({plus:{cents:299,credits:500},pro:{cents:599,credits:2000}});
const SOURCE = 'stripe';
const response = (statusCode,data) => ({statusCode,headers:{'content-type':'application/json','cache-control':'no-store'},body:JSON.stringify(data)});
const fail = (status,message) => Object.assign(new Error(message),{status});
const eventTypes = new Set(['checkout.session.completed','checkout.session.async_payment_succeeded','customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','invoice.paid','invoice.payment_failed']);
const isPlan = x => Object.hasOwn(PLANS,x);
const parseBody = raw => {try { return JSON.parse(raw); } catch {throw fail(400,'Invalid JSON');}};
export function verifyWebhook(raw, header, secret, now=Date.now()) {
  const parts = String(header||'').split(',').map(x=>x.trim().split('='));
  const t = parts.find(([k])=>k==='t')?.[1];
  if (!t || !/^\d+$/.test(t) || Math.abs(now/1000-Number(t))>300) return false;
  const digest=createHmac('sha256',secret).update(t+'.').update(raw).digest();
  return parts.filter(([k,v])=>k==='v1' && /^[a-f0-9]{64}$/i.test(v||'')).some(([,v])=>timingSafeEqual(digest,Buffer.from(v,'hex')));
}

export function billingHandler({config,db,stripe,now=Date.now}) {
  const cfg = config;
  const priceToPlan = id => Object.keys(PLANS).find(k=>cfg.prices[k]===id);
  function enabled(){
    if (cfg.table!=='estudioso-credits' || !/^sk_live_/.test(cfg.secret||'') || !/^whsec_/.test(cfg.webhookSecret||'') ||
       !/^price_[A-Za-z0-9]+$/.test(cfg.prices.plus||'') || !/^price_[A-Za-z0-9]+$/.test(cfg.prices.pro||'') || cfg.prices.plus===cfg.prices.pro || cfg.enabled!==true ||
       cfg.origin!=='https://studyknovi.app') throw fail(503,'Billing is not enabled.');
  }
  const stripeId = (s,prefix) => typeof s==='string' && new RegExp('^'+prefix+'_[A-Za-z0-9]+$').test(s);
  const customerId = obj => typeof obj?.customer==='string'?obj.customer:obj?.customer?.id;
  const assertLive = obj => { if (!obj || obj.livemode!==true) throw fail(502,'Unexpected payment environment.'); };
  function identity(event) {
    const c=event.requestContext?.authorizer?.jwt?.claims;
    if (c?.token_use!=='id' || c?.aud!==cfg.clientId || c?.iss!==cfg.issuer || !/^[a-f0-9-]{36}$/i.test(c?.sub||'') || ![true,'true'].includes(c?.email_verified)) throw fail(401,'Verified Knovi sign-in required.');
    return c.sub;
  }
  async function withLock(user, work){
    const lock=randomUUID();
    if(!await db.acquire(user,lock,Math.floor(now()/1000)+90)) throw fail(409,'Billing is busy. Please retry.');
    try {return await work();} finally {await db.release(user,lock);}
  }
  async function getCustomer(user, create){
    let rec=await db.billing(user);
    if (!rec?.customerId) {
      if (!create) return null;
      const customer=await stripe('POST','/customers',{'metadata[knovi_user_id]':user},'knovi-live-customer-'+user);
      assertLive(customer);
      if(!stripeId(customer.id,'cus')) throw fail(502,'Invalid customer.');
      await db.setCustomer(user,customer.id);
      rec={customerId:customer.id};
    }
    const customer=await stripe('GET','/customers/'+rec.customerId);
    assertLive(customer);
    if(customer.deleted || customer.metadata?.knovi_user_id!==user) throw fail(409,'Customer ownership could not be verified.');
    return customer;
  }
  async function subscriptions(customer){
    const list=await stripe('GET','/subscriptions',{customer:customer.id,status:'all',limit:'100'});
    if(list.has_more) throw fail(409,'Subscription history requires review.');
    for(const sub of list.data) assertLive(sub);
    return list.data;
  }
  function subscriptionPlan(sub) {
    const items=sub.items?.data;
    if(sub.items?.has_more || items?.length!==1 || items[0].quantity!==1) return null;
    return priceToPlan(items[0].price?.id);
  }
  async function reconcile(user, customer) {
    const all=await subscriptions(customer);
    const active=all.filter(s=>s.status==='active');
    if(active.length>1) throw fail(409,'Multiple subscriptions require review.');
    let tier='free';
    if(active.length){
      tier=subscriptionPlan(active[0]);
      if(!tier) throw fail(409,'Unknown subscription price.');
      const invoiceId=typeof active[0].latest_invoice==='string'?active[0].latest_invoice:active[0].latest_invoice?.id;
      if(!stripeId(invoiceId,'in')) tier='free';
      else { const invoice=await stripe('GET','/invoices/'+invoiceId); assertLive(invoice); if(invoice.status!=='paid') tier='free'; }
    }
    // Only a Stripe-managed account may be downgraded. Complimentary tiers survive.
    await db.setTier(user,tier,SOURCE);
    return {tier,credits:tier==='free'?50:PLANS[tier].credits};
  }
  async function checkout(user,plan){
    if(!isPlan(plan)) throw fail(400,'Choose Plus or Pro.');
    return withLock(user,async()=>{
      const account=await db.account(user);
      if(account?.tier && account.tier!=='free' && account.billingSource!==SOURCE) throw fail(409,'Your complimentary membership does not need checkout.');
      const customer=await getCustomer(user,true);
      const subs=await subscriptions(customer);
      if(subs.some(s=>!['canceled','incomplete_expired'].includes(s.status))) throw fail(409,'Manage your existing subscription instead.');
      const price=await stripe('GET','/prices/'+cfg.prices[plan]);
      assertLive(price);
      if(!price.active || price.currency!=='usd' || price.unit_amount!==PLANS[plan].cents || price.recurring?.interval!=='month' || price.recurring?.interval_count!==1 || price.type!=='recurring') throw fail(503,'Stripe price does not match the published plan.');
      const open=await stripe('GET','/checkout/sessions',{customer:customer.id,status:'open',limit:'100'});
      if(open.has_more || open.data.length>1) throw fail(409,'Multiple checkout sessions require review.');
      if(open.data.length===1){
        const s=open.data[0]; assertLive(s);
        if(s.metadata?.knovi_plan!==plan) throw fail(409,'Finish or expire the previous checkout session first.');
        if(!s.url || new URL(s.url).hostname!=='checkout.stripe.com') throw fail(502,'Unexpected checkout address.');
        return {url:s.url};
      }
      const s=await stripe('POST','/checkout/sessions',{mode:'subscription',customer:customer.id,'payment_method_types[0]':'card','line_items[0][price]':cfg.prices[plan],'line_items[0][quantity]':'1','metadata[knovi_plan]':plan,'subscription_data[metadata][knovi_user_id]':user,success_url:cfg.origin+'/?billing=success',cancel_url:cfg.origin+'/?billing=cancel'});
      assertLive(s);
      if(!s.url || new URL(s.url).hostname!=='checkout.stripe.com') throw fail(502,'Unexpected checkout address.');
      return {url:s.url};
    });
  }
  async function portal(user){
    return withLock(user,async()=>{
      const customer=await getCustomer(user,false);
      if(!customer) throw fail(404,'No subscription exists.');
      const s=await stripe('POST','/billing_portal/sessions',{customer:customer.id,return_url:cfg.origin+'/'});
      assertLive(s);
      if(!s.url || new URL(s.url).hostname!=='billing.stripe.com') throw fail(502,'Unexpected portal address.');
      return {url:s.url};
    });
  }
  async function webhook(raw,headers){
    if(!verifyWebhook(raw,headers['stripe-signature'],cfg.webhookSecret,now())) throw fail(400,'Invalid webhook signature.');
    const e=parseBody(raw);
    if(e.livemode!==true) throw fail(400,'Test event refused.');
    if(!eventTypes.has(e.type)) return {received:true};
    const id=customerId(e.data?.object);
    if(!stripeId(id,'cus')) return {received:true};
    const customer=await stripe('GET','/customers/'+id);
    assertLive(customer);
    const user=customer.metadata?.knovi_user_id;
    if(!/^[a-f0-9-]{36}$/i.test(user||'')) return {received:true};
    const rec=await db.billing(user);
    if(rec?.customerId!==id) return {received:true};
    // Read current Stripe state, not the potentially out-of-order event payload.
    await withLock(user,()=>reconcile(user,customer));
    return {received:true};
  }
  return async event=>{
    try{
      enabled();
      const route=event.routeKey;
      const raw=event.isBase64Encoded?Buffer.from(event.body||'','base64'):Buffer.from(event.body||'');
      if(raw.length>1024*1024) throw fail(413,'Request too large.');
      const headers=Object.fromEntries(Object.entries(event.headers||{}).map(([k,v])=>[k.toLowerCase(),v]));
      if(route==='POST /webhook') return response(200,await webhook(raw,headers));
      if(headers.origin!==cfg.origin) throw fail(403,'Use studyknovi.app.');
      const user=identity(event);
      if(route==='POST /checkout') return response(200,await checkout(user,parseBody(raw).plan));
      if(route==='POST /portal') return response(200,await portal(user));
      if(route==='POST /status') {
        const account=await db.account(user);
        const tier=account?.tier||'free';
        const billing=await db.billing(user);
        return response(200,{tier,credits:PLANS[tier]?.credits??(tier==='free'?50:null),managed:account?.billingSource===SOURCE,hasCustomer:!!billing?.customerId,sandbox:false});
      }
      throw fail(404,'Route not found.');
    }catch(err){
      // Never expose payment provider errors, tokens, or account details.
      const status=err.status||503;
      return response(status,{error:err.status?err.message:'Billing is temporarily unavailable.'});
    }
  };
}
