// DynamoDB DocumentClient adapter: dedicated billing ledger + Knovi account row.
// Pass command constructors so this can be exercised with an in-memory fake.
import {randomUUID} from "node:crypto";
import {creditAccountUpdate} from "./credit-account.mjs";
export function createRepository({client,commands,table,creditTable,now=Date.now,uuid=randomUUID}) {
  if(!table||!creditTable||table===creditTable)throw Error("Separate ledger and credit tables required");
  const {GetCommand,UpdateCommand,TransactWriteCommand}=commands;
  const send=(Cmd,input)=>client.send(new Cmd(input));
  const get=async pk=>(await send(GetCommand,{TableName:table,Key:{pk},ConsistentRead:true})).Item;
  const userKey=subject=>{if(typeof subject!=="string"||!subject||subject.length>128)throw Error("Invalid subject");return "USER#"+subject;};
  const custKey=id=>{if(typeof id!=="string"||!/^cus_[A-Za-z0-9_]+$/.test(id))throw Error("Invalid customer");return "CUSTOMER#"+id;};
  const eventKey=id=>{if(typeof id!=="string"||!/^evt_[A-Za-z0-9_]+$/.test(id))throw Error("Invalid event");return "EVENT#"+id;};
  return {
    read:subject=>get(userKey(subject)),
    subjectForCustomer:async id=>(await get(custKey(id)))?.subject,
    async withUserLock(subject,fn) {
      const pk=userKey(subject), token=uuid(), expiry=now()+90000;
      await send(UpdateCommand,{TableName:table,Key:{pk},UpdateExpression:"SET leaseToken=:token, leaseExpires=:expiry",
        ConditionExpression:"attribute_not_exists(leaseToken) OR leaseExpires < :now",
        ExpressionAttributeValues:{":token":token,":expiry":expiry,":now":now()}});
      const fence=()=>({ConditionExpression:"leaseToken=:token AND leaseExpires > :now",ExpressionAttributeValues:{":token":token,":now":now()}});
      const fencedUpdate=(UpdateExpression,values={},names)=>{const f=fence();return {TableName:table,Key:{pk},UpdateExpression,...f,ExpressionAttributeValues:{...f.ExpressionAttributeValues,...values},...(names?{ExpressionAttributeNames:names}:{})};};
      const read=async()=>{const row=await get(pk);if(row?.leaseToken!==token||row.leaseExpires<=now())throw Error("Lease expired");return row};
      const tx={
        read,
        async bindCustomer(id){
          const row=await read();if(row.customer===id)return;
          if(row.customer)throw Error("Customer already bound");
          const u=fencedUpdate("SET customer=:customer",{":customer":id});
          u.ConditionExpression+=" AND attribute_not_exists(customer)";
          await send(TransactWriteCommand,{TransactItems:[{Update:u},{Put:{TableName:table,Item:{pk:custKey(id),subject},ConditionExpression:"attribute_not_exists(pk)"}}]});
        },
        async reserveCheckout(tier){
          const row=await read();if(row.checkout)return row.checkout;
          const checkout={id:uuid(),tier,createdAt:now()};
          const u=fencedUpdate("SET checkout=:checkout",{":checkout":checkout});u.ConditionExpression+=" AND attribute_not_exists(checkout)";
          await send(UpdateCommand,u);return checkout;
        },
        async attachSession(id,sessionId){
          const row=await read();
          if(row.checkout?.id!==id||row.checkout.sessionId&&row.checkout.sessionId!==sessionId)throw Error("Checkout operation mismatch");
          const u=fencedUpdate("SET checkout.sessionId=:session",{":session":sessionId,":id":id});
          u.ConditionExpression+=" AND checkout.id=:id";await send(UpdateCommand,u);
        },
        async clearCheckout(id){
          const row=await read();if(row.checkout?.id!==id)return;
          const u=fencedUpdate("REMOVE checkout",{":id":id});u.ConditionExpression+=" AND checkout.id=:id";
          await send(UpdateCommand,u);
        },
        async recordEvent(id,state,type,objectId,blocked=false){
          const row=await read(), key=eventKey(id);
          if(await get(key))return;
          const clear=type.startsWith("checkout.session.")&&
            ["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired"].includes(type)&&row.checkout?.sessionId===objectId;
          const updates="SET billingState=:state, lastEvent=:event, updatedAt=:updated"+(blocked?", blocked=:blocked":"")+(clear?" REMOVE checkout":"");
          const u=fencedUpdate(updates,{":state":state,":event":id,":updated":now(),...(blocked?{":blocked":true}:{})});
          const account=(await send(GetCommand,{TableName:creditTable,Key:{userId:subject,recordType:"ACCOUNT"},ConsistentRead:true,ProjectionExpression:"userId,recordType,#tier,manualTier,subscriptionTier",ExpressionAttributeNames:{"#tier":"tier"}})).Item;
          const creditUpdate=creditAccountUpdate({table:creditTable,subject,account,paidTier:state.tier});
          await send(TransactWriteCommand,{TransactItems:[{Update:u},{Put:{TableName:table,Item:{pk:key,subject,type},ConditionExpression:"attribute_not_exists(pk)"}},{Update:creditUpdate}]});
        }
      };
      try{return await fn(tx)}finally{try{await send(UpdateCommand,{TableName:table,Key:{pk},UpdateExpression:"REMOVE leaseToken, leaseExpires",ConditionExpression:"leaseToken=:token",ExpressionAttributeValues:{":token":token}})}catch{/* Never unlock another invocation's lease. */}}
    }
  };
}
