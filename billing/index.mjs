import {DynamoDBClient,GetItemCommand,UpdateItemCommand} from '@aws-sdk/client-dynamodb';
import {SecretsManagerClient,GetSecretValueCommand} from '@aws-sdk/client-secrets-manager';
import {billingHandler} from './core.mjs';
const table='estudioso-credits';
const ddb=new DynamoDBClient({});
const secrets=new SecretsManagerClient({});
const key=(id,type)=>({userId:{S:id},recordType:{S:type}});
const conditional=e=>e?.name==='ConditionalCheckFailedException';
async function get(id,type){
 const {Item}=await ddb.send(new GetItemCommand({TableName:table,Key:key(id,type),ConsistentRead:true}));
 return Item?Object.fromEntries(Object.entries(Item).map(([k,v])=>[k,v.S??(v.N===undefined?undefined:Number(v.N))])):null;
}
async function update(id,type,expr,names,values,condition){
 return ddb.send(new UpdateItemCommand({TableName:table,Key:key(id,type),UpdateExpression:expr,ExpressionAttributeNames:names,ExpressionAttributeValues:values,ConditionExpression:condition}));
}
const db={
 account:id=>get(id,'ACCOUNT'),billing:id=>get(id,'STRIPE_BILLING'),
 async acquire(id,lock,until){
  try{await update(id,'STRIPE_BILLING','SET #lock=:l,#until=:u',{'#lock':'lockId','#until':'lockUntil'},{':l':{S:lock},':u':{N:String(until)},':now':{N:String(Math.floor(Date.now()/1000))}},'attribute_not_exists(#lock) OR #until < :now');return true;}
  catch(e){if(conditional(e))return false;throw e;}
 },
 async release(id,lock){
  try{await update(id,'STRIPE_BILLING','REMOVE #lock,#until',{'#lock':'lockId','#until':'lockUntil'},{':l':{S:lock}},'#lock=:l');}catch(e){if(!conditional(e))throw e;}
 },
 async setCustomer(id,customer){
  await update(id,'STRIPE_BILLING','SET #c=:c',{'#c':'customerId'},{':c':{S:customer}},'attribute_not_exists(#c) OR #c=:c');
 },
 async setTier(id,tier,source){
  const names={'#tier':'tier','#source':'billingSource'};
  const values={':tier':{S:tier},':source':{S:source}};
  let condition='#source=:source';
  if(tier!=='free'){condition='attribute_not_exists(#tier) OR #tier=:free OR #source=:source';values[':free']={S:'free'};}
  try{await update(id,'ACCOUNT','SET #tier=:tier,#source=:source',names,values,condition);}
  catch(e){if(!conditional(e))throw e;/* Complimentary membership remains unchanged. */}
 }
};
async function stripeApi(secret,method,path,params={},idempotencyKey){
 if(!path.startsWith('/') || path.includes('..'))throw new Error('Invalid Stripe path');
 const url=new URL('https://api.stripe.com/v1'+path);
 const data=new URLSearchParams(params);
 const headers={Authorization:'Bearer '+secret,'Stripe-Version':'2024-06-20'};
 if(method==='GET')url.search=data.toString();
 else headers['Content-Type']='application/x-www-form-urlencoded';
 if(idempotencyKey)headers['Idempotency-Key']=idempotencyKey;
 const r=await fetch(url,{method,headers,...(method==='GET'?{}:{body:data}),signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw new Error('Stripe request failed');
 return r.json();
}
let cached;
async function getSecrets(){
 if(cached?.until>Date.now())return cached.data;
 const res=await secrets.send(new GetSecretValueCommand({SecretId:process.env.STRIPE_SECRET_ARN}));
 const data=JSON.parse(res.SecretString||'{}');
 cached={data,until:Date.now()+60000};
 return data;
}
export async function handler(event){
 if(process.env.BILLING_ENABLED!=='true')return {statusCode:503,headers:{'content-type':'application/json'},body:JSON.stringify({error:'Billing is not enabled.'})};
 try{
 const secret=await getSecrets();
 const config={enabled:true,table,secret:secret.stripeSecretKey,webhookSecret:secret.stripeWebhookSecret,
   prices:{plus:process.env.PLUS_PRICE_ID,pro:process.env.PRO_PRICE_ID},origin:'https://studyknovi.app',
   issuer:process.env.COGNITO_ISSUER,clientId:process.env.COGNITO_CLIENT_ID};
 return billingHandler({config,db,stripe:(...args)=>stripeApi(config.secret,...args)})(event);
 }catch{return {statusCode:503,headers:{'content-type':'application/json'},body:JSON.stringify({error:'Billing is temporarily unavailable.'})};}
}
