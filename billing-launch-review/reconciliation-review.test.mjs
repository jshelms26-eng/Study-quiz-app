import test from 'node:test';
import assert from 'node:assert/strict';
import {createSyntheticLedger, planReconciliation} from './reconciliation-review.mjs';
const subject='synthetic-qa';
const december=new Date('2026-12-21T23:00:00Z');
const january=new Date('2027-01-01T00:00:00Z');
const snapshot=(tier, revision, eventId='evt_test_'+revision)=>({sandbox:true, subject,tier,revision,eventId});
const apply=(ledger,tier,revision,eventId)=>ledger.commit(planReconciliation(ledger.read(),snapshot(tier,revision,eventId)));

test('verified simulated checkout upgrades credits without resetting usage',()=>{
  const l=createSyntheticLedger(subject);
  assert.equal(l.consume(december,'quiz1',8),'applied');
  assert.equal(apply(l,'plus',1),'applied');
  assert.equal(l.balance(december).remaining,492);
  assert.equal(apply(l,'pro',2),'applied');
  assert.equal(l.balance(december).remaining,1992);
});
test('duplicate event and duplicate generation request do not increase allowance or consume twice',()=>{
  const l=createSyntheticLedger(subject);
  const p=planReconciliation(l.read(),snapshot('plus',1));
  assert.equal(l.commit(p),'applied');
  assert.equal(l.commit(p),'duplicate');
  assert.equal(l.consume(december,'quiz1',5),'applied');
  assert.equal(l.consume(december,'quiz1',5),'duplicate');
  assert.equal(l.balance(december).remaining,495);
  assert.throws(()=>l.consume(december,'quiz1',7),/Conflicting/);
});
test('cancellation and failed renewal remove paid grant without restoring spent credits',()=>{
  const l=createSyntheticLedger(subject);
  apply(l,'plus',1);
  l.consume(december,'q1',80);
  apply(l,'free',2);
  assert.equal(l.balance(december).remaining,0);
  assert.equal(l.consume(december,'q2',2),'insufficient');
  assert.equal(apply(l,'plus',1),'unchanged');
  apply(l,'plus',3);
  assert.equal(l.balance(december).remaining,420);
});
test('renewal does not reset mid-month usage; UTC month rollover starts fresh',()=>{
  const l=createSyntheticLedger(subject);
  apply(l,'pro',1);
  l.consume(december,'q1',160);
  apply(l,'pro',2);
  assert.equal(l.balance(december).remaining,1840);
  assert.equal(l.balance(january).remaining,2000);
  assert.equal(l.refund('q1'),'applied');
  assert.equal(l.refund('q1'),'unchanged');
  assert.equal(l.balance(december).used,0);
  assert.equal(l.balance(january).remaining,2000);
});
test('existing beta and unlimited manual grants remain independent of paid subscription',()=>{
  const beta=createSyntheticLedger(subject,'pro');
  apply(beta,'plus',1);apply(beta,'free',2);
  assert.equal(beta.balance(december).tier,'pro');
  const founder=createSyntheticLedger(subject,'unlimited');
  founder.consume(december,'q',3);apply(founder,'pro',1);apply(founder,'free',2);
  assert.equal(founder.balance(december).tier,'unlimited');
  assert.equal(founder.balance(december).used,0);
});
test('concurrent reconciliation cannot clobber a manual entitlement update',()=>{
  const l=createSyntheticLedger(subject);
  const pending=planReconciliation(l.read(),snapshot('plus',1));
  l.setManualTier('pro');
  assert.equal(l.commit(pending),'retry');
  assert.equal(apply(l,'plus',1),'applied');
  assert.equal(l.balance(december).tier,'pro');
});
test('concurrent or reordered snapshot cannot resurrect cancelled subscription',()=>{
  const l=createSyntheticLedger(subject);
  const old=planReconciliation(l.read(),snapshot('pro',1));
  apply(l,'free',2);
  assert.equal(l.commit(old),'retry');
  assert.equal(apply(l,'pro',1),'unchanged');
  assert.equal(l.balance(december).tier,'free');
  assert.throws(()=>apply(l,'plus',2),/Conflicting revision/);
});
test('reject live mode, different subject, forged tiers and conflicting receipts',()=>{
  const l=createSyntheticLedger(subject);
  for(const s of [{...snapshot('pro',1),sandbox:false},{...snapshot('pro',1),subject:'synthetic-other'},snapshot('unlimited',1),snapshot('pro',0)])
    assert.throws(()=>planReconciliation(l.read(),s));
  assert.throws(()=>createSyntheticLedger('real-subject'));
  apply(l,'plus',1,'evt_test_same');
  assert.throws(()=>apply(l,'pro',2,'evt_test_same'),/Conflicting duplicate/);
});
