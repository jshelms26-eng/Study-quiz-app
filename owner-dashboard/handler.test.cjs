const test=require("node:test"),assert=require("node:assert/strict"),crypto=require("node:crypto");
process.env.OWNER_SUB="owner";process.env.OWNER_EMAIL="owner@example.test";
const {authorize,summarize,createHandler}=require("./handler.cjs");
const {privateKey,publicKey}=crypto.generateKeyPairSync("rsa",{modulusLength:2048});
const jwk={...publicKey.export({format:"jwk"}),kid:"key",alg:"RS256",use:"sig"};
const now=Date.now(),claims={sub:"owner",email:"owner@example.test",email_verified:true,iss:"https://cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x",aud:"3rnfhleib6217ns4gdoit1edb1",token_use:"id",iat:Math.floor(now/1000)-1,exp:Math.floor(now/1000)+3600};
function token(overrides={}){const p=[{alg:"RS256",kid:"key"},{...claims,...overrides}].map(x=>Buffer.from(JSON.stringify(x)).toString("base64url")).join(".");return p+"."+crypto.sign("RSA-SHA256",Buffer.from(p),privateKey).toString("base64url");}
test("only a genuine verified owner ID token is accepted",async()=>{
 const keys=async()=>[jwk];
 assert.equal(await authorize(token(),keys,now),true);
 for(const t of [token({sub:"another"}),token({email_verified:false}),token({email:"other@example.test"}),token({exp:0}),token({aud:"wrong"}),token({iss:"wrong"}),token({token_use:"access"}),token().slice(0,-5)+"aaaaa","garbage"])assert.equal(await authorize(t,keys,now),false);
});
test("non-owner or unsigned invocation cannot read dashboard",async()=>{
 let reads=0;const handle=createHandler(t=>authorize(t,async()=>[jwk],now),async()=>{reads++;return {ok:true}});
 const event=idToken=>({requestContext:{http:{method:"POST"},authorizer:{iam:{}}},body:JSON.stringify({action:"owner_dashboard",idToken})});
 assert.equal((await handle(event(token({sub:"another"})))).statusCode,403);
 assert.equal((await handle({...event(token()),requestContext:{http:{method:"POST"}}})).statusCode,403);
 assert.equal(reads,0);
 assert.equal((await handle(event(token()))).statusCode,200);assert.equal(reads,1);
});
test("includes users without credit records and separates manual Pro from paid tier",()=>{
 const u=(id,date)=>({Attributes:[{Name:"sub",Value:id},{Name:"email",Value:id+"@example.test"},{Name:"email_verified",Value:"true"}],UserCreateDate:date,Enabled:true});
 const s=summarize([u("a","2026-12-24"),u("b","2026-12-23"),u("c","2026-12-23"),u("d","2026-10-01")],new Map([["b",{tier:{S:"pro"},manualTier:{S:"pro"}}],["c",{tier:{S:"plus"},subscriptionTier:{S:"plus"}}],["d",{tier:{S:"unlimited"}}]]),new Date("2026-12-24T12:00:00Z"));
 assert.equal(s.total,4);assert.deepEqual(s.counts,{free:1,plus:1,pro:1,unlimited:1,unknown:0});assert.equal(s.days.reduce((a,b)=>a+b.count,0),3);assert.equal(s.accounts.length,s.total);assert.equal(s.accounts.find(a=>a.tier==="free").source,"Free plan");assert.equal(s.accounts.find(a=>a.tier==="unlimited").source,"Unlimited access");assert.equal(s.paidAccounts.length,2);assert.equal(s.paidAccounts.find(a=>a.tier==="pro").source,"Manual grant");assert.equal(s.paidAccounts.find(a=>a.tier==="plus").source,"Subscription");
});

test("account review checks owner and target before reading",async()=>{
 const id="12345678-1234-1234-1234-123456789abc", reads=[];
 const handle=createHandler(t=>t==="owner",async target=>{reads.push(target);return {}});
 const run=async(idToken,accountId)=> (await handle({requestContext:{http:{method:"POST"},authorizer:{iam:{}}},body:JSON.stringify({action:"owner_dashboard",idToken,accountId})})).statusCode;
 assert.equal(await run("other",id),403);
 assert.equal(await run("owner","*"),400);
 assert.equal(await run("owner",id),200);
 assert.deepEqual(reads,[id]);
 assert.deepEqual(require("./handler.cjs").reviewKeys(id,new Date("2027-01-01T00:00Z")).map(k=>k.recordType.S),["BALANCE#2027-01","BALANCE#2026-12","BALANCE#2026-11","REFERRAL_FIRST_QUIZ"]);
});
