import {test} from "node:test";
import assert from "node:assert/strict";
import {membership as rawMembership,createBilling as rawBilling,createPilotGate} from "./core.mjs";
const plans={plus:{price:"price_plus",amount:299,allowance:500},pro:{price:"price_pro",amount:599,allowance:2000}};
const membership=(rows,customer,blocked=false)=>rawMembership(rows,customer,blocked,plans,false);
const createBilling=({allowedSubjects,sandboxAccount,...rest})=>rawBilling({...rest,allowSubject:s=>allowedSubjects.has(s),expectedAccount:sandboxAccount,origin:"https://preview.example.com",config:{live:false,plans,portalConfiguration:"bpc_test",taxEnabled:false}});
const price=t=>({id:plans[t].price,currency:"usd",unit_amount:plans[t].amount,recurring:{interval:"month",interval_count:1},livemode:false});
const sub=(tier,status="active",paid=true)=>({customer:"cus_test",livemode:false,status,items:{data:[{quantity:1,price:price(tier)}]},latest_invoice:{status:paid?"paid":"open",livemode:false}});
test("paid Plus and Pro map to exact monthly allowances",()=>{
  assert.deepEqual(membership([sub("plus")],"cus_test"),{tier:"plus",allowance:500});
  assert.deepEqual(membership([sub("pro")],"cus_test"),{tier:"pro",allowance:2000});
});
test("failed payment, cancelled subscription, duplicate subscription or blocked account fail closed",()=>{
  for(const rows of [[sub("plus","past_due")],[sub("plus","active",false)],[sub("pro","canceled")],[sub("plus"),sub("pro")]]) assert.equal(membership(rows,"cus_test").tier,"free");
  assert.equal(membership([sub("plus")],"cus_test",true).tier,"free");
});
test("unknown price, other customer and invalid test mode fail closed",()=>{
  const s=sub("plus"); s.items.data[0].price.id="price_unknown";
  assert.equal(membership([s],"cus_test").tier,"free");
  assert.equal(membership([sub("pro")],"cus_other").tier,"free");
  assert.throws(()=>membership([{...sub("plus"),livemode:true}],"cus_test"));
});
test("access denied before Stripe or repository access",async()=>{
  const billing=createBilling({stripe:{},repository:{},sandboxAccount:"acct_expected",allowedSubjects:new Set(["authorized"])});
  await assert.rejects(billing.status("intruder"),/unavailable/);
  await assert.rejects(billing.checkout("intruder","pro"),/unavailable/);
  await assert.rejects(billing.portal("intruder"),/unavailable/);
});
test("wrong account blocks checkout",async()=>{
  const billing=createBilling({stripe:{accounts:{retrieve:async()=>({id:"acct_other"})}},repository:{},sandboxAccount:"acct_expected",allowedSubjects:new Set(["authorized"])});
  await assert.rejects(billing.checkout("authorized","pro"),/Wrong Stripe account/);
});
test("checkout retry returns the original session and portal is scoped to the bound customer",async()=>{
  let row={customer:"cus_test"}, op, created=0, portalCount=0;
  const session={id:"cs_test_demo",livemode:false,customer:"cus_test",mode:"subscription",payment_status:"unpaid",status:"open",url:"https://checkout.stripe.com/c/pay/cs_test_demo"};
  const stripe={accounts:{retrieve:async()=>({id:"acct_expected"})},subscriptions:{list:async()=>({data:[],has_more:false})},
    checkout:{sessions:{create:async(p,opts)=>{assert.equal(p.customer,"cus_test");assert.equal(p.line_items[0].price,plans.plus.price);assert.equal(opts.idempotencyKey,"knovi-test-billing-checkout-operation");created++;return session;},retrieve:async id=>{assert.equal(id,session.id);return session;}}},
    billingPortal:{sessions:{create:async p=>{assert.equal(p.customer,"cus_test");portalCount++;return {livemode:false,url:"https://billing.stripe.com/p/session/test"};}}}};
  const tx={read:async()=>row,reserveCheckout:async tier=>op??=( {id:"operation",tier}),attachSession:async(id,sessionId)=>{assert.equal(id,op.id);op.sessionId=sessionId;}};
  const repository={read:async()=>row,withUserLock:async (subject,fn)=>{assert.equal(subject,"authorized");return fn(tx);}};
  const billing=createBilling({stripe,repository,sandboxAccount:"acct_expected",allowedSubjects:new Set(["authorized"])});
  assert.deepEqual(await billing.checkout("authorized","plus"),{sandbox:true,url:session.url});
  assert.deepEqual(await billing.checkout("authorized","plus"),{sandbox:true,url:session.url});
  assert.equal(created,1);
  await assert.rejects(billing.checkout("authorized","pro"),/expire/);
  assert.equal((await billing.portal("authorized")).sandbox,true);
  assert.equal(portalCount,1);
});
test("webhook rejects invalid signature and refreshes current state on duplicate or late delivery",async()=>{
  let state=[sub("plus")];const events=new Map();
  const stripe={accounts:{retrieve:async()=>({id:"acct_expected"})},webhooks:{constructEvent:(raw,sig)=>{if(sig!=="verified") throw Error("signature");return JSON.parse(raw);}},subscriptions:{list:async()=>({data:state,has_more:false})}};
  const repository={subjectForCustomer:async()=> "authorized",withUserLock:async(s,fn)=>fn({read:async()=>({customer:"cus_test"}),recordEvent:async(id,value)=>{if(!events.has(id))events.set(id,value);}})};
  const billing=createBilling({stripe,repository,sandboxAccount:"acct_expected",allowedSubjects:new Set(["authorized"])});
  const event=(id,type)=>JSON.stringify({id,type,livemode:false,data:{object:{id:"sub_test",customer:"cus_test"}}});
  await assert.rejects(billing.webhook(event("e1","invoice.paid"),"invalid","secret"),/signature/);
  await billing.webhook(event("e1","invoice.paid"),"verified","secret");
  await billing.webhook(event("e1","invoice.paid"),"verified","secret");
  assert.equal(events.size,1);assert.equal(events.get("e1").tier,"plus");
  state=[sub("plus","canceled")];
  await billing.webhook(event("e2","customer.subscription.deleted"),"verified","secret");
  await billing.webhook(event("e3","invoice.paid"),"verified","secret");
  assert.equal(events.get("e3").tier,"free");
});

test("live pilot permits only explicitly approved Cognito subjects and rejects empty or malformed allowlists",()=>{
 const approved="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
 const gate=(subjects,mode="live",origin="https://studyknovi.app")=>createPilotGate({mode,origin,subjects});
 for(const subjects of ["",undefined,"*",approved+",invalid"]){const g=gate(subjects);assert.equal(g.ready,false);assert.equal(g.allowSubject(approved),false);}
 const g=gate(approved);assert.equal(g.ready,true);assert.equal(g.allowSubject(approved),true);assert.equal(g.allowSubject(other),false);
 assert.equal(gate(approved,"live","https://example.invalid").ready,false);
 assert.equal(gate(approved,"sandbox").ready,false);
 assert.equal(gate(approved,"sandbox","https://preview.example.invalid").allowSubject(approved),true);
});

test("public rollout is explicit and accepts only authenticated UUID subjects under live production origin",()=>{
 const owner="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
 const gate=(extra={})=>createPilotGate({mode:"live",origin:"https://studyknovi.app",subjects:owner,rollout:"public",...extra});
 assert.equal(gate().publicMode,true);assert.equal(gate().allowSubject(other),true);
 assert.equal(gate().allowSubject("invalid"),false);
 for(const extra of [{subjects:""},{mode:"sandbox"},{origin:"https://wrong.example"},{rollout:"anything"}])assert.equal(gate(extra).ready,false);
 assert.equal(gate({rollout:"pilot"}).allowSubject(other),false);
});
function switchFixture(previous){
 let op={id:"old",tier:"plus",sessionId:"cs_test_old"},created=0,expired=0,cleared=0;
 const s={id:"cs_test_old",customer:"cus_test",mode:"subscription",payment_status:"unpaid",subscription:null,payment_intent:null,livemode:false,status:"open",url:"https://checkout.stripe.com/c/pay/cs_test_old",...previous};
 const stripe={accounts:{retrieve:async()=>({id:"acct_expected"})},subscriptions:{list:async()=>({data:[],has_more:false})},checkout:{sessions:{
   retrieve:async()=>s,expire:async()=>{expired++;return {...s,status:"expired",url:null}},create:async(p,opts)=>{created++;assert.equal(p.line_items[0].price,plans.pro.price);assert.equal(opts.idempotencyKey,"knovi-test-billing-checkout-new");return {id:"cs_test_new",livemode:false,url:"https://checkout.stripe.com/c/pay/cs_test_new"};}}}};
 const tx={read:async()=>({customer:"cus_test"}),reserveCheckout:async tier=>op??={id:"new",tier},clearCheckout:async id=>{assert.equal(id,"old");cleared++;op=null;},attachSession:async(id,sessionId)=>{assert.equal(id,"new");op.sessionId=sessionId;}};
 const repository={withUserLock:async(s,fn)=>fn(tx)};
 const b=createBilling({stripe,repository,sandboxAccount:"acct_expected",allowedSubjects:new Set(["authorized"])});
 return {b,counts:()=>({created,expired,cleared})};
}
test("plan switch expires only the unpaid old session and creates one new checkout",async()=>{
 const f=switchFixture({});assert.equal((await f.b.checkout("authorized","pro")).url,"https://checkout.stripe.com/c/pay/cs_test_new");assert.deepEqual(f.counts(),{created:1,expired:1,cleared:1});
});
test("an expired unpaid reservation can switch without another expire call",async()=>{
 const f=switchFixture({status:"expired"});await f.b.checkout("authorized","pro");assert.deepEqual(f.counts(),{created:1,expired:0,cleared:1});
});
test("a paid, complete, mismatched or started checkout blocks switching",async()=>{
 for(const prev of [{payment_status:"paid"},{status:"complete"},{customer:"cus_other"},{subscription:"sub_started"},{payment_intent:"pi_started"}]){
 const f=switchFixture(prev);await assert.rejects(f.b.checkout("authorized","pro"));assert.deepEqual(f.counts(),{created:0,expired:0,cleared:0});
 }
});
