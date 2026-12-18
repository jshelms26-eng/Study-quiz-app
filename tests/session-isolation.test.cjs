"use strict";
// Tests the app's actual cloud-request session binding with local fixtures.
// No live credentials, network requests, user data or account changes.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const {webcrypto}=require("node:crypto");
const source=fs.readFileSync(path.join(__dirname,"../app.js"),"utf8");
const start=source.indexOf("  let pendingIdentity;");
const end=source.indexOf("  const signedQuizRequest =",start);
assert.ok(start>=0&&end>start);
const run=source.slice(start,end)+"\nthis.request=signedAwsRequest;";
const goodSession=()=>({idToken:"fixture-token-a",expires:Date.now()+60000});
function setup(){
  let session=goodSession(),owned=true,hook=()=>{};
  const calls=[];
  const context={
    sessionStorage:{getItem:()=>JSON.stringify(session)},
    ownsStorage:()=>owned, Date, Number, JSON, URL, TextEncoder, AbortSignal,
    crypto:webcrypto,
    fetch:async (url,options)=>{
      const target=options.headers["X-Amz-Target"]||"study-service";
      calls.push({target,body:JSON.parse(options.body)});
      await hook(target);
      if(target.endsWith(".GetId"))return {ok:true,json:async()=>({IdentityId:"fixture-identity"})};
      if(target.endsWith(".GetCredentialsForIdentity"))return {ok:true,json:async()=>({Credentials:{
        AccessKeyId:"fixture-key",SecretKey:"fixture-secret",SessionToken:"fixture-session"
      }})};
      // Never make a network request, even when the mock receives signed headers.
      assert.equal(target,"study-service");
      return {ok:true,status:200,json:async()=>({ok:true})};
    }
  };
  vm.createContext(context); vm.runInContext(run,context);
  return {request:context.request,calls,change:value=>session=value,own:value=>owned=value,onFetch:fn=>hook=fn};
}
(async()=>{
  {
    const s=setup();
    assert.equal((await s.request({action:"credit_status"})).ok,true);
    assert.equal(s.calls.length,3);
    assert.deepEqual(s.calls.at(-1).body,{action:"credit_status",idToken:"fixture-token-a"});
  }
  for(const bad of [null,{idToken:"fixture-token-a",expires:0},{idToken:"fixture-token-a",expires:"invalid"}]){
    const s=setup();s.change(bad);
    await assert.rejects(s.request({action:"credit_status"}),/Sign in/);
    assert.equal(s.calls.length,0);
  }
  {
    const s=setup();s.own(false);
    await assert.rejects(s.request({action:"credit_status"}),/Sign in/);
    assert.equal(s.calls.length,0);
  }
  // Changes occurring during either identity lookup must prevent any use
  // of the credentials to access the study service.
  for(const stage of [".GetId",".GetCredentialsForIdentity"]){
    const s=setup();
    s.onFetch(target=>{if(target.endsWith(stage))s.change({...goodSession(),idToken:"fixture-token-b"});});
    await assert.rejects(s.request({action:"credit_status"}),/session changed/i);
    assert.equal(s.calls.filter(c=>c.target==="study-service").length,0);
    if(stage===".GetId")assert.equal(s.calls.length,1);
  }
  // Responses from an ended or replaced session must not be returned.
  for(const change of [s=>s.change(null),s=>s.own(false),s=>s.change({...goodSession(),idToken:"fixture-token-b"}),s=>s.change({idToken:"fixture-token-a",expires:0})]){
    const s=setup();
    s.onFetch(target=>{if(target==="study-service")change(s);});
    await assert.rejects(s.request({action:"credit_status"}),/session changed/i);
  }
  {
    const s=setup();
    await Promise.all([s.request({action:"credit_status"}),s.request({action:"credit_status"})]);
    assert.equal(s.calls.filter(c=>c.target.endsWith(".GetId")).length,1);
    assert.equal(s.calls.filter(c=>c.target.endsWith(".GetCredentialsForIdentity")).length,1);
    assert.equal(s.calls.filter(c=>c.target==="study-service").length,2);
    await s.request({action:"credit_status"});
    assert.equal(s.calls.filter(c=>c.target.endsWith(".GetId")).length,2,"Settled credentials are not cached");
  }
  console.log("PASS: valid session, missing/expired/malformed session, account isolation, token replacement during identity lookup, sign-out/replacement during study requests, concurrent identity lookup and settled-credential expiry.");
})().catch(error=>{console.error(error);process.exitCode=1;});
