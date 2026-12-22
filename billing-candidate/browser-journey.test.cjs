// Offline full-browser regression. Every request is intercepted; no credentials,
// live charges, AWS resources, or real customers are involved.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const origin='https://studyknovi.app',root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'app.js'),'utf8');
assert.match(source,/const PRODUCTION_BILLING_ENABLED = false;/);
const endpoint=source.match(/const PRODUCTION_BILLING_URL = "([^"]+)";/)[1];
const fixtureApp=source.replace('const PRODUCTION_BILLING_ENABLED = false;','const PRODUCTION_BILLING_ENABLED = true;');
const types={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
   let tier='free',customer=false,selected=null,nonce=null,checkoutCount=0,portalCount=0;
   const allowances={free:50,plus:500,pro:2000};
   const jwt=()=> 'mock.'+Buffer.from(JSON.stringify({iss:'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x',aud:'3rnfhleib6217ns4gdoit1edb1',token_use:'id',exp:Math.floor(Date.now()/1000)+3600,sub:'isolated-browser-fixture',nonce})).toString('base64url')+'.mock';
   const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'*','access-control-max-age':'0'};
   await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    const json=(body,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(body)});
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers,body:''});
    if(u.origin===origin){
     const rel=u.pathname==='/'?'index.html':u.pathname.slice(1),file=path.resolve(root,rel);
     if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:'Fixture missing'});
     return route.fulfill({status:200,contentType:types[path.extname(file)]||'text/plain',body:rel==='app.js'?fixtureApp:fs.readFileSync(file)});
    }
    if(u.hostname==='us-east-2cdv52773x.auth.us-east-2.amazoncognito.com'){
     if(u.pathname==='/oauth2/authorize'){nonce=u.searchParams.get('nonce');return route.fulfill({status:302,headers:{location:origin+'/?code=synthetic-code&state='+encodeURIComponent(u.searchParams.get('state'))},body:''});}
     if(u.pathname==='/oauth2/token')return json({id_token:jwt(),expires_in:3600});
     return route.abort();
    }
    if(u.hostname==='cognito-identity.us-east-2.amazonaws.com'){
     if(req.headers()['x-amz-target']?.endsWith('.GetId'))return json({IdentityId:'us-east-2:00000000-0000-0000-0000-000000000000'});
     return json({Credentials:{AccessKeyId:'FAKE_LOCAL_ONLY',SecretKey:'mock-not-real',SessionToken:'local-fixture'}});
    }
    if(u.hostname==='dynamodb.us-east-2.amazonaws.com')return json({Items:[]});
    if(u.origin===new URL(endpoint).origin){
     const p=req.postDataJSON();
     assert.equal(JSON.parse(Buffer.from(p.idToken.split('.')[1],'base64url')).sub,'isolated-browser-fixture');
     if(p.action==='billing_status')return json({sandbox:false,tier,allowance:allowances[tier],customer});
     if(p.action==='billing_checkout'){checkoutCount++;selected=p.tier;customer=true;return json({sandbox:false,url:'https://checkout.stripe.com/c/pay/cs_live_MOCKONLY'});}
     if(p.action==='billing_portal'){portalCount++;return json({sandbox:false,url:'https://billing.stripe.com/p/session/mock-only'});}
     return json({},400);
    }
    if(u.hostname==='wduwdecn3h7o6w62qlfnnjc7ka0dpxmf.lambda-url.us-east-2.on.aws'){
     if(req.postDataJSON().action==='credit_status')return json({credits:{tier,allowance:allowances[tier],remaining:allowances[tier],resetAt:new Date(Date.now()+86400000).toISOString(),quizCosts:{5:2,8:4,10:5,20:8}}});
     return json({},400);
    }
    if(u.hostname==='checkout.stripe.com'){
     tier=selected;
     return route.fulfill({status:200,contentType:'text/html',body:'<h1>Mock checkout — no payment</h1><a href="'+origin+'/?checkout=complete">Return to Knovi</a>'});
    }
    if(u.hostname==='billing.stripe.com'){
     tier='free';
     return route.fulfill({status:200,contentType:'text/html',body:'<h1>Mock cancellation</h1><a href="'+origin+'/?checkout=cancelled">Return to Knovi</a>'});
    }
    return route.abort(); // no network fallback
   });
   const page=await ctx.newPage();
   const panel=page.locator('#production-billing'),status=page.locator('#production-billing-status');
   const checkStatus=async expected=>{
    await panel.waitFor({state:'visible',timeout:15000});
    await page.waitForFunction(({expected})=>document.getElementById('production-billing-status')?.textContent.includes(expected),{expected},{timeout:15000});
    assert.ok((await status.innerText()).includes(expected));
   };
   await page.goto(origin+'/');
   await page.locator('#welcome-signin').click();
   await page.locator('#workspace-credit-link').waitFor({state:'visible',timeout:15000});
   await page.locator('#workspace-credit-link').click();
   await checkStatus('free · 50 monthly plan credits');
   for(const t of ['plus','pro']){
    await page.locator('#production-'+t).click();
    await page.getByRole('link',{name:'Return to Knovi'}).click();
    await page.waitForURL(origin+'/?checkout=complete');
    await checkStatus(t+' · '+allowances[t].toLocaleString('en-US')+' monthly plan credits');
    assert.equal(await page.locator('#production-plus').isDisabled(),true);
    assert.equal(await page.locator('#production-pro').isDisabled(),true);
    await page.locator('#production-portal').click();
    await page.getByRole('link',{name:'Return to Knovi'}).click();
    await page.waitForURL(origin+'/?checkout=cancelled');
    await checkStatus('free · 50 monthly plan credits');
   }
   assert.equal(checkoutCount,2);assert.equal(portalCount,2);
   console.log('PASS',viewport.width,'mock sign-in, Plus and Pro, hosted return, portal cancellation and credit display');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
