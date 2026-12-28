const domain = "https://us-east-2cdv52773x.auth.us-east-2.amazoncognito.com";
const client = "3rnfhleib6217ns4gdoit1edb1";
const redirect = location.origin + "/";
const encode = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const status = document.getElementById("account-status");
const login = document.getElementById("account-login");
const logout = document.getElementById("account-logout");
const key = "estudioso.session";
function showSession() {
  let session;
  try { session = JSON.parse(sessionStorage.getItem(key)); } catch {}
  const active = !!window.estudiosoAccount();
  document.documentElement.classList.toggle('estudioso-signed-out', !active);
  if (!active) sessionStorage.removeItem(key);
  status.textContent = active ? "Signed in to Knovi" : "";
  login.hidden = active;
  logout.hidden = !active;
}
login.onclick = async () => {
  try {
    const verifier = encode(crypto.getRandomValues(new Uint8Array(48)));
    const state = encode(crypto.getRandomValues(new Uint8Array(24)));
    const nonce = encode(crypto.getRandomValues(new Uint8Array(24)));
    const challenge = encode(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))));
    sessionStorage.setItem("estudioso.pkce",JSON.stringify({verifier,state,nonce,started:Date.now()}));
    location.assign(domain+"/oauth2/authorize?"+new URLSearchParams({client_id:client,response_type:"code",scope:"openid email",redirect_uri:redirect,state,nonce,code_challenge:challenge,code_challenge_method:"S256"}));
  } catch { status.textContent = "Unable to start sign-in."; }
};
logout.onclick = () => {
  sessionStorage.removeItem(key);
  sessionStorage.removeItem('estudioso.pkce');
  sessionStorage.removeItem('knovi.billing.pilot');
  sessionStorage.removeItem("knovi.pendingReferral");
  showSession();
  location.replace(domain+"/logout?"+new URLSearchParams({client_id:client,logout_uri:redirect}));
};
const params = new URLSearchParams(location.search);
try { const tool=params.get("tool"); if (["quiz-tab","flashcards-tab","plan-tab","sat-tab","scioly-tab","academy-geography-tab","academy-diagrams-tab"].includes(tool)) sessionStorage.setItem("knovi.entryTool",tool); } catch {}
showSession();
const initialAccount=window.estudiosoAccount();
function checkSessionExpiry(){if(initialAccount&&window.estudiosoAccount()!==initialAccount){sessionStorage.removeItem(key);document.documentElement.classList.add("estudioso-signed-out");location.reload();}}
setInterval(checkSessionExpiry,15000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkSessionExpiry();});
if (params.has("code") || params.has("error")) {
  try {
    const pending = JSON.parse(sessionStorage.getItem("estudioso.pkce"));
    sessionStorage.removeItem("estudioso.pkce");
    if (!pending || typeof pending.nonce!=="string" || !Number.isFinite(pending.started) || Date.now()-pending.started>600000 || pending.started>Date.now() || pending.state !== params.get("state") || !params.get("code")) throw Error("Invalid sign-in response");
    const response = await fetch(domain+"/oauth2/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",client_id:client,code:params.get("code"),redirect_uri:redirect,code_verifier:pending.verifier})});
    if (!response.ok) throw Error("Token exchange failed");
    const tokens = await response.json();
    if (typeof tokens.id_token!=="string" || !Number.isFinite(Number(tokens.expires_in)) || Number(tokens.expires_in)<=0) throw Error("Missing session");
    const part=tokens.id_token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
    const claims=JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,"=")));
    if(claims.nonce!==pending.nonce)throw Error("Invalid sign-in response");
    sessionStorage.setItem(key,JSON.stringify({idToken:tokens.id_token,expires:Date.now()+Number(tokens.expires_in)*1000}));
    if(!window.estudiosoAccount()){sessionStorage.removeItem(key);throw Error("Invalid session");}
    history.replaceState(null,"",redirect);
    location.reload();
  } catch { status.textContent = "Sign-in failed. Please try again."; }
  finally { history.replaceState(null,"",redirect); }
}
