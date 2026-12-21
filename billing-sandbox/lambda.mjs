// Deploy as TWO separate functions/handlers with a dedicated sandbox IAM role.
// Never give either function permission on the existing production credits table.
import StripeClient from "stripe";
import {SecretsManagerClient,GetSecretValueCommand} from "@aws-sdk/client-secrets-manager";
import {DynamoDBClient} from "@aws-sdk/client-dynamodb";
import {DynamoDBDocumentClient,GetCommand,UpdateCommand,TransactWriteCommand} from "@aws-sdk/lib-dynamodb";
import {createPublicKey,verify} from "node:crypto";
import {createBilling} from "./core.mjs";
import {createRepository} from "./repository.mjs";
const issuer=process.env.KNOVI_COGNITO_ISSUER;
const clientId=process.env.KNOVI_COGNITO_CLIENT_ID;
const sandboxOrigin=process.env.KNOVI_SANDBOX_ORIGIN;
const account=process.env.KNOVI_SANDBOX_ACCOUNT;
const allow=new Set((process.env.KNOVI_SANDBOX_SUBJECTS||"").split(",").map(x=>x.trim()).filter(Boolean));
let cache, expires=0, jwks, jwksExpiry=0;
const respond=(statusCode,body)=>({statusCode,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"},body:JSON.stringify(body)});
function enabled(){return process.env.KNOVI_SANDBOX_ENABLED==="true" && /^https:\/\/cognito-idp\.[a-z0-9-]+\.amazonaws\.com\/[\w-]+$/.test(issuer||"") && !!clientId && !!sandboxOrigin && !!account && allow.size>0;}
async function services(){
  if(!enabled())throw Error("Sandbox disabled");
  if(cache&&expires>Date.now())return cache;
  const sm=new SecretsManagerClient({});
  const secret=await sm.send(new GetSecretValueCommand({SecretId:"knovi/billing-sandbox"}));
  const cfg=JSON.parse(secret.SecretString||"{}");
  if(!/^rk_test_[A-Za-z0-9]+$/.test(cfg.stripeKey||"")||!/^whsec_[A-Za-z0-9]+$/.test(cfg.webhookSecret||""))throw Error("Sandbox restricted credentials required");
  const stripe=new StripeClient(cfg.stripeKey,{apiVersion:"2026-11-18.endive",timeout:8000,maxNetworkRetries:1});
  const repository=createRepository({client:DynamoDBDocumentClient.from(new DynamoDBClient({})),commands:{GetCommand,UpdateCommand,TransactWriteCommand}});
  cache={billing:createBilling({stripe,repository,allowedSubjects:allow,sandboxAccount:account,sandboxOrigin}),webhookSecret:cfg.webhookSecret};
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
  if(claims.iss!==issuer||claims.token_use!=="id"||claims.aud!==clientId||!Number.isFinite(claims.exp)||claims.exp<=now||claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>now)||!allow.has(claims.sub))throw Error("Invalid session");
  return claims.sub;
}
function rawBody(event,limit){
  if(event?.requestContext?.http?.method!=="POST"||typeof event.body!=="string"||Buffer.byteLength(event.body)>Math.ceil(limit*4/3)+4)throw Error("Invalid request");
  const raw=Buffer.from(event.body,event.isBase64Encoded?"base64":"utf8");
  if(raw.length>limit)throw Error("Message too large");return raw;
}
export async function api(event){
  if(!enabled())return respond(404,{sandbox:false});
  let body,subject;
  try{body=JSON.parse(rawBody(event,32768));subject=await authenticate(body.idToken)}catch{return respond(401,{error:"Sandbox access unavailable"})}
  try{
    const {billing}=await services();
    if(body.action==="billing_sandbox_status")return respond(200,await billing.status(subject));
    if(body.action==="billing_sandbox_checkout")return respond(200,await billing.checkout(subject,body.tier));
    if(body.action==="billing_sandbox_portal")return respond(200,await billing.portal(subject));
    return respond(400,{error:"Unsupported action"});
  }catch{return respond(503,{error:"Test billing unavailable. Refresh before retrying."})}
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
