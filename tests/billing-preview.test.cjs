const test=require("node:test"), assert=require("node:assert/strict");
const ui=require("../billing-preview.js");
const preview="https://preview.example.com";
test("sandbox disabled by default, on production, on untrusted origin and without opt-in",()=>{
  for(const c of [{origin:preview,previewOrigin:null,search:"?billing_sandbox=1"},{origin:"https://studyknovi.app",previewOrigin:"https://studyknovi.app",search:"?billing_sandbox=1"},{origin:"https://other.example.com",previewOrigin:preview,search:"?billing_sandbox=1"},{origin:preview,previewOrigin:preview,search:"?billing_sandbox=0"}])assert.equal(ui.enabled(c),false);
  assert.equal(ui.enabled({origin:preview,previewOrigin:preview,search:"?billing_sandbox=1"}),true);
  assert.equal(ui.enabled({origin:preview,previewOrigin:preview,search:"?sandbox_checkout=complete"}),true);
});
test("only exact sandbox status and hosted test checkout links accepted",()=>{
  for(const [tier,allowance] of [["free",50],["plus",500],["pro",2000]])assert.equal(ui.validStatus({sandbox:true,tier,allowance,customer:true}),true);
  assert.equal(ui.validStatus({sandbox:true,tier:"pro",allowance:500,customer:true}),false);
  for(const url of ["https://checkout.stripe.com/g/pay/cs_live_foo","https://checkout.stripe.com.evil.com/g/pay/cs_test_demo","https://login:pass@checkout.stripe.com/g/pay/cs_test_demo","http://checkout.stripe.com/g/pay/cs_test_demo"])assert.throws(()=>ui.destination({sandbox:true,url},false));
  assert.equal(ui.destination({sandbox:true,url:"https://checkout.stripe.com/g/pay/cs_test_demo"},false),"https://checkout.stripe.com/g/pay/cs_test_demo");
});
function fixture({initial={sandbox:true,tier:"free",allowance:50,customer:false},returned=null}={}){
  const el=()=>({hidden:false,disabled:false,textContent:"",addEventListener(){}});
  const nodes=Object.fromEntries(["panel","status","plus","pro","portal","refresh","open","dialog"].map(k=>[k,el()]));
  let token="a",active=true,status=initial,created=0,redirected=[],override;
  const controller=ui.bind({...nodes,active:()=>active,session:()=>token,redirect:x=>redirected.push(x),returned,request:async p=>{if(override)return override(p);if(p.action==="billing_sandbox_status")return status;created++;return{sandbox:true,url:"https://checkout.stripe.com/g/pay/cs_test_demo"};}});
  return {nodes,controller,redirected,get created(){return created},setToken:x=>token=x,setStatus:x=>status=x,setActive:x=>active=x,setOverride:x=>override=x};
}
test("signed-in verified state enables only eligible actions and redirects once",async()=>{
  const f=fixture();assert.equal(f.nodes.panel.hidden,true);
  await f.controller.start("plus");assert.equal(f.created,0);
  await f.controller.reload();assert.equal(f.nodes.panel.hidden,false);assert.equal(f.nodes.plus.disabled,false);
  await Promise.all([f.controller.start("plus"),f.controller.start("pro")]);assert.equal(f.created,1);assert.equal(f.redirected.length,1);
  f.setStatus({sandbox:true,tier:"pro",allowance:2000,customer:true});await f.controller.reload();
  assert.equal(f.nodes.plus.disabled,true);assert.equal(f.nodes.pro.disabled,true);assert.equal(f.nodes.portal.hidden,false);
  assert.match(f.nodes.status.textContent,/2,000 simulated credits/);
});
test("checkout return is not proof; deny stale session or invalid status",async()=>{
  const f=fixture({returned:"complete"});f.setStatus({sandbox:false,tier:"pro",allowance:2000,customer:true});await f.controller.reload();assert.equal(f.nodes.panel.hidden,true);
  let resolve;f.setOverride(()=>new Promise(r=>resolve=r));const pending=f.controller.reload();f.setToken("b");resolve({sandbox:true,tier:"pro",allowance:2000,customer:true});await pending;assert.equal(f.nodes.panel.hidden,true);
  f.setOverride(null);f.setStatus({sandbox:true,tier:"free",allowance:50,customer:true});await f.controller.reload();assert.match(f.nodes.status.textContent,/verified test membership: free/);
  f.setActive(false);await f.controller.start("pro");assert.equal(f.created,0);
});
