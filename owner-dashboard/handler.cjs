"use strict";
const {createPublicKey,verify}=require("node:crypto");
const ISS="https://cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x";
const AUD="3rnfhleib6217ns4gdoit1edb1";
const OWNER=process.env.OWNER_SUB;
const OWNER_EMAIL=process.env.OWNER_EMAIL;
const POOL="us-east-2_cdV52773x";
const TABLE="estudioso-credits";
const allowed=new Set(["free","plus","pro","unlimited"]);
function response(statusCode,data){return {statusCode,headers:{"content-type":"application/json","cache-control":"no-store, private","x-content-type-options":"nosniff"},body:JSON.stringify(data)};}
let cachedKeys, expires=0;
async function keys(force=false){
 if(!force&&cachedKeys&&Date.now()<expires)return cachedKeys;
 const r=await fetch(ISS+"/.well-known/jwks.json",{signal:AbortSignal.timeout(5000)});
 if(!r.ok)throw Error("key lookup");
 const j=await r.json();if(!Array.isArray(j.keys))throw Error("keys");
 cachedKeys=j.keys;expires=Date.now()+3600000;return cachedKeys;
}
async function authorize(token,getKeys=keys,now=Date.now()){
 try{
  if(typeof token!=="string"||token.length>16000)return false;
  const p=token.split(".");if(p.length!==3)return false;
  const h=JSON.parse(Buffer.from(p[0],"base64url")),c=JSON.parse(Buffer.from(p[1],"base64url"));
  if(!OWNER||!OWNER_EMAIL||h.alg!=="RS256"||typeof h.kid!=="string"||c.iss!==ISS||c.aud!==AUD||c.token_use!=="id"||c.sub!==OWNER||c.email!==OWNER_EMAIL||c.email_verified!==true||!Number.isFinite(c.exp)||c.exp*1000<=now||!Number.isFinite(c.iat)||c.iat*1000>now+60000)return false;
  let key=(await getKeys(false)).find(k=>k.kid===h.kid&&k.kty==="RSA"&&k.use==="sig"&&k.alg==="RS256");
  if(!key)key=(await getKeys(true)).find(k=>k.kid===h.kid&&k.kty==="RSA"&&k.use==="sig"&&k.alg==="RS256");
  return !!key&&verify("RSA-SHA256",Buffer.from(p[0]+"."+p[1]),createPublicKey({key,format:"jwk"}),Buffer.from(p[2],"base64url"));
 }catch{return false;}
}
function attr(u,name){return u.Attributes?.find(a=>a.Name===name)?.Value;}
function summarize(users,records,now=new Date()){
 const counts={free:0,plus:0,pro:0,unlimited:0,unknown:0};
 const accounts=[],signups={}, seen=new Set();let verified=0;
 for(const u of users){
  const sub=attr(u,"sub");if(!sub||seen.has(sub))continue;seen.add(sub);
  const emailVerified=attr(u,"email_verified")==="true";
  if(emailVerified)verified++;
  const item=records.get(sub);
  const raw=item?.tier?.S??"free";
  const tier=allowed.has(raw)?raw:"unknown";
  counts[tier]++;
  const date=new Date(u.UserCreateDate);const joined=Number.isFinite(date.getTime())?date.toISOString():null;
  if(joined)signups[joined.slice(0,10)]=(signups[joined.slice(0,10)]||0)+1;
  const source=tier==="free"?"Free plan":tier==="unknown"?"Unknown":tier==="unlimited"?"Unlimited access":item?.subscriptionTier?.S===tier?"Subscription":item?.manualTier?.S===tier?"Manual grant":"Legacy / manual";
  accounts.push({accountId:sub,email:attr(u,"email")||"(no email)",tier,source,joined,verified:emailVerified,enabled:u.Enabled===true});
 }
 const days=[];for(let offset=29;offset>=0;offset--){const d=new Date(now);d.setUTCDate(d.getUTCDate()-offset);const day=d.toISOString().slice(0,10);days.push({day,count:signups[day]||0});}
 accounts.sort((a,b)=>(b.joined||"").localeCompare(a.joined||"")||a.email.localeCompare(b.email));
 // Maintain compatibility for browser tabs still running the previous dashboard script.
 const paidAccounts=accounts.filter(a=>a.tier==="plus"||a.tier==="pro");
 return {total:seen.size,verified,counts,days,accounts,paidAccounts,asOf:now.toISOString()};
}
function reviewKeys(id,now=new Date()){
 const months=Array.from({length:3},(_,i)=>new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-i,1)).toISOString().slice(0,7));
 return [...months.map(m=>"BALANCE#"+m),"REFERRAL_FIRST_QUIZ"].map(S=>({userId:{S:id},recordType:{S}}));
}
async function review(ddb,id){
 const {BatchGetItemCommand}=require("@aws-sdk/client-dynamodb");
 const Keys=reviewKeys(id);
 const page=await ddb.send(new BatchGetItemCommand({RequestItems:{[TABLE]:{Keys,ConsistentRead:true,ProjectionExpression:"recordType, #used, completedAt",ExpressionAttributeNames:{"#used":"used"}}}}));
 if(page.UnprocessedKeys?.[TABLE]?.Keys?.length)throw Error("Incomplete review");
 const rows=new Map((page.Responses?.[TABLE]||[]).map(r=>[r.recordType.S,r]));
 const months=Keys.slice(0,3).map(k=>({month:k.recordType.S.slice(8),used:Number(rows.get(k.recordType.S)?.used?.N??0)}));
 const firstQuiz=rows.get("REFERRAL_FIRST_QUIZ")?.completedAt?.S||null;
 return {accountId:id,months,firstQuiz};
}
exports.reviewKeys=reviewKeys;
async function readDashboard(accountId){
 const {CognitoIdentityProviderClient,ListUsersCommand,AdminGetUserCommand}=require("@aws-sdk/client-cognito-identity-provider");
 const {DynamoDBClient,BatchGetItemCommand}=require("@aws-sdk/client-dynamodb");
 const cognito=new CognitoIdentityProviderClient({}),ddb=new DynamoDBClient({});
 // Re-check the current account, not just the historical token claims.
 const owner=await cognito.send(new AdminGetUserCommand({UserPoolId:POOL,Username:OWNER}));
 const attrs={Attributes:owner.UserAttributes};
 if(!owner.Enabled||attr(attrs,"sub")!==OWNER||attr(attrs,"email")!==OWNER_EMAIL||attr(attrs,"email_verified")!=="true")throw Error("owner unavailable");
 if(accountId)return review(ddb,accountId);
 const users=[];let PaginationToken;
 do{const page=await cognito.send(new ListUsersCommand({UserPoolId:POOL,Limit:60,...(PaginationToken?{PaginationToken}:{})}));users.push(...(page.Users||[]));PaginationToken=page.PaginationToken;}while(PaginationToken);
 const ids=[...new Set(users.map(u=>attr(u,"sub")).filter(Boolean))],records=new Map();
 for(let i=0;i<ids.length;i+=100){
  let request={[TABLE]:{Keys:ids.slice(i,i+100).map(userId=>({userId:{S:userId},recordType:{S:"ACCOUNT"}})),ConsistentRead:true,ProjectionExpression:"userId,tier,manualTier,subscriptionTier"}};
  for(let attempt=0;Object.keys(request).length;attempt++){
   if(attempt>=5)throw Error("incomplete account read");
   const page=await ddb.send(new BatchGetItemCommand({RequestItems:request}));
   for(const item of page.Responses?.[TABLE]||[])records.set(item.userId.S,item);
   request=page.UnprocessedKeys||{};
   if(Object.keys(request).length)await new Promise(r=>setTimeout(r,100*2**attempt));
  }
 }
 return summarize(users,records);
}
function createHandler(auth=authorize,read=readDashboard){return async event=>{
 if(event.requestContext?.http?.method!=="POST"||event.requestContext?.authorizer?.iam==null)return response(403,{error:"Forbidden"});
 let body;try{body=JSON.parse(event.isBase64Encoded?Buffer.from(event.body||"","base64").toString():event.body||"");}catch{return response(400,{error:"Invalid request"});}
 if(body?.action!=="owner_dashboard"||!await auth(body.idToken))return response(403,{error:"Forbidden"});
 if(body.accountId!==undefined&&(typeof body.accountId!=="string"||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(body.accountId)))return response(400,{error:"Invalid account"});
 try{return response(200,await read(body.accountId));}catch{return response(503,{error:"Dashboard unavailable. Try again."});}
};}
exports.handler=createHandler();
exports.authorize=authorize;
exports.summarize=summarize;
exports.createHandler=createHandler;
