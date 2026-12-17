// Proposed server-side policy. Not wired into the live Lambda yet.
export const ALLOWANCES = Object.freeze({free: 50, plus: 500, pro: 2000});
export const COSTS = Object.freeze({flashcards: 6, summary: 6, studyPlan: 10, tutor: 3, practiceExam: 20});
const QUIZ = Object.freeze({5: 5, 8: 8, 10: 8, 20: 15});
export function quoteQuiz(count) {
  if (!Number.isInteger(count) || !Object.hasOwn(QUIZ, count)) throw new RangeError('Unsupported quiz size');
  return QUIZ[count];
}
export function monthKey(now = new Date()) {
  return 'BALANCE#' + now.toISOString().slice(0, 7);
}
export function creditSummary(tier, used, now = new Date()) {
  if (!Object.hasOwn(ALLOWANCES, tier)) throw new RangeError('Unknown tier');
  if (!Number.isSafeInteger(used) || used < 0) throw new RangeError('Invalid usage');
  return {tier, month: monthKey(now).slice(8), allowance: ALLOWANCES[tier], used, remaining: Math.max(0, ALLOWANCES[tier] - used)};
}
// Candidate schema: ACCOUNT.tier; BALANCE#YYYY-MM.used. Verify before integration.
// The caller must supply the verified Cognito subject and a server-read account tier.
// A fresh reservation must succeed before each provider call. Never take the tier or cost from the browser.
export function quizDebit({userId, accountTier, count, now = new Date()}) {
  if (typeof userId !== 'string' || !userId.trim()) throw new TypeError('Missing verified subject');
  const tier = accountTier === null ? 'free' : accountTier;
  const cost = quoteQuiz(count);
  const {allowance} = creditSummary(tier, 0, now);
  const TableName = 'estudioso-credits';
  const key = recordType => ({userId: {S: userId}, recordType: {S: recordType}});
  const accountCondition = accountTier === null
    ? {ConditionExpression: 'attribute_not_exists(userId)'}
    : {ConditionExpression: '#tier = :tier', ExpressionAttributeNames: {'#tier': 'tier'}, ExpressionAttributeValues: {':tier': {S: tier}}};
  return {TransactItems: [
    {ConditionCheck: {TableName, Key: key('ACCOUNT'), ...accountCondition}},
    {Update: {TableName, Key: key(monthKey(now)),
      UpdateExpression: 'SET #used = if_not_exists(#used, :zero) + :cost',
      ConditionExpression: 'attribute_not_exists(userId) OR (attribute_type(#used, :number) AND #used >= :zero AND #used <= :max)',
      ExpressionAttributeNames: {'#used': 'used'},
      ExpressionAttributeValues: {':zero': {N: '0'}, ':cost': {N: String(cost)}, ':max': {N: String(allowance - cost)}, ':number': {S: 'N'}}}}
  ]};
}
