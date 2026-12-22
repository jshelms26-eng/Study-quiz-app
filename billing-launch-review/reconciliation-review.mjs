// Offline-only application entitlement integration, using synthetic account records.
// No payment provider, AWS client, credentials, network requests, or live-mode path.
import { projectedEntitlement } from './entitlement-review.mjs';

const requireInt = (n, label) => {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(label);
};
const requireSubject = value => {
  if (typeof value !== 'string' || !/^synthetic-[a-z0-9-]{1,90}$/.test(value))
    throw new Error('Review fixtures must use synthetic subjects');
};
const month = date => {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new Error('Invalid date');
  return date.toISOString().slice(0, 7);
};

// A revision is allocated by the authoritative reconciliation service under its user lock,
// NOT by event creation time, browser payload, or delivery order.
export function planReconciliation(account, snapshot) {
  requireSubject(account.subject);
  if (snapshot.sandbox !== true || snapshot.subject !== account.subject)
    throw new Error('Snapshot is not from the same synthetic sandbox account');
  requireInt(account.subscriptionRevision, 'Invalid account revision');
  requireInt(snapshot.revision, 'Invalid snapshot revision');
  if (snapshot.revision === 0) throw new Error('Missing reconciliation revision');
  if (!['free', 'plus', 'pro'].includes(snapshot.tier)) throw new Error('Invalid subscription tier');
  if (typeof snapshot.eventId !== 'string' || !/^evt_test_[a-zA-Z0-9_]+$/.test(snapshot.eventId))
    throw new Error('Synthetic event required');
  if (snapshot.revision < account.subscriptionRevision) return null;
  if (snapshot.revision === account.subscriptionRevision) {
    if (snapshot.tier !== account.subscriptionTier) throw new Error('Conflicting revision');
    return null;
  }

  // Store the paid grant separately: never overwrite an existing manual grant or usage record.
  const effective = projectedEntitlement({
    manualTier: account.manualTier, subscriptionTier: snapshot.tier, used: 0
  }).tier;
  return Object.freeze({
    subject: account.subject,
    expectedAccountVersion: account.version,
    priorSubscriptionRevision: account.subscriptionRevision,
    eventId: snapshot.eventId,
    paidTier: snapshot.tier,
    subscriptionRevision: snapshot.revision,
    effectiveTier: effective
  });
}

export function createSyntheticLedger(subject, manualTier = 'free') {
  requireSubject(subject);
  projectedEntitlement({manualTier, subscriptionTier:'free', used:0});
  let account = {subject, manualTier, subscriptionTier:'free', subscriptionRevision:0, version:0};
  const usage = new Map(), processed = new Map(), charges = new Map();
  const read = () => ({...account});
  const balance = (date) => projectedEntitlement({
    manualTier: account.manualTier, subscriptionTier: account.subscriptionTier,
    used: usage.get(month(date)) ?? 0
  });
  return {
    read, balance,
    // Simulates atomic event receipt + entitlement update with a compare-and-swap.
    commit(plan) {
      if (plan === null) return 'unchanged';
      if (plan.subject !== subject) throw new Error('Wrong account');
      const receipt = processed.get(plan.eventId);
      if (receipt) {
        if (receipt.paidTier !== plan.paidTier) throw new Error('Conflicting duplicate event');
        return 'duplicate';
      }
      if (plan.expectedAccountVersion !== account.version ||
          plan.priorSubscriptionRevision !== account.subscriptionRevision) return 'retry';
      const expected = planReconciliation(account, {
        sandbox:true, subject, tier:plan.paidTier, revision:plan.subscriptionRevision, eventId:plan.eventId
      });
      if (!expected || expected.effectiveTier !== plan.effectiveTier) throw new Error('Invalid write plan');
      account = {...account, subscriptionTier: plan.paidTier,
        subscriptionRevision:plan.subscriptionRevision, version:account.version+1};
      processed.set(plan.eventId, {...plan});
      return 'applied';
    },
    setManualTier(tier) {
      projectedEntitlement({manualTier:tier, subscriptionTier:account.subscriptionTier,used:0});
      account = {...account, manualTier:tier, version:account.version+1};
    },
    // Emulates credit debits using only server-derived effective tier.
    consume(date, requestId, cost) {
      requireInt(cost, 'Invalid cost');
      if (!cost || typeof requestId !== 'string' || !requestId) throw new Error('Invalid charge');
      const period = month(date), prior = charges.get(requestId);
      if (prior) {
        if (prior.cost !== cost || prior.period !== period) throw new Error('Conflicting charge');
        return 'duplicate';
      }
      const status = balance(date);
      if (status.remaining !== null && status.remaining < cost) return 'insufficient';
      const debit = status.allowance === null ? 0 : cost;
      requireInt(status.used + debit, 'Usage overflow');
      usage.set(period, status.used + debit);
      charges.set(requestId, {cost, period, debit, refunded:false});
      return 'applied';
    },
    refund(requestId) {
      const record = charges.get(requestId);
      if (!record || record.refunded) return 'unchanged';
      usage.set(record.period, usage.get(record.period) - record.debit);
      record.refunded = true;
      return 'applied';
    }
  };
}
