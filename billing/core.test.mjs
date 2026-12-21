import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {billingHandler,verifyWebhook} from './core.mjs';
const uid='12345678-1234-1234-1234-123456789abc';
const now=1700000000000;
const config={enabled:true,table:'estudioso-credits',secret:'sk_live_FAKE_TEST_FIXTURE',webhookSecret:'whsec_FAKE_TEST_FIXTURE',prices:{plus:'price_plus',pro:'price_pro'},origin:'https://studyknovi.app',issuer:'issuer',clientId:'client'};
function fixture({tier='free',billingSource,subs=[],invoiceStatus='paid',enabled=true}={}){
 let account={tier,billingSource,unrelated:'keep'};
 let customer={id:'cus_abc',livemode:true,metadata:{knovi_user_id:uid}};
 let billing={customerId:customer.id}, writes=0, calls=[];
 const db={account:async()=>account,billing:async()=>billing,acquire:async()=>true,release:async()=>{},setCustomer:async(id,c)=>{billing={customerId:c}},setTier:async(id,t,source)=>{if(account.billingSource===source||(account.tier==='free'&&t!=='free')){account={...account,tier:t,billingSource:source};writes++;}}};
 const stripe=async(method,path,params)=>{calls.push({method,path,params});
 if(path==='/customers/cus_abc')return customer;
 if(path==='/subscriptions')return {data:subs,has_more:false};
 if(path==='/invoices/in_abc')return {livemode:true,status:invoiceStatus};
 if(path==='/prices/price_pro')return {livemode:true,currency:'usd',active:true,type:'recurring',unit_amount:599,recurring:{interval:'month',interval_count:1}};
 if(path==='/checkout/sessions'&&method==='GET')return {data:[],has_more:false};
 if(path==='/checkout/sessions'&&method==='POST')return {livemode:true,url:'https://checkout.stripe.com/pay/mock'};
 throw Error('Unexpected request '+path);
 };
 return {handler:billingHandler({config:{...config,enabled},db,stripe,now:()=>now}),account:()=>account,writes:()=>writes,calls};
}
const jwt={token_use:'id',aud:'client',iss:'issuer',sub:uid,email_verified:'true'};
const browser=(route,body={},claims=jwt)=>({routeKey:'POST '+route,body:JSON.stringify(body),headers:{origin:config.origin},requestContext:{authorizer:{jwt:{claims}}}});
function event(type='customer.subscription.updated',live=true){
 const body=JSON.stringify({type,livemode:live,data:{object:{customer:'cus_abc'}}});
 const t=String(now/1000),sig=createHmac('sha256',config.webhookSecret).update(t+'.'+body).digest('hex');
 return {routeKey:'POST /webhook',body,headers:{'stripe-signature':'t='+t+',v1='+sig}};
}
const sub={livemode:true,status:'active',latest_invoice:'in_abc',items:{data:[{quantity:1,price:{id:'price_pro'}}],has_more:false}};
test('disabled checkout cannot create payment',async()=>{const f=fixture({enabled:false});assert.equal((await f.handler(browser('/checkout',{plan:'pro'}))).statusCode,503);assert.equal(f.calls.length,0)});
test('requires verified Cognito identity',async()=>{const f=fixture();assert.equal((await f.handler(browser('/checkout',{plan:'pro'},{...jwt,email_verified:'false'}))).statusCode,401);assert.equal(f.calls.length,0)});
test('rejects unknown plan',async()=>{const f=fixture();assert.equal((await f.handler(browser('/checkout',{plan:'owner'}))).statusCode,400)});
test('checkout creates subscription at server-controlled price',async()=>{const f=fixture();assert.equal((await f.handler(browser('/checkout',{plan:'pro',price:'price_fake'}))).statusCode,200);const c=f.calls.find(x=>x.method==='POST'&&x.path==='/checkout/sessions');assert.equal(c.params['line_items[0][price]'],'price_pro');assert.equal(f.writes(),0)});
test('signed paid event upgrades once without touching other attributes',async()=>{const f=fixture({subs:[sub]});assert.equal((await f.handler(event())).statusCode,200);assert.equal(f.account().tier,'pro');assert.equal(f.account().unrelated,'keep');assert.equal((await f.handler(event())).statusCode,200);assert.equal(f.account().tier,'pro')});
test('unpaid invoice does not grant Pro',async()=>{const f=fixture({subs:[sub],invoiceStatus:'open'});assert.equal((await f.handler(event())).statusCode,200);assert.equal(f.account().tier,'free')});
test('cancellation downgrades Stripe-managed account only',async()=>{const f=fixture({tier:'pro',billingSource:'stripe'});assert.equal((await f.handler(event('customer.subscription.deleted'))).statusCode,200);assert.equal(f.account().tier,'free')});
test('complimentary beta tier untouched',async()=>{const f=fixture({tier:'pro'});assert.equal((await f.handler(event())).statusCode,200);assert.equal(f.account().tier,'pro');assert.equal(f.writes(),0);assert.equal((await f.handler(browser('/checkout',{plan:'plus'}))).statusCode,409)});
test('invalid signature rejected',async()=>{const f=fixture();const e=event();e.body+=' ';assert.equal((await f.handler(e)).statusCode,400);assert.equal(f.calls.length,0)});
test('test-mode event refused',async()=>{const f=fixture();assert.equal((await f.handler(event('invoice.paid',false))).statusCode,400);assert.equal(f.calls.length,0)});
test('status returns monthly credit allowance',async()=>{const f=fixture({tier:'pro'});const result=await f.handler(browser('/status'));assert.equal(JSON.parse(result.body).credits,2000)});
