// Candidate runtime. No deployment configuration or credentials are included.
import StripeClient from "stripe";
import {SecretsManagerClient,GetSecretValueCommand} from "@aws-sdk/client-secrets-manager";
import {DynamoDBClient} from "@aws-sdk/client-dynamodb";
import {DynamoDBDocumentClient,GetCommand,UpdateCommand,TransactWriteCommand} from "@aws-sdk/lib-dynamodb";
import {createPublicKey,verify} from "node:crypto";
import {createBilling} from "./core.mjs";
import {createRepository} from "./repository.mjs";
const issuer=process.env.KNOVI_COGNITO_ISSUER;
const clientId=process.env.KNOVI_COGNITO_CLIENT_ID;
const origin=process.env.KNOVI_BILLING_ORIGIN;
const account=process.env.KNOVI_BILLING_ACCOUNT;
const mode=process.env.KNOVI_BILLING_MODE;
const allow=new Set((process.env.KNOVI_BILLING_TEST_SUBJECTS||"").split(",").map(x=>x.trim()).filter(Boolean));
const allowSubject=s=>typeof s==="string"&&s.length>0&&s.length<=128&&(mode==="live"||allow.has(s));
let cache, expires=0, jwks, jwksExpiry=0;
const respond=(statusCode,body)=>({statusCode,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"},body:JSON.stringify(body)});
function enabled(){return process.env.KNOVI_BILLING_ENABLED==="true" && ["sandbox","live"].includes(mode) &&
  /^https:\/\/cognito-idp\.[a-z0-9-]+\.amazonaws\.com\/[\w-]+$/.test(issuer||"") &&
  !!clientId && !!origin && /^acct_[A-Za-z0-9]+$/.test(account||"") &&
  (mode==="live"?origin==="https://studyknovi.app":allow.size>0&&origin!=="https://studyknovi.app");}
async function services(){
  if(!enabled())throw Error("Billing disabled");
  if(cache&&expires>Date.now())return cache;
  const live=mode==="live";
  const sm=new SecretsManagerClient({});
  const secret=await sm.send(new GetSecretValueCommand({SecretId:live?"knovi/billing-production":"knovi/billing-sandbox-candidate"}));
  const cfg=JSON.parse(secret.SecretString||"{}");
  // Environment mismatch or unreviewed tax policy is rejected. No fallback to another account.
  const expectedPrefix=live?"rk_live_":"rk_test_";
  if(typeof cfg.stripeKey!=="string"||!cfg.stripeKey.startsWith(expectedPrefix)||!/^whsec_[A-Za-z0-9]+$/.test(cfg.webhookSecret||"")||typeof cfg.taxEnabled!=="boolean")throw Error("Billing configuration unavailable");
  const stripe=new StripeClient(cfg.stripeKey,{apiVersion:"2026-11-18.endive",timeout:8000,maxNetworkRetries:1});
  const repository=createRepository({client:DynamoDBDocumentClient.from(new DynamoDBClient({})),commands:{GetCommand,UpdateCommand,TransactWriteCommand},
    table:live?"knovi-billing-production":"knovi-billing-candidate",creditTable:live?"estudioso-credits":"knovi-credits-candidate"});
  const config={live,plans:{plus:{price:cfg.plusPrice,amount:299,allowance:500},pro:{price:cfg.proPrice,amount:599,allowance:2000}},portalConfiguration:cfg.portalConfiguration,taxEnabled:cfg.taxEnabled};
  cache={billing:createBilling({stripe,repository,allowSubject,expectedAccount:account,origin,config}),webhookSecret:cfg.webhookSecret};
  expires=Date.now()+300000;
  return cache;
}
async function authenticate(token){
  if(typeof token!=="string"||token.length>16000)throw Error("Invalid session");
  const parts=token.split(".");
  if(parts.length!==3||parts.some(p=>!/^[A-Za-z0-9_-]+$/.test(p)))throw Error("Invalid session");
  const header=JSON.parse(Buffer.from(parts[0],"base64url"));
  if(header.alg!=="RS256"||typeof header.kid!=="string")throw Error("Invalid session");
  if(!jwks||Date.now()>=jwksExpiry){
    const r=await fetch(issuer+"/.well-known/jwks.json",{signal:AbortSignal.timeout(5000)});
    if(!r.ok)throw Error("JWKS unavailable");
    jwks=new Map((await r.json()).keys.filter(k=>k.kty==="RSA"&&k.alg==="RS256"&&k.use==="sig").map(k=>[k.kid,createPublicKey({key:k,format:"jwk"})]));
    jwksExpiry=Date.now()+300000;
  }
  const key=jwks.get(header.kid);
  if(!key||!verify("RSA-SHA256",Buffer.from(parts[0]+"."+parts[1]),key,Buffer.from(parts[2],"base64url")))throw Error("Invalid session");
  const claims=JSON.parse(Buffer.from(parts[1],"base64url"));
  const now=Math.floor(Date.now()/1000);
  if(claims.iss!==issuer||claims.token_use!=="id"||claims.aud!==clientId||!Number.isFinite(claims.exp)||claims.exp<=now||claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>now)||!allowSubject(claims.sub))throw Error("Invalid session");
  return claims.sub;
}
function rawBody(event,limit){
  if(event?.requestContext?.http?.method!=="POST"||typeof event.body!=="string"||Buffer.byteLength(event.body)>Math.ceil(limit*4/3)+4)throw Error("Invalid request");
  const raw=Buffer.from(event.body,event.isBase64Encoded?"base64":"utf8");
  if(raw.length>limit)throw Error("Message too large");return raw;
}
export async function api(event){
  if(!enabled())return respond(404,{billingEnabled:false});
  let body,subject;
  try{body=JSON.parse(rawBody(event,32768));subject=await authenticate(body.idToken)}catch{return respond(401,{error:"Billing access unavailable"})}
  try{
    const {billing}=await services();
    if(body.action==="billing_status")return respond(200,await billing.status(subject));
    if(body.action==="billing_checkout")return respond(200,await billing.checkout(subject,body.tier));
    if(body.action==="billing_portal")return respond(200,await billing.portal(subject));
    return respond(400,{error:"Unsupported action"});
  }catch{return respond(503,{error:"Billing unavailable. Refresh before retrying."})}
}
export async function webhook(event){
  if(!enabled())return respond(404,{});
  let raw,signature;
  try{raw=rawBody(event,1048576);signature=event.headers?.["stripe-signature"];if(typeof signature!=="string")throw Error("Missing signature")}catch{return respond(400,{error:"Invalid webhook"})}
  try{
    const {billing,webhookSecret}=await services();
    return respond(200,await billing.webhook(raw,signature,webhookSecret));
  }catch(e){return respond(e?.type==="StripeSignatureVerificationError"?400:503,{error:"Webhook rejected"})}
}
