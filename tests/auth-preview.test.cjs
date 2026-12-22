const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const source=[...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('const redirect = location.origin'));
assert.ok(source,'Cognito script found');
const preview='https://preview-sczd--estudioso.amplify.app';
const live='https://studyknovi.app';
async function run({origin=preview,search='?billing_sandbox=1',initial={},nonce='qa-nonce'}={}){
 const storage=new Map(Object.entries(initial));
 const nodes=new Map();
 let assigned,historyUrl,reloaded=false;
 const sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const document={getElementById(id){if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:false});return nodes.get(id)},documentElement:{classList:{toggle(){},add(){}}},addEventListener(){}};
 const token='mock.'+Buffer.from(JSON.stringify({nonce})).toString('base64url')+'.mock';
 const window={estudiosoAccount:()=>storage.has('estudioso.session')?'mock-test-account':null};
 const location={origin,search,assign:u=>assigned=u,replace:u=>assigned=u,reload:()=>reloaded=true};
 const context=vm.createContext({document,window,location,history:{replaceState:(a,b,u)=>historyUrl=u},sessionStorage,URLSearchParams,TextEncoder,Uint8Array,Date,Number,JSON,Math,atob,btoa,crypto:require('node:crypto').webcrypto,setInterval(){},fetch:async()=>({ok:true,json:async()=>({id_token:token,expires_in:3600})})});
 await vm.runInContext('(async()=>{'+source+'})()',context);
 return {storage,nodes,get assigned(){return assigned},get historyUrl(){return historyUrl},get reloaded(){return reloaded}};
}
function pending(previewFlag=true){return JSON.stringify({verifier:'mock-verifier',state:'qa-state',nonce:'qa-nonce',started:Date.now(),billingPreview:previewFlag})}
test('preview sign-in preserves explicit billing opt-in in PKCE session only for verified preview',async()=>{
 for(const origin of [preview,live]){
  const x=await run({origin});
  await x.nodes.get('account-login').onclick();
  assert.equal(JSON.parse(x.storage.get('estudioso.pkce')).billingPreview,origin===preview);
  assert.equal(new URL(x.assigned).searchParams.get('redirect_uri'),origin+'/');
 }
});
test('verified preview OAuth callback restores opt-in after reload',async()=>{
 const x=await run({search:'?code=mock&state=qa-state',initial:{'estudioso.pkce':pending()}});
 assert.equal(x.historyUrl,preview+'/?billing_sandbox=1');assert.equal(x.reloaded,true);
 assert.equal(x.storage.has('estudioso.pkce'),false);assert.equal(x.storage.has('estudioso.session'),true);
});
test('production callback never restores preview opt-in',async()=>{
 const x=await run({origin:live,search:'?code=mock&state=qa-state',initial:{'estudioso.pkce':pending()}});
 assert.equal(x.historyUrl,live+'/');assert.equal(x.reloaded,true);
});
test('invalid callback does not create any session or enable sandbox',async()=>{
 const x=await run({search:'?code=mock&state=wrong',initial:{'estudioso.pkce':pending()}});
 assert.equal(x.storage.has('estudioso.session'),false);assert.equal(x.reloaded,false);assert.equal(x.historyUrl,preview+'/');
});
