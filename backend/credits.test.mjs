import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ALLOWANCES, COSTS, quoteQuiz, monthKey, creditSummary, quizDebit, reserveQuiz, refundQuiz} from './credits.mjs';
const now = new Date('2026-12-31T23:59:59Z');
test('monthly allowances and feature prices', () => {
  assert.deepEqual(ALLOWANCES, {free: 50, plus: 500, pro: 2000});
  assert.deepEqual(COSTS, {flashcards: 4, summary: 4, studyPlan: 6, tutor: 2, practiceExam: 10});
  assert.deepEqual([5, 8, 10, 20].map(quoteQuiz), [2, 4, 5, 8]);
});
test('reject unsupported quiz sizes', () => {
  for (const value of [0, 1, 100, '5', 5.5, null]) assert.throws(() => quoteQuiz(value), RangeError);
});
test('calendar month resets at UTC boundary', () => {
  assert.equal(monthKey(now), 'BALANCE#2026-12');
  assert.equal(monthKey(new Date(now.valueOf() + 1000)), 'BALANCE#2027-01');
});
test('summary handles exhausted and downgraded accounts', () => {
  assert.deepEqual(creditSummary('free', 45, now), {tier: 'free', month: '2026-12', allowance: 50, used: 45, remaining: 5});
  assert.equal(creditSummary('free', 60, now).remaining, 0);
  for (const value of [-1, 0.5, NaN, '5']) assert.throws(() => creditSummary('free', value, now), RangeError);
  assert.throws(() => creditSummary('admin', 0, now), RangeError);
});
test('atomic debit is capped and tied to the verified subject and month', () => {
  const [check, debit] = quizDebit({userId: 'test-sub', accountTier: 'plus', count: 20, now}).TransactItems;
  assert.equal(check.ConditionCheck.Key.userId.S, 'test-sub');
  assert.equal(check.ConditionCheck.ExpressionAttributeValues[':tier'].S, 'plus');
  assert.equal(debit.Update.Key.recordType.S, 'BALANCE#2026-12');
  assert.equal(debit.Update.Key.userId.S, 'test-sub');
  assert.equal(debit.Update.ExpressionAttributeValues[':cost'].N, '8');
  assert.equal(debit.Update.ExpressionAttributeValues[':max'].N, '492');
  assert.match(debit.Update.ConditionExpression, /#used <= :max/);
});
test('missing account receives free allowance only while account is absent', () => {
  const [check, debit] = quizDebit({userId: 'test-sub', accountTier: null, count: 5, now}).TransactItems;
  assert.equal(check.ConditionCheck.ConditionExpression, 'attribute_not_exists(userId)');
  assert.equal(debit.Update.ExpressionAttributeValues[':max'].N, '48');
  assert.throws(() => quizDebit({userId: '', accountTier: null, count: 5}), TypeError);
  assert.throws(() => quizDebit({userId: 'test-sub', count: 5}), RangeError);
});

test("reservation adds a unique per-user request record atomically", () => {
  const r = reserveQuiz({userId:"test-sub", accountTier:null, count:5, requestId:"12345678-1234-4234-8234-123456789abc", now});
  assert.equal(r.input.TransactItems.length, 4);
  assert.equal(r.input.TransactItems[2].Put.Item.recordType.S, r.reservation);
  assert.equal(r.input.TransactItems[2].Put.ConditionExpression, "attribute_not_exists(userId)");
  assert.equal(r.cost, 2);
});
test("refund is conditional and tied to original reservation and month", () => {
  const r = reserveQuiz({userId:"test-sub", accountTier:null, count:5, requestId:"12345678-1234-4234-8234-123456789abc", now});
  const [marker, balance] = refundQuiz({userId:"test-sub", ...r}).TransactItems;
  assert.equal(marker.Update.Key.recordType.S, r.reservation);
  assert.equal(marker.Update.ExpressionAttributeValues[":reserved"].S, "RESERVED");
  assert.equal(marker.Update.ExpressionAttributeValues[":refunded"].S, "REFUNDED");
  assert.equal(balance.Update.Key.recordType.S, "BALANCE#2026-12");
  assert.equal(balance.Update.ExpressionAttributeValues[":cost"].N, "2");
});

test("hourly attempt counter is atomic and not reversed by refunds",()=>{
  const r=reserveQuiz({userId:"test-sub",accountTier:null,count:5,requestId:"12345678-1234-4234-8234-123456789abc",now});
  const rate=r.input.TransactItems[3].Update;
  assert.equal(rate.Key.recordType.S,"RATE#2026-12-31T23");
  assert.equal(rate.ExpressionAttributeValues[":limit"].N,"30");
  assert.match(rate.ConditionExpression,/#attempts < :limit/);
  assert.equal(refundQuiz({userId:"test-sub",...r}).TransactItems.length,2);
});
