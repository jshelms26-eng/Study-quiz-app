// Server-side credit policy. Deployment requires schema and IAM verification.
export const ALLOWANCES = Object.freeze({free: 50, plus: 500, pro: 2000});
export const COSTS = Object.freeze({flashcards: 4, summary: 4, studyPlan: 6, tutor: 2, practiceExam: 10});
export const HOURLY_GENERATION_LIMIT = 30;
export const QUIZ = Object.freeze({5: 2, 8: 4, 10: 5, 20: 8});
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
export function quizDebit(args) { return featureDebit({...args, feature: 'quiz'}); }
function featureDebit({userId, accountTier, count, feature, now = new Date()}) {
  if (typeof userId !== 'string' || !userId.trim()) throw new TypeError('Missing verified subject');
  const tier = accountTier === null ? 'free' : accountTier;
  const cost = feature === 'quiz' ? quoteQuiz(count) : ['flashcards','summary','tutor','practiceExam','studyPlan'].includes(feature) ? COSTS[feature] : (() => { throw new RangeError('Unsupported feature'); })();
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

export function creditKey(userId, recordType) {
  return {userId: {S: userId}, recordType: {S: recordType}};
}

export function reserveQuiz(args) { return reserveFeature({...args, feature: 'quiz'}); }
export function reserveFlashcards(args) { return reserveFeature({...args, feature: 'flashcards'}); }
export function reserveSummary(args) { return reserveFeature({...args, feature: 'summary'}); }
export function reserveTutor(args) { return reserveFeature({...args, feature: 'tutor'}); }
export function reserveExam(args) { return reserveFeature({...args, feature: 'practiceExam'}); }
export function reservePlan(args) { return reserveFeature({...args, feature: 'studyPlan'}); }
function reserveFeature({userId, accountTier, count, feature, requestId, now = new Date()}) {
  if (typeof requestId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestId)) throw new RangeError('Invalid request ID');
  const cost = feature === 'quiz' ? quoteQuiz(count) : COSTS[feature];
  const month = monthKey(now);
  const reservation = 'REQUEST#' + requestId;
  const input = featureDebit({userId, accountTier, count, feature, now});
  input.TransactItems.push({Put: {TableName: 'estudioso-credits',
    Item: {...creditKey(userId, reservation), feature: {S: feature}, month: {S: month}, cost: {N: String(cost)}, createdAt: {S: now.toISOString()}, state: {S: 'RESERVED'}},
    ConditionExpression: 'attribute_not_exists(userId)'}});
  // Limit actual generation attempts even if their credit charges are refunded.
  const hour = now.toISOString().slice(0,13);
  input.TransactItems.push({Update:{TableName:'estudioso-credits',Key:creditKey(userId,'RATE#'+hour),
    UpdateExpression:'SET #attempts = if_not_exists(#attempts, :zero) + :one, expiresAt = :expiry',
    ConditionExpression:'attribute_not_exists(userId) OR (attribute_type(#attempts, :number) AND #attempts >= :zero AND #attempts < :limit)',
    ExpressionAttributeNames:{'#attempts':'attempts'},
    ExpressionAttributeValues:{':zero':{N:'0'},':one':{N:'1'},':limit':{N:String(HOURLY_GENERATION_LIMIT)},':number':{S:'N'},':expiry':{N:String(Math.floor(Date.parse(hour+':00:00Z')/1000)+86400)}}}});
  return {input, reservation, month, cost};
}

// Refund exactly once, to the original month, even if the month or tier has changed.
export function refundQuiz({userId, reservation, month, cost}) {
  return {TransactItems: [
    {Update: {TableName: 'estudioso-credits', Key: creditKey(userId, reservation),
      UpdateExpression: 'SET #state = :refunded',
      ConditionExpression: '#state = :reserved AND #month = :month AND #cost = :cost',
      ExpressionAttributeNames: {'#state': 'state', '#month': 'month', '#cost': 'cost'},
      ExpressionAttributeValues: {':reserved': {S: 'RESERVED'}, ':refunded': {S: 'REFUNDED'}, ':month': {S: month}, ':cost': {N: String(cost)}}}},
    {Update: {TableName: 'estudioso-credits', Key: creditKey(userId, month),
      UpdateExpression: 'SET #used = #used - :cost',
      ConditionExpression: '#used >= :cost',
      ExpressionAttributeNames: {'#used': 'used'},
      ExpressionAttributeValues: {':cost': {N: String(cost)}}}}
  ]};
}

export function completeReservation({userId,reservation,now=new Date()}) {
  return {TransactItems:[{Update:{TableName:'estudioso-credits',Key:creditKey(userId,reservation),
    UpdateExpression:'SET #state = :completed, completedAt = :time',
    ConditionExpression:'#state = :reserved',
    ExpressionAttributeNames:{'#state':'state'},
    ExpressionAttributeValues:{':reserved':{S:'RESERVED'},':completed':{S:'COMPLETED'},':time':{S:now.toISOString()}}}}]};
}
