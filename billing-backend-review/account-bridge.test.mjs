import test from 'node:test';
import assert from 'node:assert/strict';
import {planAccountBridge as plan} from './account-bridge.mjs';
import {handler} from './lambda.mjs';
const subject='synthetic-account';
const legacy=tier=>({userId:{S:subject},recordType:{S:'ACCOUNT'},tier:{S:tier}});
const snapshot=(tier,revision)=>({subject,sandbox:true,tier,revision,eventId:'evt_test_'+revision});
const call=(account,tier,revision)=>plan({subject,account,snapshot:snapshot(tier,revision)});
const update=plan=>plan.transaction.TransactItems[0].Update;
function state(p) {
  const u=update(p),v=u.ExpressionAttributeValues;
  return {...u.Key,tier:v[':tier'],manualTier:v[':manual'],subscriptionTier:v[':paid'],subscriptionRevision:v[':next']};
}
test('existing founder and beta manual tiers retained during migration and cancellation',()=>{
  for(const grant of ['unlimited','pro']) {
    const first=call(legacy(grant),'plus',1);
    assert.equal(first.effectiveTier,grant);
    assert.equal(call(state(first),'free',2).effectiveTier,grant);
  }
});
test('new account and paid upgrade are compatible with legacy tier reader',()=>{
  const p=call(null,'plus',1);
  assert.equal(update(p).ConditionExpression,'attribute_not_exists(userId)');
  assert.equal(state(p).tier.S,'plus');
  assert.equal(call(state(p),'pro',2).allowance,2000);
  assert.equal(call(state(p),'free',2).allowance,50);
});
test('atomic conditional write targets only account and deduplicated event, never balance',()=>{
  const p=call(legacy('free'),'plus',1), items=p.transaction.TransactItems;
  assert.equal(items.length,2);
  assert.equal(items[0].Update.Key.recordType.S,'ACCOUNT');
  assert.equal(items[1].Put.Item.recordType.S,'BILLING_EVENT#evt_test_1');
  for(const i of items)assert.equal((i.Update??i.Put).TableName,'knovi-credits-review-fixture');
  assert.match(items[0].Update.ConditionExpression,/#tier = :previousTier/);
  assert.match(items[1].Put.ConditionExpression,/attribute_not_exists/);
  assert.doesNotMatch(JSON.stringify(items),/BALANCE#|\bused\b/);
});
test('subsequent update checks both entitlement sources and revision',()=>{
  const p=call(state(call(legacy('free'),'plus',1)),'pro',2);
  for(const name of ['#tier','#manual','#paid','#rev'])assert.match(update(p).ConditionExpression,new RegExp(name));
  assert.equal(update(p).ExpressionAttributeValues[':priorRevision'].N,'1');
});
test('stale event, same revision and conflicts handled conservatively',()=>{
  const a=state(call(null,'pro',2));
  assert.deepEqual(call(a,'plus',1),{status:'stale'});
  assert.deepEqual(call(a,'pro',2),{status:'unchanged'});
  assert.throws(()=>call(a,'free',2),/Conflicting/);
  assert.throws(()=>call({...a,tier:{S:'unlimited'}},'free',3),/manual review/);
});
test('fails closed on live environment, real identity or invalid subscription',()=>{
  const req={subject,account:null,snapshot:snapshot('plus',1)};
  assert.throws(()=>plan({...req,subject:'actual-cognito-user'}));
  assert.throws(()=>plan({...req,snapshot:{...req.snapshot,sandbox:false}}));
  assert.throws(()=>call(null,'unlimited',1));
  assert.throws(()=>call({...legacy('free'),manualTier:{S:'free'}},'plus',1));
});
test('HTTP calls and checkout actions remain disabled',async()=>{
  for(const event of [{requestContext:{http:{method:'POST'}},action:'review_fixture'},{action:'checkout'},{}]) {
    const r=await handler(event);
    assert.equal(r.statusCode,404);assert.equal(JSON.parse(r.body).billingEnabled,false);
  }
  const result=await handler({action:'review_fixture',fixture:{subject,account:null,snapshot:snapshot('plus',1)}});
  assert.equal(result.billingEnabled,false);assert.equal(result.result.effectiveTier,'plus');
});
