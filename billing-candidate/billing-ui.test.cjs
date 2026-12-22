const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const context={window:{},URL,URLSearchParams};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'billing-ui.js'),'utf8'),context);
const ui=context.window.knoviBillingCandidate;
const endpoint='https://abcdefgh.lambda-url.us-east-2.on.aws/';
test('checkout is disabled without exact origin and a configured HTTPS Lambda endpoint',()=>{
 for(const [origin,e] of [['https://studyknovi.app',null],['https://preview.example.com',endpoint],['https://studyknovi.app','https://evil.example.com'],['https://studyknovi.app',endpoint+'?q=1'],['https://studyknovi.app',endpoint+'path']])assert.equal(ui.enabled({origin,endpoint:e}),false);
 assert.equal(ui.enabled({origin:'https://studyknovi.app',endpoint}),true);
});
test('only verified live response and expected hosted destination accepted',()=>{
 assert.equal(ui.validStatus({sandbox:false,tier:'plus',allowance:500,customer:true}),true);
 assert.equal(ui.validStatus({sandbox:true,tier:'plus',allowance:500,customer:true}),false);
 assert.throws(()=>ui.destination({sandbox:false,url:'https://checkout.stripe.com/c/pay/cs_test_x'},false));
 assert.throws(()=>ui.destination({sandbox:false,url:'https://checkout.stripe.com.evil.com/c/pay/cs_live_x'},false));
 assert.equal(ui.destination({sandbox:false,url:'https://checkout.stripe.com/c/pay/cs_live_x'},false),'https://checkout.stripe.com/c/pay/cs_live_x');
});
test('disabled branch integration initializes hidden and refuses billing even with a configured endpoint',()=>{
 const root=fs.existsSync(path.join(__dirname,'../app.js'))?path.join(__dirname,'..'):path.join(__dirname,'../billing-preview-qa');
 const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.match(app,/const PRODUCTION_BILLING_ENABLED = false;/);
 assert.match(app,/const PRODUCTION_BILLING_URL = "https:\/\/[a-z0-9]+\.lambda-url\.us-east-2\.on\.aws\/";/);
 assert.match(app,/productionActive = \(\) => Boolean\(PRODUCTION_BILLING_ENABLED &&/);
 assert.match(app,/if\(productionRequest && \(!productionActive\(\)/);
 assert.match(html,/<section id="production-billing" hidden/);
 assert.match(html,/billing-candidate\/billing-ui.js/);
});
