import {test} from "node:test";
import assert from "node:assert/strict";
import {createRepository} from "./repository.mjs";
class GetCommand{constructor(input){this.input=input}}
class UpdateCommand{constructor(input){this.input=input}}
class TransactWriteCommand{constructor(input){this.input=input}}
const commands={GetCommand,UpdateCommand,TransactWriteCommand};
const clone=v=>v===undefined?undefined:structuredClone(v);
// A deterministic fake of the exact operations this adapter sends, not a DynamoDB emulator.
function fake(){
  const map=new Map(),calls=[];
  function update(input){
    if(input.TableName==="credits"){
      const key=input.Key.userId+"#"+input.Key.recordType, row=map.get(key)||{...input.Key};
      const v=input.ExpressionAttributeValues;
      if(input.ConditionExpression==="attribute_not_exists(userId)"&&map.has(key))throw Error("account exists");
      if(v[":previous"]!==undefined&&row.tier!==v[":previous"])throw Error("account changed");
      if(v[":priorManual"]!==undefined&&(row.manualTier!==v[":priorManual"]||row.subscriptionTier!==v[":priorPaid"]))throw Error("account changed");
      Object.assign(row,{tier:v[":effective"],manualTier:v[":manual"],subscriptionTier:v[":paid"]});map.set(key,row);return;
    }
    assert.equal(input.TableName,"billing");
    const row=map.get(input.Key.pk)||{...input.Key};
    const v=input.ExpressionAttributeValues||{},expr=input.UpdateExpression;
    if(expr.startsWith("SET leaseToken")){
      if(row.leaseToken&&row.leaseExpires>=v[":now"])throw Error("busy");
      row.leaseToken=v[":token"];row.leaseExpires=v[":expiry"];
    }else{
      if(row.leaseToken!==v[":token"]||(v[":now"]!==undefined&&row.leaseExpires<=v[":now"]))throw Error("fence");
      if(expr.startsWith("SET customer")){if(row.customer)throw Error("exists");row.customer=v[":customer"];}
      else if(expr==="SET checkout=:checkout"){if(row.checkout)throw Error("exists");row.checkout=clone(v[":checkout"]);}
      else if(expr==="SET checkout.sessionId=:session"){if(row.checkout.id!==v[":id"])throw Error("mismatch");row.checkout.sessionId=v[":session"];}
      else if(expr==="REMOVE checkout"){if(row.checkout.id!==v[":id"])throw Error("mismatch");delete row.checkout;}
      else if(expr.startsWith("SET billingState")){row.billingState=clone(v[":state"]);row.lastEvent=v[":event"];if(v[":blocked"])row.blocked=true;if(expr.endsWith("REMOVE checkout"))delete row.checkout;}
      else if(expr==="REMOVE leaseToken, leaseExpires"){delete row.leaseToken;delete row.leaseExpires;}
      else throw Error("Unknown operation");
    }
    map.set(row.pk,row);
  }
  return {map,calls,client:{async send(cmd){
    calls.push(cmd);
    const x=cmd.input;
    if(cmd instanceof GetCommand){assert.equal(x.ConsistentRead,true);return {Item:clone(map.get((x.Key.pk??(x.Key.userId+"#"+x.Key.recordType))))}}
    if(cmd instanceof UpdateCommand){update(x);return {}}
    if(cmd instanceof TransactWriteCommand){
      const before=clone(map);try{for(const t of x.TransactItems){if(t.Put){if(map.has(t.Put.Item.pk))throw Error("duplicate");map.set(t.Put.Item.pk,clone(t.Put.Item))}else update(t.Update)}}catch(e){map.clear();for(const [k,v] of before)map.set(k,v);throw e}return {};
    }
    throw Error("Unknown command");
  }}};
}
test("separate tables required",()=>assert.throws(()=>createRepository({client:{},commands,table:"same",creditTable:"same"}),/Separate/));
test("bind customer uniquely, reserve one stable checkout, store duplicate event once",async()=>{
  const f=fake();let n=0;const repo=createRepository({client:f.client,commands,table:"billing",creditTable:"credits",uuid:()=>String(++n)});
  await repo.withUserLock("subject",async tx=>{
    await tx.bindCustomer("cus_test");
    const op=await tx.reserveCheckout("plus");
    assert.deepEqual(await tx.reserveCheckout("pro"),op);
    await tx.attachSession(op.id,"cs_test");
  });
  assert.equal(await repo.subjectForCustomer("cus_test"),"subject");
  await assert.rejects(repo.withUserLock("other",tx=>tx.bindCustomer("cus_test")),/duplicate/);
  assert.equal((await repo.read("other")).customer,undefined);
  await repo.withUserLock("subject",async tx=>{
    await tx.recordEvent("evt_1",{tier:"plus"},"checkout.session.completed","cs_test");
    await tx.recordEvent("evt_1",{tier:"free"},"checkout.session.completed","cs_test");
  });
  const row=await repo.read("subject");
  assert.equal(row.checkout,undefined);assert.equal(row.billingState.tier,"plus");assert.equal(f.map.get("subject#ACCOUNT").tier,"plus");
});
test("expired lease cannot overwrite a newer invocation; release is fenced",async()=>{
  const f=fake();let n=0,time=0;const repo=createRepository({client:f.client,commands,table:"billing",creditTable:"credits",uuid:()=>String(++n),now:()=>time});
  await repo.withUserLock("subject",async tx=>{
    await assert.rejects(repo.withUserLock("subject",async()=>{}),/busy/);
    time=91000;
    await repo.withUserLock("subject",async next=>{await next.bindCustomer("cus_new")});
    await assert.rejects(tx.reserveCheckout("plus"),/Lease expired/);
  });
  assert.equal((await repo.read("subject")).customer,"cus_new");
});

test("event receipt and actual account mapping commit together; preserves founder and monthly usage",async()=>{
  const f=fake();const repo=createRepository({client:f.client,commands,table:"billing",creditTable:"credits"});
  f.map.set("subject#ACCOUNT",{userId:"subject",recordType:"ACCOUNT",tier:"unlimited"});
  f.map.set("subject#BALANCE#2026-12",{used:37});
  await repo.withUserLock("subject",async tx=>{await tx.bindCustomer("cus_test");await tx.recordEvent("evt_1",{tier:"plus"},"invoice.paid","in_1");});
  await repo.withUserLock("subject",async tx=>tx.recordEvent("evt_2",{tier:"free"},"customer.subscription.deleted","sub_1"));
  assert.equal(f.map.get("subject#ACCOUNT").tier,"unlimited");
  assert.equal(f.map.get("subject#ACCOUNT").subscriptionTier,"free");
  assert.equal(f.map.get("subject#BALANCE#2026-12").used,37);
  const row=f.map.get("subject#ACCOUNT");row.tier="pro";
  await assert.rejects(repo.withUserLock("subject",async tx=>tx.recordEvent("evt_3",{tier:"plus"},"invoice.paid","in_2")),/manual account review/i);
  assert.equal(f.map.has("EVENT#evt_3"),false);
});
