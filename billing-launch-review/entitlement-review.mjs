// Pure, offline review model. It cannot read or write any account, database, or payment service.
// Existing founder/beta access and subscription access are separate inputs from trusted server state.
const rank=Object.freeze({free:0,plus:1,pro:2,unlimited:3});
const allowances=Object.freeze({free:50,plus:500,pro:2000});
export function projectedEntitlement({manualTier="free",subscriptionTier="free",used}){
  if(!Object.hasOwn(rank,manualTier)||!Object.hasOwn(allowances,subscriptionTier))throw RangeError("Unrecognized entitlement");
  if(!Number.isSafeInteger(used)||used<0)throw RangeError("Invalid usage");
  const tier=rank[manualTier]>=rank[subscriptionTier]?manualTier:subscriptionTier;
  return {tier,allowance:tier==="unlimited"?null:allowances[tier],used,remaining:tier==="unlimited"?null:Math.max(0,allowances[tier]-used)};
}
