import {test} from "node:test";
import assert from "node:assert/strict";
import {membership,plans,createBilling} from "./core.mjs";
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
