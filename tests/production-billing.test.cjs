const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ui=require("../billing-ui.js");
const endpoint="https://e5wsyc5iw2fujvaxcdqne5cmni0ccatq.lambda-url.us-east-2.on.aws/";
const origin="https://studyknovi.app";
const make=(extra={})=>({origin,endpoint,search:"",account:"fixture-owner",storedAccount:null,...extra});
test("normal and signed-out sessions make no pilot request",()=>{
 assert.equal(ui.pilotRequested(make()),false);
 assert.equal(ui.pilotRequested(make({account:null,search:"?billing_pilot=1"})),false);
 assert.equal(ui.pilotRequested(make({storedAccount:"different-account"})),false);
 assert.equal(ui.pilotRequested(make({search:"?checkout=complete"})),false);
});
test("explicit pilot opt-in stays local to the signed-in account and production origin",()=>{
 assert.equal(ui.pilotRequested(make({search:"?billing_pilot=1"})),true);
 assert.equal(ui.pilotRequested(make({storedAccount:"fixture-owner",search:"?checkout=complete"})),true);
 assert.equal(ui.pilotRequested(make({search:"?billing_pilot=1&billing_pilot=1"})),false);
 assert.equal(ui.pilotRequested(make({search:"?billing_pilot=1",origin:"https://preview.example.com"})),false);
 assert.equal(ui.pilotRequested(make({search:"?billing_pilot=1",endpoint:"https://evil.example.com/"})),false);
});
test("only validated live subscription responses and Stripe URLs are accepted",()=>{
 assert.equal(ui.validStatus({sandbox:false,tier:"plus",allowance:500,customer:true}),true);
 assert.equal(ui.validStatus({sandbox:true,tier:"plus",allowance:500,customer:true}),false);
 assert.equal(ui.validStatus({sandbox:false,tier:"plus",allowance:9999,customer:true}),false);
 assert.throws(()=>ui.destination({sandbox:false,url:"https://checkout.stripe.com/c/pay/cs_test_x"},false));
 assert.throws(()=>ui.destination({sandbox:false,url:"https://checkout.stripe.com.evil.com/c/pay/cs_live_x"},false));
 assert.equal(ui.destination({sandbox:false,url:"https://checkout.stripe.com/c/pay/cs_live_fixture"},false),"https://checkout.stripe.com/c/pay/cs_live_fixture");
 assert.equal(ui.destination({sandbox:false,url:"https://billing.stripe.com/p/session/fixture"},true),"https://billing.stripe.com/p/session/fixture");
});
function node(){return {hidden:false,disabled:false,textContent:"",addEventListener(){}};}
function fixture(request){
 const panel=node(),status=node(),plus=node(),pro=node(),portal=node(),refresh=node(),open=node(),dialog=node();
 let active=true,session="fixture",redirects=[];
 const ctl=ui.bind({panel,status,plus,pro,portal,refresh,open,dialog,request,active:()=>active,session:()=>session,redirect:x=>redirects.push(x)});
 return {ctl,panel,plus,pro,portal,status,redirects,setActive:x=>{active=x},setSession:x=>{session=x}};
}
test("backend refusal leaves panel hidden and blocks checkout",async()=>{
 let calls=0;const f=fixture(async()=>{calls++;throw Error("disabled")});
 await f.ctl.reload();await f.ctl.start("plus");assert.equal(calls,1);assert.equal(f.panel.hidden,true);assert.equal(f.plus.disabled,true);assert.deepEqual(f.redirects,[]);
});
test("mock verified membership permits only approved hosted checkout",async()=>{
 let calls=[];const f=fixture(async p=>{calls.push(p.action);return p.action==="billing_status"?{sandbox:false,tier:"free",allowance:50,customer:false}:{sandbox:false,url:"https://checkout.stripe.com/c/pay/cs_live_fixture"}});
 await f.ctl.reload();assert.equal(f.panel.hidden,false);assert.equal(f.plus.disabled,false);
 await f.ctl.start("plus");assert.deepEqual(calls,["billing_status","billing_checkout"]);assert.equal(f.redirects.length,1);
});
test("stale session cannot redirect and inactive pilot sends no request",async()=>{
 let resolve;const f=fixture(p=>p.action==="billing_status"?Promise.resolve({sandbox:false,tier:"free",allowance:50,customer:false}):new Promise(r=>{resolve=r}));
 await f.ctl.reload();const pending=f.ctl.start("pro");f.setSession("other");resolve({sandbox:false,url:"https://checkout.stripe.com/c/pay/cs_live_fixture"});await pending;assert.deepEqual(f.redirects,[]);
 f.setActive(false);await f.ctl.reload();assert.equal(f.panel.hidden,true);
});
test("production integration preserves hidden panel, signed routing and logout reset",()=>{
 const app=fs.readFileSync(path.join(__dirname,"../app.js"),"utf8");
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.match(app,/productionRequest && \(!productionActive\(\) \|\| !productionUI\.actions\.has\(payload\.action\)\)/);
 assert.match(app,/new URL\(productionRequest \? PRODUCTION_BILLING_URL/);
 assert.match(html,/<section id="production-billing" hidden/);
 assert.match(html,/sessionStorage\.removeItem\('knovi\.billing\.pilot'\)/);
 assert.ok(html.indexOf('src="billing-ui.js?')<html.indexOf('src="app.js?'));
 assert.doesNotMatch(app,/rk_live_|sk_live_|whsec_/);
});
test("public option is explicit and still rejects wrong origin, endpoint or signed-out use",()=>{
 assert.equal(ui.pilotRequested(make({publicEnabled:true})),true);
 assert.equal(ui.pilotRequested(make({publicEnabled:"true"})),false);
 assert.equal(ui.pilotRequested(make({publicEnabled:true,account:null})),false);
 assert.equal(ui.pilotRequested(make({publicEnabled:true,origin:"https://preview.example.com"})),false);
});
test("manual membership cannot accidentally initiate paid checkout",async()=>{
 let checkout=0;
 const panel=node(),status=node(),plus=node(),pro=node(),portal=node(),refresh=node(),open=node(),dialog=node();
 const ctl=ui.bind({panel,status,plus,pro,portal,refresh,open,dialog,request:async p=>{if(p.action==="billing_checkout")checkout++;return {sandbox:false,tier:"free",allowance:50,customer:false}},active:()=>true,session:()=>"fixture",canCheckout:()=>false,redirect:()=>{}});
 await ctl.reload();assert.equal(plus.disabled,true);assert.equal(pro.disabled,true);await ctl.start("plus");assert.equal(checkout,0);
});
