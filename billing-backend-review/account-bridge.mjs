// Production-schema compatibility review. Only synthetic IDs and a mock table
// are accepted. No AWS SDK, credentials, payment calls, or live writes.
const TABLE = 'knovi-credits-review-fixture';
const allowances = {free:50,plus:500,pro:2000,unlimited:null};
const rank = {free:0,plus:1,pro:2,unlimited:3};
const S = value => ({S:value});
const N = value => ({N:String(value)});
const tier = value => {
  if (!Object.hasOwn(rank,value)) throw Error('Invalid tier');
  return value;
};
const revision = value => {
  if (!Number.isSafeInteger(value)||value<0) throw Error('Invalid revision');
  return value;
};
const maxTier=(a,b)=>rank[tier(a)]>=rank[tier(b)]?a:b;
export function planAccountBridge({subject,account,snapshot}) {
  if (typeof subject!=='string'||!/^synthetic-[a-z0-9-]{1,90}$/.test(subject)) throw Error('Synthetic subject required');
  if (snapshot?.sandbox!==true||snapshot.subject!==subject) throw Error('Wrong snapshot environment or subject');
  if (!['free','plus','pro'].includes(snapshot.tier)) throw Error('Invalid paid grant');
  if (typeof snapshot.eventId!=='string'||!/^evt_test_[A-Za-z0-9_]{1,90}$/.test(snapshot.eventId)) throw Error('Synthetic event required');
  const next=revision(snapshot.revision);
  if(next===0)throw Error('Missing snapshot revision');
  let manual='free', paid='free', previous=0, effective='free';
  const names={'#tier':'tier','#manual':'manualTier','#paid':'subscriptionTier','#rev':'subscriptionRevision'};
  const values={':paid':S(snapshot.tier),':next':N(next)};
  const key={userId:S(subject),recordType:S('ACCOUNT')};
  let guard;
  if(account===null) {
    guard='attribute_not_exists(userId)';
  } else {
    if(account.userId?.S!==subject||account.recordType?.S!=='ACCOUNT')throw Error('Wrong account row');
    effective=tier(account.tier?.S);
    values[':previousTier']=S(effective);
    // Initial migration preserves whatever tier the existing account has as a manual grant.
    const legacy=['manualTier','subscriptionTier','subscriptionRevision'].every(k=>!Object.hasOwn(account,k));
    if(legacy) {
      manual=effective;
      guard='#tier = :previousTier AND attribute_not_exists(#manual) AND attribute_not_exists(#paid) AND attribute_not_exists(#rev)';
    } else {
      manual=tier(account.manualTier?.S);
      paid=tier(account.subscriptionTier?.S);
      const stored=account.subscriptionRevision?.N;
      if(typeof stored!=='string'||!/^(0|[1-9][0-9]*)$/.test(stored))throw Error('Invalid stored revision');
      previous=revision(Number(stored));
      if(paid==='unlimited'||effective!==maxTier(manual,paid))throw Error('Account changed outside reconciliation; manual review required');
      if(next<previous)return {status:'stale'};
      if(next===previous) {
        if(paid!==snapshot.tier)throw Error('Conflicting snapshot revision');
        return {status:'unchanged'};
      }
      guard='#tier = :previousTier AND #manual = :priorManual AND #paid = :priorPaid AND #rev = :priorRevision';
      Object.assign(values,{':priorManual':S(manual),':priorPaid':S(paid),':priorRevision':N(previous)});
    }
  }
  const newTier=maxTier(manual,snapshot.tier);
  Object.assign(values,{':manual':S(manual),':tier':S(newTier)});
  return {status:'planned',effectiveTier:newTier,allowance:allowances[newTier],
    transaction:{TransactItems:[
      {Update:{TableName:TABLE,Key:key,
        UpdateExpression:'SET #tier=:tier, #manual=:manual, #paid=:paid, #rev=:next',
        ConditionExpression:guard,ExpressionAttributeNames:names,ExpressionAttributeValues:values}},
      {Put:{TableName:TABLE,Item:{userId:S(subject),recordType:S('BILLING_EVENT#'+snapshot.eventId),
        snapshotRevision:N(next),subscriptionTier:S(snapshot.tier)},ConditionExpression:'attribute_not_exists(userId)'}}
    ]}
  };
}
