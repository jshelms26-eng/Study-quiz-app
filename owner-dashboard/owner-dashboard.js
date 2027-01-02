(function(root){
"use strict";
const OWNER="011b4560-b0a1-704e-53b3-b2fce53783a4";
const tiers=["free","plus","pro","unlimited","unknown"];
const labels={free:"Free",plus:"Plus",pro:"Pro",unlimited:"Unlimited",unknown:"Unknown"};
const eligible=()=>root.location.origin==="https://studyknovi.app"&&root.estudiosoAccount()===OWNER;
function bind(request){
 const $=id=>document.getElementById(id),nav=$("nav-owner"),panel=$("owner-dashboard-tab"),data=$("owner-data"),status=$("owner-status"),refresh=$("owner-refresh"),select=$("owner-filter"),search=$("owner-search");
 if(!nav||!panel||!eligible())return;
 nav.hidden=false;
 let snapshot=null,revision=0,busy=false;
 function clear(){dismiss();snapshot=null;data.hidden=true;$("owner-rows").replaceChildren();$("owner-signups").replaceChildren();$("owner-breakdown").replaceChildren();$("owner-metrics").replaceChildren();search.value="";select.value="all";}
 function node(tag,txt,cls){const el=document.createElement(tag);if(txt!==undefined)el.textContent=txt;if(cls)el.className=cls;return el;}
 let active=null;
 function dismiss(){
  const old=active;active=null;
  if(old){old.close();old.remove();}
 }
 function stamp(value){return Number.isFinite(Date.parse(value))?new Date(value).toLocaleString():"No record";}
 function baseEmail(email){return email.toLowerCase().replace(/\+[^@]*@/,"@");}
 async function inspect(a){
  if(!eligible()||!snapshot)return;
  dismiss();
  const dialog=node("dialog"),close=node("button","Close"),title=node("h2","Account review");
  active=dialog;
  dialog.style.cssText="margin:auto;width:min(92vw,560px);max-height:85dvh;overflow:auto;padding:24px;border:1px solid #bad5cb;border-radius:20px;background:#fafffc;color:#12392d;box-shadow:0 24px 90px #06291e44;overflow-wrap:anywhere";
  title.id="review-title";dialog.setAttribute("aria-labelledby",title.id);
  close.type="button";close.style.cssText="float:right;padding:8px 14px;border-radius:12px;background:#124837;color:white;cursor:pointer";
  close.onclick=dismiss;dialog.onclose=()=>{if(active===dialog)dismiss();};
  const details=node("div"),info=node("div","Loading credit activity…");
  info.setAttribute("role","status");
  function row(label,value,parent=details){
   const line=node("div");line.style.cssText="display:flex;justify-content:space-between;gap:12px;border-top:1px solid #d4e6df;padding:10px 0;font-size:14px";
   const right=node("strong",value);right.style.textAlign="right";
   line.append(node("span",label),right);parent.append(line);
  }
  dialog.append(close,title,node("p",a.email),details,info);
  row("Joined",stamp(a.joined));row("Account",(a.enabled?"Enabled":"Disabled")+" · "+(a.verified?"Verified":"Unverified"));
  row("Plan",labels[a.tier]+" · "+a.source);
  const matches=snapshot.accounts.filter(b=>b!==a&&a.email.includes("@")&&baseEmail(b.email)===baseEmail(a.email));
  row("Other possible plus aliases",matches.length);
  for(const b of matches)details.append(node("p",b.email));
  details.append(node("small","Matching addresses can belong to different people. Check activity before taking action."));
  document.body.append(dialog);dialog.showModal();
  try{
   if(!a.accountId)throw Error();
   const r=await request(a.accountId);
   if(!r.ok)throw Error();
   const report=await r.json();
   if(active!==dialog||!eligible())return;
   if(report.accountId!==a.accountId||!Array.isArray(report.months))throw Error();
   info.replaceChildren(node("h3","Credit activity"));
   row("First quiz recorded",stamp(report.firstQuiz),info);
   for(const m of report.months)row(m.month+" (UTC)",m.used+" credits used",info);
   info.append(node("small","Monthly totals reflect recorded credit usage. Dates above are shown in your local time."));
  }catch{if(active===dialog)info.textContent="Activity unavailable. Refresh the dashboard and try again.";}
 }
 function table(){
  if(!eligible()||!snapshot)return;
  const q=search.value.trim().toLowerCase(),rows=snapshot.accounts.filter(a=>(select.value==="all"||a.tier===select.value)&&a.email.toLowerCase().includes(q));
  const body=$("owner-rows");body.replaceChildren();
  for(const a of rows){const tr=node("tr");const cell=node("td"),link=node("button",a.email);
   link.type="button";link.style.cssText="background:none;color:#08614b;text-decoration:underline;text-underline-offset:3px;border:0;padding:5px 0;font:inherit;cursor:pointer;white-space:normal;overflow-wrap:anywhere;text-align:left";
   link.onclick=()=>inspect(a);cell.append(link);tr.append(cell);
   for(const val of [labels[a.tier],a.source,a.joined?new Date(a.joined).toLocaleDateString():"—",a.enabled?(a.verified?"Verified":"Unverified"):"Disabled"]){tr.append(node("td",val));}body.append(tr);}
  $("owner-result-count").textContent=rows.length.toLocaleString()+" of "+snapshot.total.toLocaleString()+" accounts";
  $("owner-empty").hidden=rows.length>0;$("owner-empty").textContent="No matching accounts.";
 }
 function render(s){
  snapshot=s;
  const metrics=$("owner-metrics");metrics.replaceChildren();
  for(const [label,n] of [["Total accounts",s.total],["Email verified",s.verified],["Last 30 days",s.days.reduce((a,b)=>a+b.count,0)],["Plus + Pro",s.counts.plus+s.counts.pro]]){
   const card=node("div",undefined,"owner-metric");card.append(node("span",label),node("strong",n.toLocaleString()));metrics.append(card);
  }
  const chart=$("owner-signups");chart.replaceChildren();
  const max=Math.max(1,...s.days.map(d=>d.count));
  for(const [i,d] of s.days.entries()){
   const slot=node("div",undefined,"owner-day"),track=node("div",undefined,"owner-track"),bar=node("div",undefined,"owner-bar");
   bar.style.height=(d.count/max*100)+"%";slot.title=d.day+": "+d.count+" signup"+(d.count===1?"":"s");
   slot.setAttribute("aria-label",slot.title);slot.tabIndex=0;
   track.append(bar);slot.append(node("span",d.count||"","owner-number"),track,node("span",i===0||i===s.days.length-1?d.day.slice(5):"","owner-date"));chart.append(slot);
  }
  const breakdown=$("owner-breakdown");breakdown.replaceChildren();
  for(const tier of tiers){if(tier==="unknown"&&!s.counts[tier])continue;
   const count=s.counts[tier],line=node("div",undefined,"owner-plan"),top=node("div",undefined,"owner-plan-label"),track=node("div",undefined,"owner-plan-track"),fill=node("div",undefined,"owner-plan-fill owner-"+tier);
   top.append(node("span",labels[tier]),node("strong",count.toLocaleString()+" · "+(s.total?Math.round(count/s.total*100):0)+"%"));fill.style.width=(s.total?count/s.total*100:0)+"%";track.append(fill);line.append(top,track);breakdown.append(line);
  }
  data.hidden=false;table();
 }
 function valid(s){return s&&Number.isSafeInteger(s.total)&&s.total>=0&&Number.isSafeInteger(s.verified)&&s.verified>=0&&s.verified<=s.total&&tiers.every(t=>Number.isSafeInteger(s.counts?.[t])&&s.counts[t]>=0)&&tiers.reduce((a,t)=>a+s.counts[t],0)===s.total&&Array.isArray(s.days)&&s.days.length===30&&s.days.every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d.day)&&Number.isSafeInteger(d.count)&&d.count>=0)&&Array.isArray(s.accounts)&&s.accounts.length===s.total&&s.accounts.every(a=>typeof a.email==="string"&&tiers.includes(a.tier)&&typeof a.source==="string")&&tiers.every(t=>s.accounts.filter(a=>a.tier===t).length===s.counts[t])&&Number.isFinite(Date.parse(s.asOf));}
 async function load(){
  if(busy||!eligible())return;busy=true;const version=++revision;
  clear();status.textContent="Loading account analytics…";refresh.disabled=true;
  try{const r=await request();if(!r.ok)throw Error("Access or service unavailable");const s=await r.json();
   if(version!==revision||!eligible())return;
   if(!valid(s))throw Error("Invalid dashboard data");
   render(s);status.textContent="Last refreshed "+new Date(s.asOf).toLocaleString();
  }catch{if(version===revision&&eligible()){clear();status.textContent="Could not load analytics. Refresh or sign in again.";}}
  finally{if(version===revision){busy=false;refresh.disabled=false;}}
 }
 nav.addEventListener("click",()=>{if(!snapshot)void load();});refresh.addEventListener("click",load);select.addEventListener("change",table);search.addEventListener("input",table);
 function reset(){revision++;busy=false;clear();refresh.disabled=false;status.textContent="Select Refresh to load analytics.";}
 root.addEventListener("pagehide",reset);document.getElementById("account-logout")?.addEventListener("click",reset);
 root.setInterval(()=>{if(!eligible()&&!nav.hidden){reset();nav.hidden=true;panel.classList.remove("active");$("nav-dashboard")?.click();}},1000);
}
root.knoviOwnerDashboard={bind,eligible};
})(window);
