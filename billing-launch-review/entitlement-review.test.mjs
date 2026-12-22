import test from "node:test";
import assert from "node:assert/strict";
import {projectedEntitlement as project} from "./entitlement-review.mjs";
test("upgrade retains prior credit consumption in same UTC month",()=>{
  assert.deepEqual(project({manualTier:"free",subscriptionTier:"plus",used:34}),{tier:"plus",allowance:500,used:34,remaining:466});
  assert.equal(project({manualTier:"free",subscriptionTier:"pro",used:499}).remaining,1501);
});
test("cancellation cannot erase usage or grant more credits after downgrade",()=>{
  assert.deepEqual(project({manualTier:"free",subscriptionTier:"free",used:130}),{tier:"free",allowance:50,used:130,remaining:0});
  assert.equal(project({manualTier:"free",subscriptionTier:"plus",used:130}).remaining,370);
});
test("existing beta Pro and founder unlimited grants survive paid cancellation",()=>{
  assert.equal(project({manualTier:"pro",subscriptionTier:"free",used:100}).tier,"pro");
  assert.equal(project({manualTier:"pro",subscriptionTier:"plus",used:100}).remaining,1900);
  assert.deepEqual(project({manualTier:"unlimited",subscriptionTier:"free",used:0}),{tier:"unlimited",allowance:null,used:0,remaining:null});
});
test("invalid input fails closed and subscriptions cannot grant founder unlimited",()=>{
  for(const x of [{manualTier:"forged",subscriptionTier:"free",used:0},{manualTier:"free",subscriptionTier:"unlimited",used:0},{manualTier:"free",subscriptionTier:"pro",used:-1},{manualTier:"free",subscriptionTier:"pro",used:1.5}])assert.throws(()=>project(x));
});
