"use strict";
// Exercises real frontend credit/status code against dummy server responses.
// There is no payment, AWS, network, credential or live-account interaction.
const {strict:assert}=require("node:assert");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const code=fs.readFileSync(path.join(__dirname,"../app.js"),"utf8");
const extract=(start,end)=>{
  const a=code.indexOf(start),b=code.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,"Expected current frontend code");
  return code.slice(a,b);
};
const statusCode=extract("  let creditStatus = null;","  const setStatus =");
const quizCode=extract("  async function requestQuestions(","  async function saveQuiz(");
const nextMonth=new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth()+1,1)).toISOString();
const costs={planCost:6,examCost:10,flashcardCost:4,summaryCost:4,tutorCost:2,tutorAvailable:true,quizCosts:{5:2,8:4,10:5,20:8}};
const balance=(tier,allowance,remaining,extra={})=>({tier,allowance,remaining,resetAt:nextMonth,...costs,...extra});
const payload=(credits,status=200)=>({ok:status===200,status,json:async()=>({credits})});
const nodes=new Map();
function node(id) {
  if(!nodes.has(id))nodes.set(id,{textContent:"",value:"",max:0,hidden:false,disabled:false,dataset:{},listeners:{},addEventListener(type,fn){this.listeners[type]=fn;}});
  return nodes.get(id);
}
let owned=true,requests=[],responses=[];
const context={
  $:node,els:{count:{value:"5",addEventListener(){}}},document:{querySelector:()=>node("account-tab")},
  ownsStorage:()=>owned,Date,Number,Infinity,crypto:{randomUUID:()=>"dummy-request"},
  cleanQuestion:q=>q,
  signedQuizRequest:async arg=>{
    requests.push({...arg});
    if(!responses.length)throw Error("No dummy response");
    const response=responses.shift();
    return typeof response==="function"?response():response;
  },
  setTimeout:resolve=>resolve()
};
vm.createContext(context);
vm.runInContext(statusCode+"\n"+quizCode+"\nthis.parse=parseCredits;this.refresh=refreshCredits;this.requestQuiz=requestQuestions;this.current=()=>creditStatus;this.setCurrent=c=>{creditStatus=parseCredits(c);renderCreditStatus('');};",context);
const {parse,refresh,requestQuiz,current,setCurrent}=context;
(async()=>{
  assert.match(node("account-plan-status").textContent,/unavailable/i);
  for(const [tier,allowance,remaining] of [["free",50,0],["plus",500,123],["pro",2000,1999]]){
    const c=balance(tier,allowance,remaining);
    assert.equal(parse(c).tier,tier);
    setCurrent(c);
    assert.match(node("account-plan-status").textContent,new RegExp(tier,"i"));
    assert.match(node("account-plan-detail").textContent,/Allowance resets.*UTC/);
    assert.equal(node("credit-progress").max,allowance);
    assert.equal(node("credit-progress").value,remaining);
  }
  const unlimited=balance("unlimited",null,null);
  setCurrent(unlimited);
  assert.equal(current().remaining,Infinity);
  assert.match(node("account-plan-status").textContent,/Unlimited/);
  assert.match(node("account-plan-detail").textContent,/No monthly credit cap/);
  assert.equal(node("credit-progress").hidden,true);
  for(const b of [
    null, balance("bogus",500,40), balance("free",50,-1),
    balance("plus",500,501),balance("free",0,0),
    balance("free",50,0,{resetAt:"2000-01-01T00:00:00Z"}),balance("free",50,0,{resetAt:"nonsense"}),
    balance("unlimited",0,0)
  ])assert.equal(parse(b),null);
  const missing=balance("free",50,0,{quizCosts:{5:0},tutorCost:0});
  assert.ok(parse(missing));assert.equal(parse(missing).quizCosts[5],undefined);assert.equal(parse(missing).tutorAvailable,false);
  setCurrent(balance("free",50,0));
  const before=requests.length;
  await assert.rejects(requestQuiz("dummy",5,"Mixed","Medium"),/Not enough AI credits/);
  assert.equal(requests.length,before);
  setCurrent(missing);
  await assert.rejects(requestQuiz("dummy",5,"Mixed","Medium"),/Quiz price unavailable/);
  assert.equal(requests.length,before);
  // A dummy generation on a sufficiently funded tier uses the server action;
  // the browser never requests a plan change or passes a tier/credit override.
  setCurrent(balance("plus",500,500));
  responses.push({ok:true,status:200,json:async()=>({questions:[{question:"Fixture",options:["A","B"],answer:"A"}]})});
  assert.equal((await requestQuiz("dummy",5,"Mixed","Medium")).length,1);
  assert.equal(requests.at(-1).action,"quiz");
  assert.equal("tier" in requests.at(-1),false);
  assert.equal("remaining" in requests.at(-1),false);
  // Authoritative server responses update the displayed entitlement, including
  // simulated upgrades, downgrades, return to Free and the next monthly balance.
  for(const c of [balance("free",50,31),balance("plus",500,500),balance("pro",2000,2000),balance("plus",500,210),balance("free",50,50)]){
    responses.push(payload(c));await refresh();assert.equal(current().tier,c.tier);assert.equal(current().remaining,c.remaining);
    assert.equal(node("credit-refresh").disabled,false);assert.equal(node("account-plan-refresh").disabled,false);
  }
  assert.equal(requests.filter(r=>r.action==="credit_status").length,5);
  // Invalid response and unauthenticated account fail closed; 5xx read retries.
  responses.push(payload(balance("free",50,51)));await refresh();assert.equal(current(),null);
  responses.push(payload(null,401));await refresh();assert.equal(current(),null);
  assert.match(node("account-plan-detail").textContent,/Sign in again/);
  const beforeSessionChange=requests.length;
  responses.push(()=>{throw Object.assign(new Error("Session changed"),{sessionChanged:true});});
  await refresh();assert.equal(current(),null);
  assert.equal(requests.length,beforeSessionChange+1,"Do not retry a request after its session changes");
  assert.match(node("account-plan-detail").textContent,/Sign in again/);
  responses.push(payload(null,503),payload(balance("free",50,20)));await refresh();assert.equal(current().remaining,20);
  owned=false;await refresh();assert.equal(current(),null);owned=true;
  // An older response arriving after a newer refresh can't overwrite it.
  let releaseOld;
  responses.push(()=>new Promise(resolve=>{releaseOld=resolve;}),payload(balance("pro",2000,2000)));
  const old=refresh(),newer=refresh();await newer;
  releaseOld(payload(balance("free",50,7)));await old;
  assert.equal(current().tier,"pro");
  assert.equal(node("account-plan-refresh").disabled,false);
  console.log("PASS: Free/Plus/Pro/unlimited, allowance validation, reset dates, insufficient credit checks, missing prices, mocked entitlement transitions, status retries, expiry, and out-of-order response protection.");
})().catch(error=>{console.error(error);process.exitCode=1;});
