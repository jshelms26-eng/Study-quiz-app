// Compatible with existing Knovi ACCOUNT.tier reader. All writes are conditional.
// Billing keeps the original (manual) grant separate from subscription access.
// No monthly balance is modified and no credits are granted from a redirect.
const rank=Object.freeze({free:0,plus:1,pro:2,unlimited:3});
const checkTier=t=>{if(!Object.hasOwn(rank,t))throw Error("Unknown account tier");return t;};
const higher=(a,b)=>rank[checkTier(a)]>=rank[checkTier(b)]?a:b;
export function creditAccountUpdate({table,subject,account,paidTier}){
  if(!["free","plus","pro"].includes(paidTier))throw Error("Invalid subscription grant");
  if(typeof subject!=="string"||!subject||subject.length>128)throw Error("Invalid subject");
  let manual="free",guard="attribute_not_exists(userId)";
  const names={"#tier":"tier","#manual":"manualTier","#paid":"subscriptionTier"};
  const vals={":paid":paidTier};
  if(account){
    if(account.userId!==subject||account.recordType!=="ACCOUNT")throw Error("Wrong account");
    const previous=checkTier(account.tier);
    vals[":previous"]=previous;
    if(!Object.hasOwn(account,"manualTier")&&!Object.hasOwn(account,"subscriptionTier")){
      manual=previous;
      guard="#tier = :previous AND attribute_not_exists(#manual) AND attribute_not_exists(#paid)";
    }else{
      manual=checkTier(account.manualTier);
      const priorPaid=account.subscriptionTier;
      if(!["free","plus","pro"].includes(priorPaid)||previous!==higher(manual,priorPaid))throw Error("Manual account review required");
      vals[":priorManual"]=manual;vals[":priorPaid"]=priorPaid;
      guard="#tier = :previous AND #manual = :priorManual AND #paid = :priorPaid";
    }
  }
  vals[":manual"]=manual;vals[":effective"]=higher(manual,paidTier);
  return {TableName:table,Key:{userId:subject,recordType:"ACCOUNT"},ConditionExpression:guard,
    UpdateExpression:"SET #tier=:effective, #manual=:manual, #paid=:paid",
    ExpressionAttributeNames:names,ExpressionAttributeValues:vals};
}
