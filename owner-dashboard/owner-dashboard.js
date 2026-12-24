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
 function clear(){snapshot=null;data.hidden=true;$("owner-rows").replaceChildren();$("owner-signups").replaceChildren();$("owner-breakdown").replaceChildren();$("owner-metrics").replaceChildren();search.value="";select.value="all";}
 function node(tag,txt,cls){const el=document.createElement(tag);if(txt!==undefined)el.textContent=txt;if(cls)el.className=cls;return el;}
 function table(){
  if(!eligible()||!snapshot)return;
  const q=search.value.trim().toLowerCase(),rows=snapshot.accounts.filter(a=>(select.value==="all"||a.tier===select.value)&&a.email.toLowerCase().includes(q));
  const body=$("owner-rows");body.replaceChildren();
  for(const a of rows){const tr=node("tr");for(const val of [a.email,labels[a.tier],a.source,a.joined?new Date(a.joined).toLocaleDateString():"—",a.enabled?(a.verified?"Verified":"Unverified"):"Disabled"]){tr.append(node("td",val));}body.append(tr);}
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
