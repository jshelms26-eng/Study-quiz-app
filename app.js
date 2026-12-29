(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = window.estudiosoStorageKey("studyPlatform.savedQuizzes.v1");
  const ownsStorage = () => STORAGE_KEY && STORAGE_KEY === window.estudiosoStorageKey("studyPlatform.savedQuizzes.v1");
  const state = { notes: "", questions: [], index: 0, score: 0, missed: [], answered: false };

  const els = {
    topic: $("topic-input"), count: $("question-count"), type: $("question-type"),
    difficulty: $("difficulty"), file: $("notes-file"), notes: $("notes-input"),
    fileBadge: $("file-badge"), previews: $("pdf-previews"), status: $("status-msg"),
    generate: $("generate-btn"), setup: $("setup-view"), quiz: $("quiz-view"),
    results: $("results-view"), progress: $("question-progress"), liveScore: $("live-score"),
    question: $("question-text"), options: $("options-list"), feedback: $("feedback-box"),
    next: $("next-btn"), final: $("final-score"), restart: $("restart-btn"),
    newQuiz: $("new-quiz-btn"), saved: $("saved-quizzes-list")
  };

  let creditStatus = null;
  // Feature presentation only; the credit API remains the authority for charged actions.
  window.knoviVerifiedTier = () => ownsStorage() && creditStatus && Date.parse(creditStatus.resetAt) > Date.now() ? creditStatus.tier : null;
  let creditRequest = 0;
  function updateCreditPreview() {
    const globalCredit=$("workspace-credit"),tutorTile=$("dashboard-tutor-cost");
    const unlimited = creditStatus?.tier === "unlimited";
    if(globalCredit)globalCredit.textContent=unlimited ? "∞ credits" : creditStatus?creditStatus.remaining.toLocaleString()+" credits remaining":"Credits unavailable";
    if(tutorTile)tutorTile.textContent=creditStatus?.tutorAvailable?creditStatus.tutorCost+" credits per response":creditStatus?"Not yet enabled":"Availability unverified";
    const node = $("quiz-credit-preview");
    const fc = $("fc-cost");
    if (fc) fc.textContent = creditStatus && !creditStatus.flashcardCost ? "Price unavailable. Refresh your balance." : creditStatus ? creditStatus.flashcardCost + " credits per deck · " + creditStatus.remaining + " remaining" : "Credit balance unavailable. Refresh your balance on Overview.";
    const sum = $("sum-cost");
    if (sum) sum.textContent = creditStatus && !creditStatus.summaryCost ? "Price unavailable. Refresh your balance." : creditStatus ? creditStatus.summaryCost + " credits per guide · " + creditStatus.remaining + " remaining" : "Credit balance unavailable. Refresh your balance on Overview.";
    const tc = $("tutor-cost");
    if (tc) tc.textContent = !creditStatus ? "Credit balance unavailable — refresh to retry." : !creditStatus.tutorAvailable ? "AI Tutor is not enabled yet." : creditStatus.tutorCost + " credits per response · " + creditStatus.remaining + " remaining";
    if ($("tutor-send")) $("tutor-send").disabled = !creditStatus?.tutorAvailable || creditStatus.remaining < creditStatus.tutorCost || $("tutor-form")?.dataset.busy === "true";
    const ec = $("exam-cost");
    if (ec) ec.textContent = creditStatus && !creditStatus.examCost ? "Price unavailable. Refresh your balance." : creditStatus ? creditStatus.examCost + " credits per exam · " + creditStatus.remaining + " remaining · Retakes free" : "Credit balance unavailable. Refresh to retry.";
    const pc = $("ap-cost");
    if (pc) pc.textContent = creditStatus && !creditStatus.planCost ? "Price unavailable. Refresh your balance." : creditStatus ? creditStatus.planCost + " credits per AI plan · " + creditStatus.remaining + " remaining · Task tracking free" : "Credit balance unavailable. Refresh to retry.";
    if (unlimited) {
      for (const [el,price] of [[fc,creditStatus.flashcardCost],[sum,creditStatus.summaryCost],
          [tc,creditStatus.tutorAvailable && creditStatus.tutorCost],[ec,creditStatus.examCost],
          [pc,creditStatus.planCost],[node,creditStatus.quizCosts[Number(els.count?.value)]]]) {
        if (el && price) el.textContent = "Unlimited credits · No charge";
      }
      return;
    }
    if (!node) return;
    const cost = creditStatus?.quizCosts?.[Number(els.count?.value)];
    node.textContent = Number.isInteger(cost)
      ? cost + " credits for the requested quiz size" + (creditStatus.remaining < cost ? " · Not enough credits" : "")
      : "Credit cost unavailable — refresh balance before generating.";
  }
  els.count?.addEventListener("change", updateCreditPreview);
  updateCreditPreview();

  function renderCreditStatus(message, loading = false) {
    const balance = $("credit-balance"), tier = $("credit-tier"), reset = $("credit-reset"), bar = $("credit-progress");
    if (!balance || !tier || !reset || !bar) return;
    if (creditStatus?.tier === "unlimited") {
      balance.textContent = "∞ Unlimited credits";
      tier.textContent = "Unlimited";
      reset.textContent = "No monthly cap. Up to 30 generations per UTC hour. Provider limits apply.";
      bar.hidden = true;
    } else if (creditStatus) {
      balance.textContent = creditStatus.remaining.toLocaleString() + " / " + creditStatus.allowance.toLocaleString() + " credits remaining";
      tier.textContent = creditStatus.tier[0].toUpperCase() + creditStatus.tier.slice(1);
      reset.textContent = "Resets " + new Date(creditStatus.resetAt).toLocaleDateString(undefined, {timeZone: "UTC", month: "long", day: "numeric", year: "numeric"}) + " (UTC)";
      bar.max = creditStatus.allowance; bar.value = creditStatus.remaining; bar.hidden = false;
    } else {
      balance.textContent = loading ? "Checking balance…" : "Balance unavailable"; tier.textContent = loading ? "Loading" : "Not verified"; reset.textContent = message || "Refresh balance to retry."; bar.hidden = true;
    }
    updateCreditPreview();
  }
  const validPrice = n => Number.isSafeInteger(n) && n > 0;
  function parseCredits(c) {
    const unlimited = c?.tier === "unlimited" && c.remaining === null && c.allowance === null;
    if (!unlimited && (!c || !["free","plus","pro"].includes(c.tier) || !validPrice(c.allowance) ||
        !Number.isSafeInteger(c.remaining) || c.remaining < 0 || c.remaining > c.allowance)) return null;
    if (
        typeof c.resetAt !== "string" || !(Date.parse(c.resetAt) > Date.now())) return null;
    // An incomplete feature quote must never invalidate the account balance.
    const prices = {};
    for (const key of ["planCost","examCost","flashcardCost","summaryCost","tutorCost"]) {
      if (validPrice(c[key])) prices[key] = c[key];
    }
    const quizCosts = {};
    for (const n of [5,8,10,20]) if (validPrice(c.quizCosts?.[n])) quizCosts[n] = c.quizCosts[n];
    return {tier:c.tier, allowance:c.allowance, remaining:unlimited ? Infinity : c.remaining, resetAt:c.resetAt,
      ...prices, quizCosts, tutorAvailable:c.tutorAvailable === true && !!prices.tutorCost};
  }

  async function refreshCredits() {
    const request = ++creditRequest;
    const button = $("credit-refresh");
    const signIn = "Sign in again to check your balance.";
    if (!window.knoviVerifiedTier()) creditStatus=null;
    const fail=message=>{creditStatus=null;renderCreditStatus(message);};
    if (button) button.disabled = true;
    renderCreditStatus("Checking your balance…", true);
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (request !== creditRequest) return;
        if (!ownsStorage()) return fail(signIn);
        try {
          const response = await signedQuizRequest({action:"credit_status"});
          const data = response.ok ? await response.json() : null;
          if (request !== creditRequest) return;
          if (!ownsStorage() || response.status === 401) return fail(signIn);
          if (response.status === 403) return fail("Credit access denied (403). Sign out and sign back in.");
          if (response.ok) {
            creditStatus = parseCredits(data?.credits);
            return renderCreditStatus("Incomplete balance data. Refresh your balance.");
          }
          if (attempt || (response.status !== 429 && response.status < 500))
            return fail("Balance request failed (" + response.status + "). Try again shortly.");
        } catch (error) {
          if (request !== creditRequest) return;
          if (!ownsStorage()) return fail(signIn);
          if (error instanceof SyntaxError) return fail("Unexpected balance response. Reload Knovi.");
          if (error.identityStatus && error.identityStatus < 500 && error.identityStatus !== 429)
            return fail("Account verification failed (" + error.identityStatus + "). Sign in again.");
          if (attempt) return fail("Couldn’t reach the credit service. Check your connection and refresh.");
        }
        // Only retry the read-only status action. Generation can spend credits.
        await new Promise(resolve => setTimeout(resolve, 800));
      }
    } finally {
      if (request === creditRequest) {if(button) button.disabled=false;window.dispatchEvent(new Event("knovi-credit-updated"));}
    }
  }
  $("credit-refresh")?.addEventListener("click", refreshCredits);

  const setStatus = (message, kind) => {
    if (!els.status) return;
    els.status.textContent = message || "";
    els.status.dataset.state = kind || "info";
  };
  const showView = (view) => {
    [els.setup, els.quiz, els.results].forEach((node) => node && node.classList.add("hidden"));
    if (view) view.classList.remove("hidden");
  };
  // Shared checkpoint handoff: never starts a paid request or discards an active quiz silently.
  window.estudiosoPrepareCheckpoint = ({title,notes,count=5}) => {
    if(!ownsStorage()||!els.generate||els.generate.disabled){alert("Sign in or wait for the current quiz request to finish.");return false;}
    if(typeof notes!=="string"||![5,8,10].includes(count))return false;
    if(!els.quiz.classList.contains("hidden")&&!confirm("Leave the current quiz attempt and prepare a checkpoint?"))return false;
    if(els.notes.value.trim()&&els.notes.value.trim()!==notes.trim()&&!confirm("Replace the notes currently in the Quiz Generator?"))return false;
    els.topic.value=String(title).slice(0,100);els.notes.value=notes;els.count.value=String(count);
    els.type.value="Mixed";els.difficulty.value="Medium";
    els.count.dispatchEvent(new Event("change"));
    document.querySelector('[data-tab="quiz-tab"]')?.click();showView(els.setup);
    setStatus(notes.trim().length<80?"Checkpoint prepared. Add more source notes before generating.":notes.length>24000?"Checkpoint prepared. Shorten the source notes to 24,000 characters before generating.":"Checkpoint prepared. Review the notes and credit cost before clicking Generate Quiz.","info");
    els.generate.focus();return true;
  };
  const safeRead = () => {
    try {
      if (!ownsStorage()) return [];
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (_) { return []; }
  };
  const safeWrite = (items) => {
    try { if (ownsStorage()) localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 30))); }
    catch (_) { setStatus("Quiz created, but browser storage is full. You can still finish this quiz.", "warning"); }
  };
  function cleanContrast(item, options, answer) {
    const c = item.contrast;
    if (options.length !== 4 || !options.includes(c?.choice) || c.choice === answer ||
        typeof c.reason !== "string" || !c.reason.trim() || c.reason.length > 300) return {};
    return {contrast: {choice:c.choice, reason:c.reason.trim()}};
  }

  function explainAnswer(q, selected) {
    return q.contrast && q.contrast.choice === selected
      ? q.explanation + " Why “" + selected + "” doesn't fit: " + q.contrast.reason
      : q.explanation;
  }

  const cleanQuestion = (item) => {
    if (!item || typeof item.question !== "string" || !item.question.trim()) return null;
    const options = Array.isArray(item.options) ? item.options.map((v) => String(v).trim()).filter(Boolean) : [];
    const answer = String(item.answer || "").trim();
    if (options.length < 2 || !options.includes(answer)) return null;
    return {
      question: item.question.trim(),
      options: [...new Set(options)],
      answer,
      ...cleanContrast(item, options, answer),
      explanation: String(item.explanation || "Review the related idea in your notes.").trim(),
      ...(typeof item.topic === "string" && item.topic.trim() && item.topic.trim().length <= 100 ? {topic:item.topic.trim()} : {})
    };
  };

  for (const id of ["notes-input","plan-notes-input","ap-notes","fc-notes","sum-notes","tutor-notes","exam-notes"]) {
    window.knoviNotes?.($(id));
  }
  // Restricted production pilot only. The server remains disabled until owner approval
  // and rejects all unselected subjects, regardless of this client-side preference.
  // Merge this review branch only after authorized public rollout.
  const PRODUCTION_PUBLIC_BILLING_ENABLED = true;
  const PRODUCTION_BILLING_URL = "https://e5wsyc5iw2fujvaxcdqne5cmni0ccatq.lambda-url.us-east-2.on.aws/";
  const productionUI = window.knoviBillingCandidate;
  const pilotStorageKey="knovi.billing.pilot";
  function productionActive(){
    if(!ownsStorage()||!productionUI)return false;
    try{
      const account=window.estudiosoAccount();
      const active=productionUI.pilotRequested({origin:location.origin,endpoint:PRODUCTION_BILLING_URL,search:location.search,account,storedAccount:sessionStorage.getItem(pilotStorageKey),publicEnabled:PRODUCTION_PUBLIC_BILLING_ENABLED});
      if(active&&!PRODUCTION_PUBLIC_BILLING_ENABLED)sessionStorage.setItem(pilotStorageKey,account);
      return active;
    }catch{return false;}
  }
  let pendingIdentity;
  async function signedAwsRequest(payload, service = "lambda", action = "") {
    const ownerRequest=service==="lambda" && payload?.action==="owner_dashboard";
    if(ownerRequest && !window.knoviOwnerDashboard?.eligible()) throw new Error("Owner dashboard unavailable.");
    const productionRequest=service==="lambda" && typeof payload?.action==="string" && payload.action.startsWith("billing_");
    if(productionRequest && (!productionActive() || !productionUI.actions.has(payload.action))) throw new Error("Billing unavailable.");
    let session;
    try { session = JSON.parse(sessionStorage.getItem("estudioso.session")); } catch {}
    if (!session?.idToken || session.expires <= Date.now()) throw new Error("Sign in to Knovi before generating a quiz.");
    const region = "us-east-2";
    const logins = {"cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x": session.idToken};
    async function identityCall(action, data) {
      const response = await fetch("https://cognito-identity.us-east-2.amazonaws.com/", {
        method: "POST", headers: {"Content-Type":"application/x-amz-json-1.1","X-Amz-Target":"AWSCognitoIdentityService."+action},
        body: JSON.stringify(data), cache:"no-store", signal:AbortSignal.timeout(12000)
      });
      if (!response.ok) throw Object.assign(new Error("AWS identity request failed ("+response.status+"). Check account permissions."), {identityStatus:response.status});
      return response.json();
    }
    // Share concurrent startup calls only within the same session. Never cache settled credentials.
    if (pendingIdentity?.token !== session.idToken) {
      const entry = {token:session.idToken};
      pendingIdentity = entry;
      entry.promise = (async () => {
        const identity = await identityCall("GetId", {IdentityPoolId:"us-east-2:bfaeb922-43f1-40ac-a3d9-0eb7302c5595",Logins:logins});
        const result = await identityCall("GetCredentialsForIdentity",{IdentityId:identity.IdentityId,Logins:logins});
        return {identity, credentials:result.Credentials};
      })().finally(() => { if (pendingIdentity === entry) pendingIdentity = undefined; });
    }
    const {identity, credentials} = await pendingIdentity.promise;
    if (!credentials?.AccessKeyId || !credentials.SecretKey || !credentials.SessionToken) throw new Error("AWS credentials unavailable.");
    if (!ownsStorage()) throw new Error("Your session changed. Sign in again.");
    const url = new URL(productionRequest ? PRODUCTION_BILLING_URL : ownerRequest ? "https://hy3wt6itj5pvapkl3tdzhsrwoa0nrdxr.lambda-url.us-east-2.on.aws/" : service === "dynamodb" ? "https://dynamodb.us-east-2.amazonaws.com/" : "https://wduwdecn3h7o6w62qlfnnjc7ka0dpxmf.lambda-url.us-east-2.on.aws/");
    const body = JSON.stringify(service === "dynamodb" ? payload(identity.IdentityId) : { ...payload, idToken: session.idToken });
    const enc = new TextEncoder();
    const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,"0")).join("");
    const hash = async value => hex(await crypto.subtle.digest("SHA-256",enc.encode(value)));
    const hmac = async (key,value) => crypto.subtle.sign("HMAC",await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["sign"]),enc.encode(value));
    const timestamp = new Date().toISOString().replace(/[:-]|\.\d{3}/g,"");
    const date = timestamp.slice(0,8);
    const bodyHash = await hash(body);
    const headers = {"content-type":"application/json","host":url.host,"x-amz-content-sha256":bodyHash,"x-amz-date":timestamp,"x-amz-security-token":credentials.SessionToken};
    if (service === "dynamodb") { headers["content-type"] = "application/x-amz-json-1.0"; headers["x-amz-target"] = "DynamoDB_20120810."+action; }
    const names = Object.keys(headers).sort();
    const signed = names.join(";");
    const canonical = ["POST","/","",names.map(n=>n+":"+headers[n]+"\n").join(""),signed,bodyHash].join("\n");
    const scope = date+"/"+region+"/"+service+"/aws4_request";
    const stringToSign = ["AWS4-HMAC-SHA256",timestamp,scope,await hash(canonical)].join("\n");
    let signingKey = await hmac(enc.encode("AWS4"+credentials.SecretKey),date);
    for (const part of [region,service,"aws4_request"]) signingKey = await hmac(signingKey,part);
    const signature = hex(await hmac(signingKey,stringToSign));
    delete headers.host;
    headers.authorization = "AWS4-HMAC-SHA256 Credential="+credentials.AccessKeyId+"/"+scope+", SignedHeaders="+signed+", Signature="+signature;
    if (!ownsStorage()) throw new Error("Your session changed. Sign in again.");
    let response;
    try{response=await fetch(url,{method:"POST",headers,body,credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(service==="lambda" && payload.action!=="credit_status"?45000:15000)});}
    catch{throw new Error(service==="lambda"?"Connection interrupted. Generation and credit status may be uncertain. Refresh your balance before retrying.":"Cloud request interrupted. Refresh saved data before retrying.");}
    if (!ownsStorage()) throw new Error("Your session changed. Sign in again.");
    return response;
  }

  window.knoviOwnerDashboard?.bind(()=>signedAwsRequest({action:"owner_dashboard"}));

  // A link carries only an opaque referral code; the server verifies eligibility.
  const referralKey="knovi.pendingReferral";
  const pendingReferral=()=>{try{const r=JSON.parse(sessionStorage.getItem(referralKey)||"null");if(r&&/^[a-f0-9]{32}$/.test(r.code)&&r.expires>Date.now())return r.code;sessionStorage.removeItem(referralKey);}catch{}return null;};
  if($("referral-welcome")) $("referral-welcome").hidden=!pendingReferral();
  let referralClaimFlight;
  async function submitPendingReferral(){
    if(!ownsStorage()||!pendingReferral())return;
    if(referralClaimFlight)return referralClaimFlight;
    referralClaimFlight=(async()=>{
      const code=pendingReferral(), node=$("referral-claim-status");
      try{
        const response=await signedAwsRequest({action:"referral_claim",code});
        if(!response.ok)throw Error("Referral verification unavailable.");
        const data=await response.json();
        const messages={pending:"Invite accepted. Generate your first AI quiz within 7 days to qualify.",rewarded:"Your referral reward has been granted.",limited:"This inviter reached the monthly limit. No reward was issued.",ineligible:"This account is not eligible for a new-user referral.",invalid:"This referral link is invalid or belongs to you.",expired:"The qualifying period has expired."};
        if(!messages[data?.status])throw Error("Referral status unavailable.");
        if(node)node.textContent=messages[data.status];
        if(pendingReferral()===code)sessionStorage.removeItem(referralKey);
        return data.status;
      }catch{if(node)node.textContent="Couldn't verify the invite yet. Refresh referrals before generating a quiz.";return "retry";}
    })().finally(()=>{referralClaimFlight=null;});
    return referralClaimFlight;
  }
  let generating=false;
  const signedQuizRequest = async payload => {
    if(!payload.requestId)return signedAwsRequest(payload);
    if(generating)throw Error("A study request is still running. Please wait for it to finish.");
    generating=true;
    try {
    if(payload.action==="quiz" && pendingReferral()){
      const status=await submitPendingReferral();
      if(status==="retry")throw Error("Your referral could not be verified yet. Refresh referrals or try again later.");
    }
    return await signedAwsRequest(payload);
    } finally { generating=false; }
  };
  let referralStatusFlight;
  async function refreshReferral(){
    if(!ownsStorage()||!$("referral-progress"))return;
    if(referralStatusFlight)return referralStatusFlight;
    referralStatusFlight=(async()=>{
      const node=$("referral-progress"), link=$("referral-link"),copy=$("referral-copy");
      copy.disabled=true;link.value="";node.textContent="Checking referral status…";
      await submitPendingReferral();
      try{
        const response=await signedAwsRequest({action:"referral_status"});
        if(!response.ok)throw Error();
        const r=await response.json();
        if(!ownsStorage())return;
        if(!/^[a-f0-9]{32}$/.test(r.code||"")) {node.textContent="Verify your account email to invite friends.";return;}
        link.value="https://studyknovi.app/?ref="+r.code;copy.disabled=false;
        node.textContent=(Number.isInteger(r.successfulThisMonth)?r.successfulThisMonth:0)+" of 5 successful referrals this month.";
        const statusMessages={pending:"Your invite is awaiting your first generated AI quiz.",rewarded:"Your new-user referral bonus has been granted.",limited:"Your inviter reached the monthly limit; no bonus was granted.",expired:"Your first AI quiz was outside the 7-day qualification period."};
        if(statusMessages[r.status])$("referral-claim-status").textContent=statusMessages[r.status];
        if(r.status==="rewarded")void refreshCredits();
      }catch{node.textContent="Referral service unavailable. Try refreshing again.";}
    })().finally(()=>{referralStatusFlight=null;});
    return referralStatusFlight;
  }
  $("workspace-credit-link")?.addEventListener("click",()=>void refreshReferral());
  $("workspace-referral-link")?.addEventListener("click",()=>{const d=$("credit-dialog");if(!d.open)d.showModal();$("referral-panel")?.scrollIntoView({block:"nearest"});void refreshReferral();});
  $("referral-refresh")?.addEventListener("click",()=>void refreshReferral());
  $("referral-copy")?.addEventListener("click",async()=>{const link=$("referral-link");if(!link?.value)return;try{await navigator.clipboard.writeText(link.value);$("referral-progress").textContent="Invite link copied.";}catch{link.select();$("referral-progress").textContent="Select and copy the invite link.";}});
  if(ownsStorage()&&pendingReferral())void submitPendingReferral().then(status=>{if(status)$("workspace-referral-link")?.classList.add("referral-invited");});
  const productionPanel=$("production-billing");
  if(productionPanel && productionUI){
    const loading=$("plan-loading");
    let planTimeout;
    $("workspace-credit-link").addEventListener("click",()=>{
      if(!loading)return;
      loading.hidden=false;
      loading.textContent=productionActive()?"Checking your subscription…":"Subscription management is available at studyknovi.app.";
      clearTimeout(planTimeout);
      planTimeout=setTimeout(()=>{if(productionPanel.hidden && productionActive())loading.textContent="Couldn’t verify your plan. Close and reopen Credits to retry.";},18000);
    });
    new MutationObserver(()=>{if(loading&&!productionPanel.hidden){loading.hidden=true;clearTimeout(planTimeout);}}).observe(productionPanel,{attributes:true,attributeFilter:["hidden"]});
    const controller=productionUI.bind({
      panel:productionPanel,status:$("production-billing-status"),plus:$("production-plus"),
      pro:$("production-pro"),portal:$("production-portal"),refresh:$("production-refresh"),
      open:$("workspace-credit-link"),dialog:$("credit-dialog"),
      request:async(payload)=>{
        if(payload.action==="billing_checkout"){
          const tier=window.knoviVerifiedTier();
          if(!tier)throw Error("Refresh your verified credit balance before checkout.");
          if(tier!=="free")throw Error("This account already has membership access. Use support or manage subscription.");
        }
        const response=await signedQuizRequest(payload);
        if(!response.ok)throw Error("Billing unavailable");
        const result=await response.json();
        if(payload.action==="billing_status")await refreshCredits();
        return result;
      },
      session:()=>sessionStorage.getItem("estudioso.session"),active:productionActive,canCheckout:()=>window.knoviVerifiedTier()==="free",
      redirect:url=>location.assign(url),returned:new URLSearchParams(location.search).get("checkout")
    });
    // The return query only opens the dialog. It never grants access.
    if(productionActive() && ["complete","cancelled"].includes(new URLSearchParams(location.search).get("checkout"))){
      $("workspace-credit-link")?.click();
      controller.reload();
    }
  }
  async function db(action, params) {
    if(!["GetItem","PutItem","DeleteItem","Query"].includes(action))throw new Error("Unsupported storage action.");
    const response = await signedAwsRequest(id => ({TableName:"EstudiosoUserData", ...params(id)}), "dynamodb", action);
    if (!response.ok) throw new Error("Cloud storage request failed (" + response.status + "). Check DynamoDB permissions.");
    return response.json();
  }
  const cloudKey = (id,item) => ({userId:{S:id},itemId:{S:item}});
  const cloudPut = (item,value) => db("PutItem", id => ({Item:{...cloudKey(id,item),data:{S:JSON.stringify(value)}}}));
  const cloudDelete = item => db("DeleteItem", id => ({Key:cloudKey(id,item)}));
  let cloudQuizzes = [];
  let cloudReady = false;
  async function loadCloudQuizzes() {
    const items = []; let cursor;
    do {
      const page = await db("Query", id => ({KeyConditionExpression:"userId = :u AND begins_with(itemId, :q)",ExpressionAttributeValues:{":u":{S:id},":q":{S:"quiz#"}},ConsistentRead:true,...(cursor?{ExclusiveStartKey:cursor}:{})}));
      for (const entry of page.Items || []) { try { const q = JSON.parse(entry.data.S); if (Array.isArray(q.questions) && typeof q.id === "string" && entry.itemId.S === "quiz#"+q.id) {
        if(!q.questions.length || q.questions.length>100)continue;
        const questions=q.questions.map(cleanQuestion).filter(v=>v && v.options.length>=2 && v.options.length<=12);
        if(questions.length)items.push({id:q.id,questions,title:typeof q.title==="string"?q.title.slice(0,240):"",difficulty:typeof q.difficulty==="string"?q.difficulty.slice(0,32):"",createdAt:typeof q.createdAt==="string"?q.createdAt:""});
      } } catch (_) {} }
      cursor = page.LastEvaluatedKey;
    } while (cursor && Object.keys(cursor).length);
    cloudQuizzes = items.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
    cloudReady = true;
  }
  window.estudiosoCloud = { getPlan: async () => { const response = await db("GetItem",id=>({Key:cloudKey(id,"plan#current"),ConsistentRead:true})); return response.Item ? JSON.parse(response.Item.data.S) : null; }, savePlan: value => cloudPut("plan#current",value) };

  // Performance records contain aggregate results only, never notes or individual answers.
  const performanceRecords = new Map(), pendingPerformance = new Map(), savingPerformance = new Set();
  let performanceLoaded=false, performanceTruncated=false, performanceLoad=0, performanceVisible=15;
  let performanceMessage="Complete a quiz or exam to start tracking results.";
  function cleanPerformance(r) {
    if(!r||typeof r.id!=="string"||!/^([0-9a-f-]{36})$/.test(r.id)||
      typeof r.setId!=="string"||!r.setId||r.setId.length>120||
      !["quiz","exam"].includes(r.kind)||typeof r.title!=="string"||!r.title.trim()||r.title.length>100||
      !["Easy","Medium","Hard","Unknown"].includes(r.difficulty)||
      typeof r.completedAt!=="string"||!Number.isFinite(Date.parse(r.completedAt))||
      new Date(r.completedAt).toISOString()!==r.completedAt||
      !Number.isInteger(r.total)||r.total<1||r.total>30||
      !Number.isInteger(r.correct)||r.correct<0||r.correct>r.total||
      !Number.isInteger(r.unanswered)||r.unanswered<0||r.unanswered>r.total-r.correct||
      !Array.isArray(r.topics)||r.topics.length>30)return null;
    const topics=[],seen=new Set();let total=0,correct=0;
    for(const t of r.topics){
      if(typeof t?.topic!=="string"||!t.topic.trim()||t.topic.length>100||!Number.isInteger(t.total)||t.total<1||!Number.isInteger(t.correct)||t.correct<0||t.correct>t.total)return null;
      const key=t.topic.trim().replace(/\s+/g," ").toLowerCase();if(seen.has(key))return null;seen.add(key);
      total+=t.total;correct+=t.correct;topics.push({topic:t.topic.trim(),total:t.total,correct:t.correct});
    }
    if(total>r.total||correct>r.correct||total-correct>r.total-r.correct)return null;
    return {id:r.id,setId:r.setId,kind:r.kind,title:r.title.trim(),difficulty:r.difficulty,completedAt:r.completedAt,total:r.total,correct:r.correct,unanswered:r.unanswered,topics};
  }
  const performanceKey=r=>"result#"+r.completedAt+"#"+r.id;
  function summarizePerformance(records,{days="all",kind="all",repeat="first",now=Date.now()}={}){
    const ordered=records.map(cleanPerformance).filter(Boolean).sort((a,b)=>a.completedAt.localeCompare(b.completedAt)||a.id.localeCompare(b.id));
    const seen=new Set(),selected=[];
    for(const r of ordered){
      if(Date.parse(r.completedAt)>now)continue;
      const key=r.kind+"#"+r.setId,isRepeat=seen.has(key);seen.add(key);
      if(kind!=="all"&&r.kind!==kind||repeat==="first"&&isRepeat||repeat==="repeat"&&!isRepeat)continue;
      if(days!=="all"&&Date.parse(r.completedAt)<now-Number(days)*86400000)continue;
      selected.push({...r,isRepeat,percent:Math.round(r.correct/r.total*100)});
    }
    let total=0,correct=0;const groups=new Map();
    for(const r of selected){
      total+=r.total;correct+=r.correct;
      for(const t of r.topics){
        const key=t.topic.toLowerCase().replace(/\s+/g," ").trim();
        const g=groups.get(key)||{topic:t.topic,total:0,correct:0,attempts:0};
        g.total+=t.total;g.correct+=t.correct;g.attempts++;groups.set(key,g);
      }
    }
    const topics=[...groups.values()].map(g=>({...g,percent:Math.round(g.correct/g.total*100),eligible:g.total>=5&&g.attempts>=2})).sort((a,b)=>a.correct/a.total-b.correct/b.total||b.total-a.total||a.topic.localeCompare(b.topic));
    return {selected,total,correct,accuracy:total?Math.round(correct/total*100):null,topics};
  }
  function performanceTopics(questions,answers){
    const groups=new Map();
    questions.forEach((q,i)=>{
      if(typeof q.topic!=="string"||!q.topic.trim()||q.topic.length>100)return;
      const key=q.topic.trim().toLowerCase().replace(/\s+/g," "),g=groups.get(key)||{topic:q.topic.trim(),total:0,correct:0};
      g.total++;if(answers[i]===q.answer)g.correct++;groups.set(key,g);
    });return [...groups.values()];
  }
  function perfEl(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
  function dashboardSummary(records,now=Date.now()){
    const data=summarizePerformance(records,{days:"30",repeat:"first",now});
    const latest=summarizePerformance(records,{days:"all",repeat:"all",now}).selected.slice(-3).reverse();
    const priority=data.topics.find(t=>t.eligible&&t.correct/t.total<.7);
    return {attempts:data.selected.length,questions:data.total-data.selected.reduce((n,r)=>n+r.unanswered,0),accuracy:data.accuracy,latest,priority:priority||null};
  }
  function renderDashboardPerformance(){
    if(!ownsStorage())return;
    const all=new Map(performanceRecords);for(const [id,r] of pendingPerformance)all.set(id,r);
    const data=dashboardSummary([...all.values()]);
    const known=performanceLoaded||all.size>0;
    $("dashboard-attempts").textContent=known?String(data.attempts):"—";
    $("dashboard-questions").textContent=known?String(data.questions):"—";
    $("dashboard-accuracy").textContent=data.accuracy===null?"—":data.accuracy+"%";
    $("dashboard-performance-status").textContent=performanceMessage+(performanceTruncated?" Based on the most recent 500 loaded results.":"")+(pendingPerformance.size?" Unsynced results included.":"")+(known&&!data.attempts?" No first recorded attempts in the last 30 days.":"");
    $("dashboard-performance-status").hidden=performanceMessage==="Performance history loaded." && !performanceTruncated && !pendingPerformance.size;
    const recent=$("dashboard-recent");recent.replaceChildren();
    for(const r of data.latest){
      const row=perfEl("div"),title=perfEl("strong",r.title),score=perfEl("strong",r.percent+"%");
      row.className="dashboard-recent-row";
      title.append(perfEl("small",(r.kind==="exam"?"Practice exam":"Quiz")+" · "+new Date(r.completedAt).toLocaleDateString()+(r.isRepeat?" · Retake":"")));
      row.append(title,score);recent.append(row);
    }
    const priority=$("dashboard-priority");priority.hidden=!data.priority;
    priority.textContent=data.priority?"Review next: "+data.priority.topic+" ("+data.priority.correct+"/"+data.priority.total+" correct across "+data.priority.attempts+" attempts).":"";
  }
  function renderPerformance(){
    if(!ownsStorage())return;
    renderDashboardPerformance();
    previewPriorities();
    const status=$("analytics-status"),kpis=$("analytics-kpis"),chart=$("analytics-chart"),topics=$("analytics-topics"),history=$("analytics-history");
    status.textContent=performanceMessage+(performanceTruncated?" Showing the newest 500 saved results; first-attempt labels refer to loaded history.":"")+(pendingPerformance.size?" "+pendingPerformance.size+" result(s) awaiting cloud save.":"");
    $("analytics-retry").hidden=!pendingPerformance.size;
    const all=new Map(performanceRecords);for(const [id,r] of pendingPerformance)all.set(id,r);
    const data=summarizePerformance([...all.values()],{days:$("analytics-range").value,kind:$("analytics-kind").value,repeat:$("analytics-repeat").value});
    kpis.replaceChildren();chart.replaceChildren();topics.replaceChildren();history.replaceChildren();
    const hasData=performanceLoaded||all.size>0;
    for(const [label,value] of [["Completed attempts",hasData?data.selected.length:"—"],["Questions assessed",hasData?data.total:"—"],["Weighted accuracy",data.accuracy===null?"—":data.accuracy+"%"],["Correct answers",hasData?data.correct:"—"]]){
      const box=perfEl("div");box.className="analytics-kpi";box.append(perfEl("span",label),perfEl("strong",String(value)));kpis.append(box);
    }
    if(!data.selected.length){chart.textContent=performanceLoaded?"No matching completed attempts. Try changing the filters.":"History not loaded yet.";topics.textContent="No topic results to show.";history.textContent="No matching results."; $("analytics-more").hidden=true;return;}
    const points=data.selected.slice(-30),ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
    svg.setAttribute("viewBox","0 0 400 180");svg.setAttribute("role","img");svg.setAttribute("aria-label","Scores of the latest "+points.length+" selected attempts in chronological order");
    const make=(tag,attrs,txt)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(txt!==undefined)n.textContent=txt;svg.append(n);return n;};
    for(const p of [0,25,50,75,100]){const y=145-p*1.15;make("line",{x1:38,x2:390,y1:y,y2:y,stroke:"currentColor",opacity:.15});make("text",{x:32,y:y+4,"text-anchor":"end","font-size":10,fill:"currentColor"},p+"%");}
    const coords=points.map((r,i)=>[points.length===1?214:42+i*344/(points.length-1),145-r.percent*1.15]);
    if(coords.length>1)make("polyline",{points:coords.map(p=>p.join(",")).join(" "),fill:"none",stroke:"#388b72","stroke-width":2});
    coords.forEach(([x,y],i)=>{const dot=make("circle",{cx:x,cy:y,r:3.5,fill:"#388b72"});const title=document.createElementNS(ns,"title");title.textContent=points[i].title+": "+points[i].percent+"%";dot.append(title);});
    make("text",{x:42,y:166,"font-size":10,fill:"currentColor"},new Date(points[0].completedAt).toLocaleDateString());
    if(points.length>1)make("text",{x:386,y:166,"text-anchor":"end","font-size":10,fill:"currentColor"},new Date(points.at(-1).completedAt).toLocaleDateString());
    chart.append(svg,perfEl("p","Latest "+points.length+" selected attempts, ordered by completion. Each point is one attempt."));
    if(!data.topics.length)topics.textContent="No topic-tagged questions in these results. New generated quizzes and exams include topic labels.";
    for(const t of data.topics.slice(0,12)){
      const box=perfEl("div");box.className="analytics-row";const bar=perfEl("progress");bar.max=t.total;bar.value=t.correct;bar.setAttribute("aria-label",t.topic+" accuracy");
      const advice=!t.eligible?"More practice data needed":t.percent<70?"Review first: revisit notes, then try fresh questions":t.percent<90?"Review errors and practice again":"Maintain with occasional recall";
      box.append(perfEl("strong",t.topic+" — "+t.percent+"%"),bar,perfEl("p",t.correct+"/"+t.total+" correct · "+t.attempts+" attempts · "+advice));topics.append(box);
    }
    for(const r of data.selected.slice().reverse().slice(0,performanceVisible)){
      const row=perfEl("div");row.className="analytics-row";const del=perfEl("button","Delete result");del.type="button";del.className="secondary-btn small-btn";
      row.append(perfEl("strong",r.title+" — "+r.percent+"%"),perfEl("p",new Date(r.completedAt).toLocaleString()+" · "+(r.kind==="exam"?"Exam":"Quiz")+" · "+r.difficulty+" · "+(r.isRepeat?"Retake":"First recorded attempt")+" · "+r.correct+"/"+r.total),del);
      del.disabled=savingPerformance.has(r.id);
      del.onclick=async()=>{if(!ownsStorage()||savingPerformance.has(r.id)||!confirm("Delete this performance result?"))return;del.disabled=true;
        savingPerformance.add(r.id);
        try{await cloudDelete(performanceKey(r));pendingPerformance.delete(r.id);performanceRecords.delete(r.id);++performanceLoad;performanceMessage="Result deleted.";void loadPerformance();}
        catch{performanceMessage="Could not confirm deletion. Refresh and retry.";}
        finally{savingPerformance.delete(r.id);renderPerformance();}
      };history.append(row);
    }
    $("analytics-more").hidden=data.selected.length<=performanceVisible;
  }
  async function loadPerformance(){
    if(!ownsStorage())return;
    const request=++performanceLoad;performanceMessage="Loading performance history…";renderPerformance();
    try{
      const next=new Map();let cursor,scanned=0;
      do{
        const page=await db("Query",id=>({KeyConditionExpression:"userId = :u AND begins_with(itemId, :p)",ExpressionAttributeValues:{":u":{S:id},":p":{S:"result#"}},ScanIndexForward:false,Limit:100,ConsistentRead:true,...(cursor?{ExclusiveStartKey:cursor}:{})}));
        for(const item of page.Items||[]){scanned++;try{const r=cleanPerformance(JSON.parse(item.data.S));if(r&&item.itemId.S===performanceKey(r))next.set(r.id,r);}catch(_){}}
        cursor=page.LastEvaluatedKey;
      }while(cursor&&Object.keys(cursor).length&&scanned<500);
      if(request!==performanceLoad||!ownsStorage())return;
      // Results saved while the query was running are retained.
      for(const [id,r] of performanceRecords)if(savingPerformance.has(id))next.set(id,r);
      performanceRecords.clear();for(const [id,r] of next)performanceRecords.set(id,r);
      performanceLoaded=true;performanceTruncated=!!(cursor&&Object.keys(cursor).length);performanceMessage="Performance history loaded.";renderPerformance();
    }catch{if(request===performanceLoad&&ownsStorage()){performanceMessage="Cloud history unavailable; showing results already loaded in this page.";renderPerformance();}}
  }
  async function persistPerformance(r){
    if(!ownsStorage()||savingPerformance.has(r.id))return;
    savingPerformance.add(r.id);
    try{await cloudPut(performanceKey(r),r);if(!ownsStorage())return;performanceRecords.set(r.id,r);pendingPerformance.delete(r.id);++performanceLoad;performanceMessage="Result saved to your account.";void loadPerformance();}
    catch{if(ownsStorage())performanceMessage="Result not synced. Retry saving before leaving this page.";}
    finally{savingPerformance.delete(r.id);if(ownsStorage())renderPerformance();}
  }
  function recordPerformance(value){
    const r=cleanPerformance(value);if(!r||!ownsStorage()||pendingPerformance.has(r.id)||performanceRecords.has(r.id))return;
    pendingPerformance.set(r.id,r);renderPerformance();void persistPerformance(r);
  }
  for(const id of ["analytics-range","analytics-kind","analytics-repeat"])$(id).onchange=()=>{performanceVisible=15;renderPerformance();};
  $("analytics-refresh").onclick=()=>void loadPerformance();
  $("analytics-retry").onclick=()=>{for(const r of pendingPerformance.values())void persistPerformance(r);};
  $("analytics-more").onclick=()=>{performanceVisible+=15;renderPerformance();};
  document.querySelector('[data-tab="analytics-tab"]')?.addEventListener("click",()=>void loadPerformance());

  // Device-only practice state. Review records use stable deck positions across shuffles.
  function nextReview(previous, known, now) {
    if (!known) return {step:0, due:now+600000};
    const step = Math.min(6, (previous?.step || 0) + 1);
    const due = new Date(now);
    due.setDate(due.getDate()+[0,1,3,7,14,30,60][step]);
    due.setHours(0,0,0,0);
    return {step,due:due.getTime()};
  }
  function localDay(offset=0, now=Date.now()) {
    const d=new Date(now);
    d.setDate(d.getDate()+offset);
    return localDate(d);
  }
  function dayRun(days, now=Date.now()) {
    const start=days[localDay(0,now)]?.length ? 0 : 1;
    let count=0;
    while(days[localDay(-start-count,now)]?.length) count++;
    return count;
  }
  const dailyKey=STORAGE_KEY+".daily.v1";
  let daily={days:{},schedule:{},exams:[],goal:10,focus:25,rest:5};
  try {
    const prior=ownsStorage() && JSON.parse(localStorage.getItem(dailyKey));
    // Recover each device preference independently, keeping healthy entries.
    if (prior && typeof prior==="object") {
      const validDate = d => typeof d==="string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d));
      daily.days=Object.fromEntries(Object.entries(prior.days||{}).filter(([day,ids])=>validDate(day)&&Array.isArray(ids)));
      daily.schedule=Object.fromEntries(Object.entries(prior.schedule||{}).filter(([,card])=>
        Number.isFinite(card?.due) && Number.isInteger(card.step) && card.step>=0 && card.step<=6));
      if(Array.isArray(prior.exams))daily.exams=prior.exams.filter(e=>validDate(e?.date)&&typeof e.name==="string");
      if(Array.from($("daily-goal").options).some(o=>Number(o.value)===prior.goal))daily.goal=prior.goal;
      for(const k of ["focus","rest"])if(Number.isInteger(prior[k])&&prior[k]>0&&prior[k]<=180)daily[k]=prior[k];
    }
  } catch {}
  function saveDaily(){
    if (!ownsStorage()) return;
    try {localStorage.setItem(dailyKey,JSON.stringify(daily));}
    catch {$("device-warning").hidden=false;$("device-warning").textContent="Device storage unavailable. Changes will last for this page only.";}
  }
  function markReview(id) {
    if(!ownsStorage())return;
    const ids=daily.days[localDay()]??=[];
    if(!ids.includes(id))ids.push(id);
    for(const key of Object.keys(daily.days))if(key<localDay(-30))daily.days[key]=[1];
    saveDaily();renderToday();
  }
  function dueCards(now=Date.now()){
    return Object.values(daily.schedule).filter(x=>x.due<=now).length;
  }
  function renderToday(){
    if(!ownsStorage())return;
    $("today-date").textContent=new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"});
    const count=daily.days[localDay()]?.length||0;
    const dashboardVisible=$("dashboard-tab").classList.contains("active");
    const previous=Number($("daily-count").dataset.count);
    if(!dashboardVisible&&count>previous)$("daily-count").dataset.pending="true";
    $("daily-count").dataset.count=String(count);
    $("daily-count").textContent=count+" / "+daily.goal+" reviews";
    $("daily-meter").max=daily.goal;$("daily-meter").value=count;
    $("study-streak").textContent=dayRun(daily.days)+" day streak";
    $("daily-goal").value=String(daily.goal);
    const week=$("study-week");week.replaceChildren();
    for(let i=-6;i<=0;i++){
      const date=localDay(i), n=daily.days[date]?.length||0;
      const day=perfEl("span",new Date(date+"T12:00:00").toLocaleDateString(undefined,{weekday:"short"}));
      day.append(perfEl("b",n||"–"));day.dataset.active=String(n>0);week.append(day);
    }
    week.lastElementChild.setAttribute("aria-current","date");
    if(dashboardVisible&&(count>previous||$("daily-count").dataset.pending)&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
      delete $("daily-count").dataset.pending;
      $("daily-count").animate([{opacity:.35,transform:"translateY(8px)"},{opacity:1,transform:"none"}],{duration:180,easing:"ease-out"});
      week.lastElementChild.animate([{boxShadow:"0 0 0 0 #ccf66eaa"},{boxShadow:"0 0 0 9px #ccf66e00"}],300);
    }
    for(const span of document.querySelectorAll("[data-deck-id]")){
      let n=0;
      for(let i=0;i<Number(span.dataset.deckSize);i++)if((daily.schedule[span.dataset.deckId+":"+i]?.due||0)<=Date.now())n++;
      span.textContent=span.dataset.title+" · "+n+" new or due";
    }
    const due=dueCards();
    $("today-review").textContent=due?due+" due · Review →":"Review cards →";
    $("exam-when").min=localDay();
    const entries=$("exam-entries");entries.replaceChildren();
    for(const item of daily.exams.filter(e=>e.date>=localDay()).sort((a,b)=>a.date.localeCompare(b.date))){
      const row=perfEl("div"),del=perfEl("button","Remove");
      row.className="today-line";
      const days=Math.round((Date.parse(item.date)-Date.parse(localDay()))/86400000);
      const timing=perfEl("span",(days===0?"Exam today":days===1?"Exam tomorrow":days+" days left")+" · "+new Date(item.date+"T12:00:00").toLocaleDateString());
      if(days<=1)timing.className="exam-urgency";
      row.append(perfEl("strong",item.name),timing);
      del.className="secondary-btn small-btn";del.setAttribute("aria-label","Remove "+item.name);
      del.onclick=()=>{daily.exams=daily.exams.filter(e=>e!==item);saveDaily();renderToday();};
      row.append(del);entries.append(row);
    }
    if(!entries.children.length) entries.textContent="No upcoming exams.";
  }
  $("daily-goal").onchange=e=>{daily.goal=Number(e.target.value);saveDaily();renderToday();};
  $("add-exam").onclick=()=>{const f=$("exam-form");f.hidden=!f.hidden;if(!f.hidden)$("exam-subject").focus();};
  $("exam-form").onsubmit=e=>{
    e.preventDefault();
    const name=$("exam-subject").value.trim(),date=$("exam-when").value;
    if(!name||date<localDay()||!ownsStorage())return;
    daily.exams.push({name,date});saveDaily();renderToday();e.target.reset();e.target.hidden=true;
  };
  let rest=false,deadline=0,left=0,paused=false,clockDuration=0;
  function paintClock(){
    if(deadline){
      left=Math.max(0,deadline-Date.now());
      if(!left){deadline=0;$("clock-status").textContent=rest?"Break complete.":"Focus complete. Time for a break.";}
    }
    const seconds=Math.ceil(left/1000);
    const time=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,"0")).join(":");
    const face=$("clock-face");
    if(face.textContent!==time)face.textContent=time;
    face.parentElement.style.setProperty("--remaining",String(clockDuration?Math.max(0,Math.min(1,left/clockDuration)):0));
    const dial=face.parentElement;
    dial.dataset.state=deadline?"running":paused?"paused":left?"ready":"complete";
    if(dial.dataset.mode!==(rest?"break":"focus"))dial.dataset.mode=rest?"break":"focus";
    $("clock-mode").textContent=rest?"Break":"Focus";
    $("clock-switch").textContent=rest?"Switch to focus":"Take a break";
    $("clock-start").textContent=deadline?"Pause":paused?"Resume":rest?"Start break":"Start focus";
    $("timer-link").hidden=!deadline&&!paused&&left>0;
    $("timer-link").textContent=(rest?"Break ":"Focus ")+(seconds?time:"complete");
  }
  function resetClock(){
    deadline=0;paused=false;left=(rest?daily.rest:daily.focus)*60000;clockDuration=left;
    $("clock-status").textContent="";paintClock();
  }
  $("clock-start").onclick=()=>{
    if(deadline){left=Math.max(0,deadline-Date.now());deadline=0;paused=left>0;}
    else {if(!left)resetClock();deadline=Date.now()+left;paused=false;}
    paintClock();
  };
  $("clock-switch").onclick=()=>{rest=!rest;resetClock();};
  $("clock-reset").onclick=resetClock;
  for(const [id,key] of [["focus-min","focus"],["break-min","rest"]]){
    const input=$(id);input.value=daily[key];
    input.onchange=()=>{
      daily[key]=Math.min(Number(input.max),Math.max(1,Math.round(Number(input.value)||daily[key])));
      input.value=daily[key];saveDaily();
      if(!deadline&&!paused)resetClock();else $("clock-status").textContent="New durations apply after reset.";
    };
  }
  resetClock();renderToday();
  setInterval(()=>{if(deadline)paintClock();},500);
  $("nav-dashboard").addEventListener("click",renderToday);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){paintClock();renderToday();}});
  // Saved decks use the existing identity-scoped cloud storage, separate from quizzes.
  let deck = null, deckIndex = 0, flipped = false, mastered = new Set(), deckSaved = false;
  let deckBusy = false, deckLoad = 0;
  const fcStatus = message => { $("fc-status").textContent = message; };
  const cleanCards = cards => Array.isArray(cards) ? cards.slice(0,20).filter(c =>
    typeof c?.front === "string" && c.front.trim() && c.front.length <= 300 &&
    typeof c?.back === "string" && c.back.trim() && c.back.length <= 1000
  ).map(c => ({front:c.front.trim(),back:c.back.trim()})) : [];
  const cardKeys = new WeakMap();
  let round = [], missed = new Set();
  const cardDue = card => (daily.schedule[cardKeys.get(card)]?.due || 0) <= Date.now();
  function nextDue(){
    for(let n=1;n<=deck.cards.length;n++){
      const i=(deckIndex+n)%deck.cards.length;
      if(cardDue(deck.cards[i]))return i;
    }
    return -1;
  }
  function renderSchedule(){
    if(!deck||!ownsStorage())return;
    const due=deck.cards.filter(cardDue).length;
    const earliest=Math.min(...deck.cards.map(c=>daily.schedule[cardKeys.get(c)]?.due||0));
    $("fc-due").disabled=!due;
    $("fc-due").textContent=due?"Next due card ("+due+")":"All caught up";
    $("fc-schedule").textContent=due?due+" new or due in this deck.":"Next review "+new Date(earliest).toLocaleString();
    $("fc-review").disabled=$("fc-known").disabled=!flipped || !round.length;
    $("fc-card").setAttribute("aria-label",$("fc-text").textContent+(flipped?". Show question":". Reveal answer"));
  }
  $("fc-due").onclick=()=>{
    if(!deck||!ownsStorage())return;
    const i=nextDue();if(i>=0){deckIndex=i;flipped=false;renderCard();$("fc-card").focus();}
  };
  setInterval(()=>{renderSchedule();renderToday();},30000);
  function renderCard() {
    if (!deck || !ownsStorage()) { $("fc-study").hidden = true; return; }
    $("fc-study").hidden = !$("fc-builder").hidden;
    $("fc-study-title").textContent = deck.title;
    const done = !round.length;
    $("fc-round").hidden = done;
    $("fc-again").hidden = !done;
    $("fc-progress").textContent = done ? "Round complete! You got all " + deck.cards.length + " cards." :
      round.length + " left · " + missed.size + " to retry · " + mastered.size + " got it";
    $("fc-side").textContent = flipped ? "Answer" : "Question";
    $("fc-text").textContent = deck.cards[deckIndex][flipped ? "back" : "front"];
    $("fc-card").setAttribute("aria-pressed", String(flipped));
    $("fc-card").setAttribute("aria-label", flipped ? "Show question" : "Reveal answer");
    $("fc-mastery").textContent = done ? "Study again whenever you like. Reviews are free." :
      missed.has(deck.cards[deckIndex]) ? "Retry · You missed this card earlier." :
      flipped ? "How did you do?" : "Try to recall the answer, then flip the card.";
    $("fc-prev").disabled = deckIndex === 0;
    $("fc-next").disabled = deckIndex === deck.cards.length-1;
    $("fc-save").hidden = deckSaved;renderSchedule();
  }
  function showStudy(studying) {
    $("fc-builder").hidden = studying;
    $("fc-library-list").hidden = studying;
    $("fc-study").hidden = !studying;
    $("fc-resume").hidden = !deck;
    if (document.getElementById("flashcards-tab").classList.contains("active")) {
      window.scrollTo({top:0,behavior:"instant"});
      if (studying) $(round.length ? "fc-card" : "fc-again").focus({preventScroll:true});
    }
  }
  $("fc-library").onclick=()=>{showStudy(false);$("fc-resume").focus();};
  $("fc-resume").onclick=()=>{if(deck && ownsStorage())showStudy(true);};
  function openDeck(value, saved) {
    deck = value;
    deck.cards.forEach((card,i)=>cardKeys.set(card,deck.id+":"+i));
    deckSaved = saved;
    startRound();
    showStudy(true);
  }
  $("fc-again").onclick = () => { if (deck && ownsStorage()) {startRound(); $("fc-card").focus();} };
  function startRound() {
    mastered = new Set();
    missed = new Set();
    round = [...deck.cards].sort((a,b)=>Number(cardDue(b))-Number(cardDue(a)));
    deckIndex = deck.cards.indexOf(round[0]);
    flipped = false;
    renderCard();
  }
  function moveCard(delta) {
    if (!deck || !ownsStorage()) return;
    deckIndex = Math.max(0,Math.min(deck.cards.length-1,deckIndex+delta)); flipped = false; renderCard();
  }
  $("fc-card").addEventListener("click", () => { if (deck && ownsStorage()) { flipped = !flipped; renderCard(); } });
  $("fc-prev").addEventListener("click", () => moveCard(-1));
  $("fc-next").addEventListener("click", () => moveCard(1));
  $("fc-unmastered").addEventListener("click", () => {
    if (!deck || !ownsStorage()) return;
    for(let offset=1;offset<=deck.cards.length;offset++){
      const i=(deckIndex+offset)%deck.cards.length;
      if(!mastered.has(deck.cards[i])){deckIndex=i;flipped=false;renderCard();return;}
    }
    fcStatus("All cards marked as known. Shuffle to review again.");
  });
  $("fc-shuffle").addEventListener("click", () => {
    if (!deck || !ownsStorage()) return;
    for (let i=deck.cards.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1));
      [deck.cards[i],deck.cards[j]]=[deck.cards[j],deck.cards[i]];
    }
    round = deck.cards.filter(c=>!mastered.has(c));
    deckIndex=Math.max(0,deck.cards.indexOf(round[0])); flipped=false; renderCard();
  });
  for (const [id,known] of [["fc-review",false],["fc-known",true]]) {
    $(id).addEventListener("click", () => {
      if (!deck || !ownsStorage()) return;
      const card=deck.cards[deckIndex];
      if(!flipped || !round.length)return;
      const key = cardKeys.get(card);
      // Free practice must not advance the spaced schedule multiple times in one day.
      if (!known || cardDue(card) || missed.has(card)) {
        daily.schedule[key] = nextReview(daily.schedule[key],known,Date.now());
      }
      markReview("card:"+key);
      round = round.filter(c=>c!==card);
      if (known) {
        mastered.add(card);
        missed.delete(card);
      } else {
        mastered.delete(card);
        missed.add(card);
        round.push(card);
      }
      if (round.length) deckIndex=deck.cards.indexOf(round[0]);
      flipped=false;
      renderCard();
      $(round.length ? "fc-card" : "fc-again").focus();
    });
  }
  async function loadDecks() {
    const request=++deckLoad, list=$("fc-saved");
    list.textContent="Loading saved decks…";
    if (!ownsStorage()) {list.textContent="Sign in to view your decks."; return;}
    try {
      const items=[]; let cursor;
      do {
        const page=await db("Query",id=>({KeyConditionExpression:"userId = :u AND begins_with(itemId, :p)",ExpressionAttributeValues:{":u":{S:id},":p":{S:"flashcards#"}},ConsistentRead:true,...(cursor?{ExclusiveStartKey:cursor}:{})}));
        for (const item of page.Items||[]) {
          try {
            const d=JSON.parse(item.data.S), cards=cleanCards(d.cards);
            if (typeof d.id==="string" && typeof d.title==="string" && cards.length && item.itemId.S==="flashcards#"+d.id) items.push({...d,cards});
          } catch (_) {}
        }
        cursor=page.LastEvaluatedKey;
      } while (cursor && Object.keys(cursor).length);
      if (!ownsStorage() || request!==deckLoad) return;
      list.replaceChildren();
      if (!items.length) {list.textContent="No saved decks yet.";return;}
      items.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
      for (const d of items) {
        const row=document.createElement("div"), name=document.createElement("span"), study=document.createElement("button"), remove=document.createElement("button");
        row.className="fc-deck"; name.textContent=d.title+" · "+d.cards.length+" cards"; name.dataset.title=d.title;name.dataset.deckId=d.id; name.dataset.deckSize=d.cards.length;
        study.type=remove.type="button"; study.textContent="Study"; remove.textContent="Delete"; remove.className="secondary-btn";
        study.onclick=()=>{if (!deckBusy && ownsStorage()) {if(deck&&!deckSaved&&!confirm("Replace your unsaved deck?"))return;openDeck({...d,cards:d.cards.map(c=>({...c}))},true); fcStatus("Opened saved deck. No credits used.");}};
        remove.onclick=async()=>{
          if (deckBusy || !ownsStorage() || !confirm("Delete this saved deck?")) return;
          remove.disabled=true;
          try {await cloudDelete("flashcards#"+d.id);
            d.cards.forEach((_,i)=>delete daily.schedule[d.id+":"+i]);saveDaily();renderToday(); if (deck?.id===d.id) {deck=null;showStudy(false);renderCard();} await loadDecks();}
          catch {fcStatus("Could not delete deck. Try again.");remove.disabled=false;}
        };
        row.append(name,study,remove); list.append(row);
      }
      renderToday();
    } catch { if (request===deckLoad) list.textContent="Saved decks unavailable. Refresh to retry."; }
  }
  async function saveCurrentDeck() {
    if (!deck || !ownsStorage()) throw new Error("Sign in again.");
    const current=deck;
    const cards=[...current.cards].sort((a,b)=>Number(cardKeys.get(a).split(":").pop())-Number(cardKeys.get(b).split(":").pop()));
    await cloudPut("flashcards#"+current.id,{...current,cards});
    if (deck===current && ownsStorage()) {deckSaved=true;renderCard();}
    await loadDecks();
  }
  $("fc-save").onclick=async()=>{
    if (deckBusy) return;
    deckBusy=true; $("fc-save").disabled=true;
    try {await saveCurrentDeck();fcStatus("Deck saved.");}
    catch {fcStatus("Deck not saved yet. Retry without generating again.");}
    finally {deckBusy=false;$("fc-save").disabled=false;}
  };
  $("fc-copy-notes").onclick=()=>{$("fc-notes").value=els.notes.value.slice(0,24000);fcStatus(els.notes.value.length>24000?"Copied the first 24,000 characters. Review the selected notes.":"Copied notes from Quiz Generator.");};
  $("fc-reload").onclick=()=>void loadDecks();
  document.querySelector('[data-tab="flashcards-tab"]')?.addEventListener("click",()=>{void loadDecks(); if (!creditStatus) void refreshCredits();});
  $("fc-generate").onclick=async()=>{
    if (deckBusy || !ownsStorage()) return;
    if (deck && !deckSaved && !confirm("Your current deck is not saved. Replace it?")) return;
    const notes=$("fc-notes").value.trim(), count=Number($("fc-count").value), title=$("fc-title").value.trim()||"Untitled flashcards";
    if (notes.length<80 || notes.length>24000 || ![10,15,20].includes(count)) {fcStatus("Add 80–24,000 characters of notes and select a valid deck size.");return;}
    deckBusy=true;$("fc-generate").disabled=true;
    try {
      if (!creditStatus || Date.parse(creditStatus.resetAt)<=Date.now()) await refreshCredits();
      if (!creditStatus) throw new Error("Credit balance unavailable. Refresh and try again.");
      if (!creditStatus.flashcardCost) throw new Error("Price unavailable. Refresh your balance.");
      if (creditStatus.remaining<creditStatus.flashcardCost) throw new Error("Not enough credits for this deck.");
      fcStatus("Generating flashcards…");
      const response=await signedQuizRequest({action:"flashcards",notes,count,requestId:crypto.randomUUID()});
      const result=await response.json();
      if (!response.ok) throw new Error(typeof result?.error==="string"?result.error:"Flashcard service unavailable.");
      const cards=window.knoviGenerationQuality.cards(result.cards,count);
      if (!ownsStorage() || !cards.length) throw new Error("No valid, distinct flashcards were returned or your session expired. Refresh credits before retrying.");
      openDeck({id:crypto.randomUUID(),title,createdAt:new Date().toISOString(),cards},false);
      try {await saveCurrentDeck();fcStatus("Generated and saved "+cards.length+" cards.");}
      catch {fcStatus("Cards generated, but cloud save failed. Retry saving without spending more credits.");}
    } catch (error) {fcStatus(error.message||"Unable to generate flashcards.");}
    finally {deckBusy=false;$("fc-generate").disabled=false;if (ownsStorage()) void refreshCredits();}
  };

  // Study guides: plain text rendering, separate identity-scoped saved items.
  let guide=null, guideSaved=false, guideBusy=false, guideLoad=0;
  const sumStatus=message=>{$("sum-status").textContent=message;};
  function cleanGuide(value) {
    const clean=(v,max)=>typeof v==="string" && v.trim().length<=max?v.trim():"";
    const strings=(v,n,max)=>Array.isArray(v)?v.slice(0,n).map(x=>clean(x,max)).filter(Boolean):[];
    const overview=clean(value?.overview,1800);
    const sections=(Array.isArray(value?.sections)?value.sections:[]).slice(0,8).map(s=>({heading:clean(s?.heading,150),points:strings(s?.points,8,900)})).filter(s=>s.heading&&s.points.length);
    const terms=(Array.isArray(value?.terms)?value.terms:[]).slice(0,20).map(t=>({term:clean(t?.term,150),definition:clean(t?.definition,600)})).filter(t=>t.term&&t.definition);
    const takeaways=strings(value?.takeaways,10,500);
    return overview&&sections.length?{overview,sections,terms,takeaways}:null;
  }
  function renderGuide() {
    $("sum-result").hidden=!guide||!ownsStorage();
    $("sum-save").hidden=guideSaved;
    const root=$("sum-content");root.replaceChildren();
    if (!guide||!ownsStorage()) return;
    $("sum-heading").textContent=guide.title;
    const g=guide.summary;
    const element=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
    function section(title) {const n=element("section");n.append(element("h3",title));root.append(n);return n;}
    function bullets(parent,items) {const ul=element("ul");for(const x of items)ul.append(element("li",x));parent.append(ul);}
    section("Overview").append(element("p",g.overview));
    for(const s of g.sections)bullets(section(s.heading),s.points);
    if(g.terms.length){const dl=element("dl");for(const t of g.terms)dl.append(element("dt",t.term),element("dd",t.definition));section("Key terms").append(dl);}
    if(g.takeaways.length)bullets(section("Important takeaways"),g.takeaways);
  }
  function guideText(){
    if(!guide||!ownsStorage())return "";
    const g=guide.summary;
    return [guide.title,"Overview",g.overview,...g.sections.flatMap(s=>[s.heading,...s.points.map(p=>"- "+p)]),...(g.terms.length?["Key terms",...g.terms.map(t=>t.term+": "+t.definition)]:[]),...(g.takeaways.length?["Important takeaways",...g.takeaways.map(t=>"- "+t)]:[])].join("\n\n");
  }
  async function loadGuides(){
    const request=++guideLoad,list=$("sum-saved");list.textContent="Loading study guides…";
    if(!ownsStorage()){list.textContent="Sign in to view your guides.";return;}
    try{
      const items=[];let cursor;
      do{
        const page=await db("Query",id=>({KeyConditionExpression:"userId = :u AND begins_with(itemId, :p)",ExpressionAttributeValues:{":u":{S:id},":p":{S:"summary#"}},ConsistentRead:true,...(cursor?{ExclusiveStartKey:cursor}:{})}));
        for(const item of page.Items||[]){try{const g=JSON.parse(item.data.S),summary=cleanGuide(g.summary);if(typeof g.id==="string"&&typeof g.title==="string"&&summary&&item.itemId.S==="summary#"+g.id)items.push({...g,summary});}catch(_){}}
        cursor=page.LastEvaluatedKey;
      }while(cursor&&Object.keys(cursor).length);
      if(!ownsStorage()||request!==guideLoad)return;
      list.replaceChildren();
      if(!items.length){list.textContent="No saved study guides yet.";return;}
      items.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
      for(const g of items){
        const row=document.createElement("div"),name=document.createElement("span"),open=document.createElement("button"),remove=document.createElement("button");
        row.className="fc-deck";name.textContent=g.title;open.type=remove.type="button";open.textContent="Open";remove.textContent="Delete";remove.className="secondary-btn";
        open.onclick=()=>{if(guideBusy||!ownsStorage())return;if(guide&&!guideSaved&&!confirm("Replace your unsaved guide?"))return;guide=g;guideSaved=true;renderGuide();sumStatus("Opened saved guide. No credits used.");};
        remove.onclick=async()=>{if(guideBusy||!ownsStorage()||!confirm("Delete this study guide?"))return;remove.disabled=true;try{await cloudDelete("summary#"+g.id);if(guide?.id===g.id){guide=null;renderGuide();}await loadGuides();}catch{sumStatus("Could not delete guide.");remove.disabled=false;}};
        row.append(name,open,remove);list.append(row);
      }
    }catch{if(request===guideLoad)list.textContent="Saved guides unavailable. Refresh to retry.";}
  }
  async function saveGuide(){
    if(!guide||!ownsStorage())throw new Error("Sign in again.");
    const current=guide;await cloudPut("summary#"+current.id,current);
    if(guide===current&&ownsStorage()){guideSaved=true;renderGuide();}
    await loadGuides();
  }
  $("sum-copy-notes").onclick=()=>{$("sum-notes").value=els.notes.value.slice(0,24000);sumStatus(els.notes.value.length>24000?"Copied the first 24,000 characters. Review the selected notes.":"Copied notes from Quiz Generator.");};
  $("sum-reload").onclick=()=>void loadGuides();
  document.querySelector('[data-tab="summary-tab"]')?.addEventListener("click",()=>{void loadGuides();if(!creditStatus)void refreshCredits();});
  $("sum-copy").onclick=async()=>{const text=guideText();if(!text)return;try{await navigator.clipboard.writeText(text);sumStatus("Study guide copied.");}catch{sumStatus("Copy unavailable. Use Download text instead.");}};
  $("sum-download").onclick=()=>{const text=guideText();if(!text)return;const url=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download=(guide.title.replace(/[^a-zA-Z0-9_-]+/g,"-").slice(0,80)||"study-guide")+".txt";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  $("sum-save").onclick=async()=>{if(guideBusy)return;guideBusy=true;$("sum-save").disabled=true;try{await saveGuide();sumStatus("Guide saved.");}catch{sumStatus("Guide not saved yet. Retry without generating again.");}finally{guideBusy=false;$("sum-save").disabled=false;}};
  $("sum-generate").onclick=async()=>{
    if(guideBusy||!ownsStorage())return;
    if(guide&&!guideSaved&&!confirm("Replace your unsaved guide?"))return;
    const notes=$("sum-notes").value.trim(),detail=$("sum-detail").value,title=$("sum-title").value.trim()||"Untitled study guide";
    if(notes.length<80||notes.length>24000||!["concise","detailed"].includes(detail)){sumStatus("Add 80–24,000 characters of notes and select a detail level.");return;}
    guideBusy=true;$("sum-generate").disabled=true;
    try{
      if(!creditStatus||Date.parse(creditStatus.resetAt)<=Date.now())await refreshCredits();
      if(!creditStatus)throw new Error("Credit balance unavailable. Refresh and try again.");
      if (!creditStatus.summaryCost) throw new Error("Price unavailable. Refresh your balance.");
      if(creditStatus.remaining<creditStatus.summaryCost)throw new Error("Not enough credits for this guide.");
      sumStatus("Creating study guide…");
      const response=await signedQuizRequest({action:"summary",notes,detail,requestId:crypto.randomUUID()});
      const result=await response.json();
      if(!response.ok)throw new Error(typeof result?.error==="string"?result.error:"Summary service unavailable.");
      const summary=cleanGuide(result.summary);
      if(!summary||!ownsStorage())throw new Error("No usable guide or session expired.");
      guide={id:crypto.randomUUID(),title,detail,createdAt:new Date().toISOString(),summary};guideSaved=false;renderGuide();
      try{await saveGuide();sumStatus("Study guide generated and saved.");}catch{sumStatus("Guide generated, but cloud save failed. Retry saving without spending more credits.");}
    }catch(error){sumStatus(error.message||"Unable to generate study guide.");}
    finally{guideBusy=false;$("sum-generate").disabled=false;if(ownsStorage())void refreshCredits();}
  };

  // Animated Lessons uses one existing metered tutor request, with the same safety policy.
  window.knoviLessonQuote = () => {
    if (!window.knoviVerifiedTier()) return "Membership unavailable. Refresh your balance on Overview.";
    if (!creditStatus.tutorAvailable) return "AI lesson generation unavailable.";
    return creditStatus.tier === "unlimited" ? "Unlimited credits · Provider limits apply" :
      creditStatus.tutorCost + " credits per lesson · " + creditStatus.remaining + " remaining";
  };
  let lessonBusy=false;
  window.knoviRequestLesson = async (notes,question) => {
    if(lessonBusy)throw new Error("A lesson is already being generated.");
    if(!ownsStorage()||!["pro","unlimited"].includes(window.knoviVerifiedTier()))throw new Error("A verified Pro membership is required.");
    if(typeof notes!=="string"||notes.trim().length<80||notes.length>12000)throw new Error("Add 80–12,000 characters of study notes. Select a shorter topic from larger PDFs.");
    if(!creditStatus.tutorAvailable||!creditStatus.tutorCost)throw new Error("AI lesson generation is unavailable.");
    if(creditStatus.remaining<creditStatus.tutorCost)throw new Error("Not enough credits for a lesson.");
    lessonBusy=true;
    try {
      const response=await signedQuizRequest({action:"tutor",question,notes,mode:"explain",history:[],requestId:crypto.randomUUID()});
      const result=await response.json();
      if(!response.ok)throw new Error(typeof result?.error==="string"?result.error:"Lesson service unavailable.");
      if(!ownsStorage()||!["pro","unlimited"].includes(window.knoviVerifiedTier()))throw new Error("Membership or session changed.");
      return result.answer;
    } finally {lessonBusy=false;if(ownsStorage())setTimeout(()=>void refreshCredits(),0);}
  };

  // Tutor history is intentionally held in memory only; no automatic cloud storage.
  let tutorHistory=[],tutorBusy=false;
  const tutorStatus=message=>{$("tutor-status").textContent=message;};
  function formatTutorReply(body, text) {
    // Keep all prose as text nodes. Only the local MathML renderer handles TeX.
    const add = (parent, tag, value) => {
      const node = document.createElement(tag);
      if (value !== undefined) node.textContent = value;
      parent.append(node);
      return node;
    };
    function inline(parent, source, bold = true) {
      const tokens = /\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|(?<![\\$])\$(?![\s$])[^$\n]+?(?<!\s)\$(?![\d$])|\*\*.+?\*\*|\x60[^\x60]+\x60/g;
      let pos = 0;
      for (const match of source.matchAll(tokens)) {
        parent.append(source.slice(pos, match.index));
        const raw = match[0];
        pos = match.index + raw.length;
        if (raw.startsWith("**")) {
          if (bold) inline(add(parent,"b"), raw.slice(2,-2), false);
          else parent.append(raw);
        } else if (raw.startsWith("\x60")) {
          add(parent, "code", raw.slice(1,-1));
        } else {
          const display = raw.startsWith("\\[") || raw.startsWith("$$");
          const n = raw[0] === "$" && !display ? 1 : 2;
          let tex = raw.slice(n,-n).trim();
          if (display && /^[.,;:!?]/.test(source.slice(pos))) tex += source[pos++];
          const node = add(parent,"span");
          node.className = display ? "tutor-equation" : "tutor-inline";
          try {
            window.temml.render(tex, node, {
              displayMode: display, trust: false, throwOnError: true,
              maxExpand: 300, maxSize: [8, 80]
            });
          } catch {
            node.textContent = tex;
          }
        }
      }
      parent.append(source.slice(pos));
    }
    let list, item, pre;
    const lines = text.replace(/\r\n?/g,"\n").split("\n");
    for (let i=0; i<lines.length; i++) {
      let line = lines[i].trim();
      if (line.startsWith("\x60\x60\x60")) {
        pre = pre ? null : add(body,"pre");
        list = item = null;
        continue;
      }
      if (pre) { pre.append(lines[i]+"\n"); continue; }
      if (!line) { list = item = null; continue; }
      const start = line.match(/\\\[|\$\$/);
      if (start) {
        const close = start[0] === "$$" ? "$$" : "\\]";
        let j=i;
        if (!line.slice(start.index+2).includes(close)) {
          while (++j<lines.length && !lines[j].includes(close)) {}
          if (j<lines.length) {
            line=lines.slice(i,j+1).join("\n").trim();
            i=j;
          }
        }
      }
      const marker = line.match(/^(?:(\d{1,5})[.)]|[-*•+])\s+(.+)$/s);
      if (marker) {
        const tag = marker[1] ? "ol" : "ul";
        if (list?.localName !== tag) list = add(body,tag);
        item = add(list,"li");
        if (marker[1]) item.value = Number(marker[1]);
        inline(item,marker[2]);
      } else if (/^#{1,6}\s/.test(line)) {
        list = item = null;
        inline(add(body,"b"),line.replace(/^#+\s+/,""));
      } else {
        inline(add(item || body,"div"),line);
      }
    }
  }

  function renderTutor(){
    const root=$("tutor-chat");root.replaceChildren();
    if(!ownsStorage()||!tutorHistory.length){
      const p=document.createElement("p");p.className="credit-muted";p.textContent="Ask a question about a school subject to get started.";root.append(p);return;
    }
    for(const turn of tutorHistory){
      const box=document.createElement("div"),label=document.createElement("strong"),p=document.createElement(turn.role==="student"?"p":"div");
      box.className="tutor-turn "+(turn.role==="student"?"student":"assistant");
      label.textContent=turn.role==="student"?"You":"AI Tutor";
      if(turn.role==="student") p.textContent=turn.text;
      else {
        p.className="tutor-reply";
        formatTutorReply(p,turn.text);
      }
      box.append(label,p);root.append(box);
    }
    root.scrollTop=root.scrollHeight;
  }
  $("tutor-import").onclick=()=>{
    if(tutorBusy)return;
    $("tutor-notes").value=els.notes.value.slice(0,12000);
    tutorStatus(els.notes.value.length>12000?"Imported the first 12,000 characters. Review the selected notes.":"Copied notes from Quiz Generator.");
  };
  $("tutor-refresh").onclick=()=>void refreshCredits();
  $("tutor-clear").onclick=()=>{
    if(tutorBusy||!ownsStorage()||!confirm("Clear this conversation? It is not saved to your account."))return;
    tutorHistory=[];$("tutor-question").value="";$("tutor-notes").value="";renderTutor();tutorStatus("Started a new conversation.");
  };
  $("tutor-copy").onclick=async()=>{
    if(!ownsStorage()||!tutorHistory.length)return;
    const text=tutorHistory.map(t=>(t.role==="student"?"You: ":"AI Tutor: ")+t.text).join("\n\n");
    try{await navigator.clipboard.writeText(text);tutorStatus("Conversation copied.");}catch{tutorStatus("Clipboard unavailable.");}
  };
  document.querySelector('[data-tab="tutor-tab"]')?.addEventListener("click",()=>{if(!creditStatus)void refreshCredits();});
  $("tutor-form").addEventListener("submit",async event=>{
    event.preventDefault();
    if(tutorBusy||!ownsStorage())return;
    const question=$("tutor-question").value.trim(),notes=$("tutor-notes").value.trim(),mode=$("tutor-mode").value;
    if(!question||question.length>1500||notes.length>12000||!["explain","guide","example"].includes(mode)){tutorStatus("Enter a question up to 1,500 characters and valid study context.");return;}
    tutorBusy=true;$("tutor-form").dataset.busy="true";$("tutor-question").disabled=true;$("tutor-notes").disabled=true;$("tutor-mode").disabled=true;$("tutor-send").disabled=true;$("tutor-clear").disabled=true;
    try{
      if(!creditStatus||Date.parse(creditStatus.resetAt)<=Date.now())await refreshCredits();
      if(!creditStatus)throw new Error("Credit balance unavailable. Refresh and try again.");
      if(!creditStatus.tutorAvailable)throw new Error("AI Tutor is not enabled yet.");
      if(creditStatus.remaining<creditStatus.tutorCost)throw new Error("Not enough credits for a tutor response.");
      tutorStatus("Preparing an explanation…");
      const response=await signedQuizRequest({action:"tutor",question,notes,mode,history:tutorHistory.slice(-6),requestId:crypto.randomUUID()});
      const result=await response.json();
      if(!response.ok)throw new Error(typeof result?.error==="string"?result.error:"Tutor service unavailable.");
      if(typeof result.answer!=="string"||!result.answer.trim()||result.answer.length>3000||!ownsStorage())throw new Error("No usable response or session expired.");
      tutorHistory.push({role:"student",text:question},{role:"tutor",text:result.answer.trim()});
      // Keep the visible session bounded as well as the provider context.
      if(tutorHistory.length>100)tutorHistory=tutorHistory.slice(-100);
      $("tutor-question").value="";renderTutor();tutorStatus("Response received.");
    }catch(error){tutorStatus(error.message||"Unable to get a tutor response.");}
    finally{
      tutorBusy=false;$("tutor-form").dataset.busy="false";$("tutor-question").disabled=false;$("tutor-notes").disabled=false;$("tutor-mode").disabled=false;$("tutor-clear").disabled=false;
      if(ownsStorage())void refreshCredits();else updateCreditPreview();
    }
  });

  // Practice exam questions are saved; individual attempts stay in memory.
  let exam=null, examSaved=false, examBusy=false, examLoad=0, attempt=null, examTimer=null;
  function setExamBusy(value){examBusy=value;$("exam-start").disabled=value;$("exam-retake").disabled=value;}
  const examStatus=message=>{$("exam-status").textContent=message;};
  function cleanExamQuestions(items, count, type) {
    if(!Array.isArray(items)||![20,30].includes(count)||items.length!==count||!["Mixed","Multiple Choice","True / False"].includes(type))return null;
    const seen=new Set(),questions=[];
    for(const raw of items){
      if(typeof raw?.question!=="string"||!raw.question.trim()||raw.question.length>800||
        typeof raw.topic!=="string"||!raw.topic.trim()||raw.topic.length>100||
        !Array.isArray(raw.options)||!raw.options.every(o=>typeof o==="string"&&o.trim()&&o.length<=400)||
        typeof raw.answer!=="string"||!raw.options.includes(raw.answer)||
        typeof raw.explanation!=="string"||!raw.explanation.trim()||raw.explanation.length>1500)return null;
      const key=raw.question.trim().replace(/\s+/g," ").toLowerCase().replace(/[?.!]+$/,"");
      if(seen.has(key)||new Set(raw.options.map(o=>o.trim().toLowerCase().replace(/\s+/g," "))).size!==raw.options.length)return null;
      seen.add(key);
      const tf=raw.options.length===2&&raw.options.includes("True")&&raw.options.includes("False"),mc=raw.options.length===4;
      if(!(type==="Mixed"?tf||mc:type==="True / False"?tf:mc))return null;
      questions.push({question:raw.question.trim(),topic:raw.topic.trim(),options:raw.options.slice(),answer:raw.answer,explanation:raw.explanation.trim(),...cleanContrast(raw, raw.options, raw.answer)});
    }
    if(type==="Mixed"&&(!questions.some(q=>q.options.length===2)||!questions.some(q=>q.options.length===4)))return null;
    return questions;
  }
  function gradeExam(questions, answers) {
    const groups=new Map(),review=[];let correct=0,unanswered=0;
    questions.forEach((q,i)=>{
      const selected=typeof answers[i]==="string"&&q.options.includes(answers[i])?answers[i]:null;
      const ok=selected===q.answer;if(ok)correct++;if(selected===null)unanswered++;
      const key=q.topic.toLowerCase().replace(/\s+/g," ").trim();
      const group=groups.get(key)||{topic:q.topic,correct:0,total:0};
      group.total++;if(ok)group.correct++;groups.set(key,group);
      review.push({...q,number:i+1,selected,correct:ok});
    });
    return {correct,unanswered,total:questions.length,percent:questions.length?Math.round(correct/questions.length*100):0,
      topics:[...groups.values()].sort((a,b)=>a.correct/a.total-b.correct/b.total||a.topic.localeCompare(b.topic)),review};
  }
  function examElement(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
  function stopExamClock(){if(examTimer!==null){clearInterval(examTimer);examTimer=null;}}
  function showExamReady(value,saved){
    stopExamClock();exam=value;examSaved=saved;attempt=null;
    $("exam-setup").hidden=false;$("exam-ready").hidden=false;$("exam-attempt").hidden=true;$("exam-results").hidden=true;
    $("exam-ready-title").textContent=exam.title;
    $("exam-ready-info").textContent=exam.questions.length+" questions · "+exam.format+" · "+exam.difficulty+" · Start or retake without spending credits.";
    $("exam-save").hidden=examSaved;
  }
  function examExpired(){return attempt&&attempt.active&&attempt.deadline!==null&&Date.now()>=attempt.deadline;}
  function examCanEdit(){
    if(!attempt?.active||!ownsStorage())return false;
    if(examExpired()){finishExam(true);return false;}return true;
  }
  function tickExam(){
    if(!attempt?.active){stopExamClock();return;}
    if(!ownsStorage()){stopExamClock();attempt.active=false;$("exam-attempt").hidden=true;return;}
    if(examExpired()){finishExam(true);return;}
    if(attempt.deadline===null){$("exam-clock").textContent="Untimed";return;}
    const seconds=Math.max(0,Math.ceil((attempt.deadline-Date.now())/1000));
    $("exam-clock").textContent=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0")+" remaining";
  }
  function renderExamQuestion(){
    if(!examCanEdit())return;
    const i=attempt.index,q=exam.questions[i],nav=$("exam-nav"),options=$("exam-options");
    $("exam-progress").textContent="Question "+(i+1)+" of "+exam.questions.length;
    $("exam-answered").textContent=attempt.answers.filter(a=>a!==null).length+" answered · "+attempt.flags.size+" flagged";
    nav.replaceChildren();
    exam.questions.forEach((_,j)=>{
      const b=examElement("button",String(j+1)+(attempt.flags.has(j)?" ⚑":""));b.type="button";b.className="secondary-btn";
      b.dataset.answered=String(attempt.answers[j]!==null);
      if(j===i)b.setAttribute("aria-current","step");
      b.setAttribute("aria-label","Question "+(j+1)+(attempt.answers[j]===null?", unanswered":", answered")+(attempt.flags.has(j)?", flagged":""));
      b.onclick=()=>{if(examCanEdit()){attempt.index=j;renderExamQuestion();$("exam-question").focus();}};nav.append(b);
    });
    $("exam-question").textContent=q.question;$("exam-question").tabIndex=-1;options.replaceChildren();
    for(const option of q.options){
      const label=examElement("label"),radio=examElement("input"),text=examElement("span",option);
      radio.type="radio";radio.name="exam-answer";radio.checked=attempt.answers[i]===option;
      radio.onchange=()=>{if(!examCanEdit())return;attempt.answers[i]=option;$("exam-answered").textContent=attempt.answers.filter(a=>a!==null).length+" answered · "+attempt.flags.size+" flagged";const b=nav.children[i];b.dataset.answered="true";b.setAttribute("aria-label","Question "+(i+1)+", answered"+(attempt.flags.has(i)?", flagged":""));};
      label.append(radio,text);options.append(label);
    }
    $("exam-prev").disabled=i===0;$("exam-next").disabled=i===exam.questions.length-1;
    $("exam-flag").setAttribute("aria-pressed",String(attempt.flags.has(i)));$("exam-flag").textContent=attempt.flags.has(i)?"Remove flag":"Flag for review";
  }
  // Keep self-assessment local to this result. It never changes a graded attempt.
  function addRecall(root, questions, label) {
    const el = examElement;
    const panel = el("section");
    panel.setAttribute("aria-label", "Recall practice");
    panel.className = "exam-review-item";
    const review = el("details");
    const summary = el("summary", "View answers and explanations");
    summary.style.cursor = "pointer";
    const hasAnswers = root.childElementCount > 0;
    review.append(summary, ...root.children);
    review.hidden = !hasAnswers;
    root.replaceChildren(panel, review);

    let cards = questions, again = [], index = 0, round = 1;
    function button(text, action, secondary = false) {
      const b = el("button", text);
      b.type = "button";
      if (secondary) b.className = "secondary-btn";
      b.onclick = () => {
        if (ownsStorage() && panel.contains(b)) action();
      };
      return b;
    }
    function display(title, ...content) {
      const heading = el("h3", title);
      heading.tabIndex = -1;
      panel.replaceChildren(heading, ...content);
      heading.focus();
    }
    function start() {
      cards = questions;
      again = [];
      index = 0;
      round = 1;
      showCard();
    }
    function showCard() {
      review.open = false;
      const q = cards[index];
      const choices = el("details");
      const hint = el("summary", "Show choices");
      hint.style.cursor = "pointer";
      const list = el("ul");
      for (const option of q.options) list.append(el("li", option));
      choices.append(hint, list);
      const actions = el("div");
      actions.className = "fc-controls";
      const prompt = el("p", q.question);
      prompt.className = "fc-text";
      const progress = el("progress");
      progress.max = questions.length;
      progress.value = questions.length - cards.length + index - again.length;
      progress.setAttribute("aria-label", "Cards marked “Got it”");
      progress.style.width = "100%";
      const status = el("p", progress.value + " of " + questions.length + " marked “Got it”");
      const answer = el("div");
      function rate(known) {
        if (!known) again.push(q);
        index++;
        if (index < cards.length) return showCard();
        const controls = el("div");
        controls.className = "fc-controls";
        if (again.length) {
          controls.append(button("Practice remaining (" + again.length + ")", () => {
            cards = again;
            again = [];
            index = 0;
            round++;
            showCard();
          }));
        }
        controls.append(button("Start over", start, true));
        display(again.length ? "Round " + round + " complete" : "Review complete",
          el("p", "You marked " + (questions.length - again.length) + " of " + questions.length + " cards as “Got it”. Your original score is unchanged."), controls);
      }
      actions.append(button("Reveal answer", () => {
        const correct = el("strong", q.answer);
        correct.tabIndex = -1;
        answer.append(el("p", "Correct answer"), correct, el("p", explainAnswer(q, q.selected)));
        actions.replaceChildren(button("Review again", () => rate(false), true), button("Got it", () => rate(true)));
        correct.focus();
      }));
      display("Round " + round + " · Card " + (index + 1) + " of " + cards.length,
        progress, status, prompt, choices, answer, actions);
    }
    panel.append(button(label + " (" + questions.length + ")", start),
      el("p", "Try answering from memory, then check your answer. Free practice · Your score stays the same."));
  }

  function renderExamReview(){
    if(!attempt?.result||!ownsStorage())return;
    const result=attempt.result,root=$("exam-review");root.replaceChildren();
    const rows=result.review.filter(q=>$("exam-review-filter").value==="all"||!q.correct);
    if(!rows.length){root.append(examElement("p","No missed questions."));return;}
    for(const q of rows){
      const item=examElement("article");item.className="exam-review-item";
      item.append(examElement("strong",q.number+". "+q.question),
        examElement("p",q.topic+" · "+(q.correct?"Correct":q.selected===null?"Unanswered":"Incorrect")),
        examElement("p","Your answer: "+(q.selected??"Not answered")),
        examElement("p","Correct answer: "+q.answer),examElement("p","Explanation: "+explainAnswer(q, q.selected)));root.append(item);
    }
    addRecall(root, rows, $("exam-review-filter").value === "all" ? "Flashcards for all questions" : "Flashcards for missed questions");
  }
  function finishExam(timedOut){
    if(!attempt?.active||!ownsStorage())return;
    attempt.active=false;stopExamClock();attempt.result=gradeExam(exam.questions,attempt.answers);
    attempt.answers.forEach((value,i)=>{if(value!=null)markReview("exam:"+exam.id+":"+i);});
    const result=attempt.result,elapsed=Math.max(0,Math.floor((Math.min(Date.now(),attempt.deadline??Infinity)-attempt.started)/1000));
    $("exam-attempt").hidden=true;$("exam-results").hidden=false;$("exam-setup").hidden=false;$("exam-ready").hidden=false;
    $("exam-score").textContent=result.percent+"% · "+result.correct+" / "+result.total+" correct";
    $("exam-result-info").textContent=(timedOut?"Time expired · ":"")+result.unanswered+" unanswered · "+Math.floor(elapsed/60)+"m "+elapsed%60+"s";
    const topics=$("exam-topics");topics.replaceChildren();
    for(const t of result.topics){const box=examElement("div");box.className="exam-topic";
      const p=examElement("progress");p.max=t.total;p.value=t.correct;p.setAttribute("aria-label",t.topic+" score");
      box.append(examElement("strong",t.topic+" — "+t.correct+"/"+t.total),p);topics.append(box);}
    $("exam-review-filter").value="missed";renderExamReview();examStatus("Exam graded. Review your lowest-scoring topics first. Retakes are free.");
    recordPerformance({id:attempt.id,setId:exam.id,kind:"exam",title:exam.title.slice(0,100),difficulty:["Easy","Medium","Hard"].includes(exam.difficulty)?exam.difficulty:"Unknown",completedAt:new Date().toISOString(),total:result.total,correct:result.correct,unanswered:result.unanswered,topics:result.topics});
  }
  function startExam(){
    if(!exam||examBusy||attempt?.active||!ownsStorage())return;
    const duration=Number($("exam-duration").value);if(![0,20,30,45,60].includes(duration))return;
    const started=Date.now();
    attempt={id:crypto.randomUUID(),active:true,index:0,answers:exam.questions.map(()=>null),flags:new Set(),started,deadline:duration?started+duration*60000:null,result:null};
    $("exam-setup").hidden=true;$("exam-ready").hidden=true;$("exam-results").hidden=true;$("exam-attempt").hidden=false;
    examStatus("Practice exam in progress. Answers are revealed after submission.");
    renderExamQuestion();tickExam();if(duration&&attempt.active)examTimer=setInterval(tickExam,500);
  }
  $("exam-start").onclick=startExam;$("exam-retake").onclick=startExam;
  $("exam-prev").onclick=()=>{if(examCanEdit()){attempt.index=Math.max(0,attempt.index-1);renderExamQuestion();}};
  $("exam-next").onclick=()=>{if(examCanEdit()){attempt.index=Math.min(exam.questions.length-1,attempt.index+1);renderExamQuestion();}};
  $("exam-flag").onclick=()=>{if(examCanEdit()){const i=attempt.index;if(attempt.flags.has(i))attempt.flags.delete(i);else attempt.flags.add(i);renderExamQuestion();}};
  $("exam-submit").onclick=()=>{if(!examCanEdit())return;const n=attempt.answers.filter(x=>x===null).length;if(confirm("Submit exam? "+n+" unanswered question(s).")){if(examCanEdit())finishExam(false);}};
  $("exam-review-filter").onchange=renderExamReview;
  $("exam-review-copy").onclick=async()=>{
    if(!attempt?.result||!ownsStorage())return;
    const r=attempt.result,text=[exam.title,r.correct+"/"+r.total+" correct ("+r.percent+"%)",...r.topics.map(t=>t.topic+": "+t.correct+"/"+t.total),...r.review.map(q=>q.number+". "+q.question+"\nYour answer: "+(q.selected??"Unanswered")+"\nCorrect: "+q.answer+"\n"+explainAnswer(q, q.selected))].join("\n\n");
    try{await navigator.clipboard.writeText(text);examStatus("Exam review copied.");}catch{examStatus("Clipboard unavailable.");}
  };
  async function loadExams(){
    const request=++examLoad,list=$("exam-saved");list.textContent="Loading saved exams…";
    if(!ownsStorage()){list.textContent="Sign in to view exams.";return;}
    try{
      const items=[];let cursor;
      do{const page=await db("Query",id=>({KeyConditionExpression:"userId = :u AND begins_with(itemId, :p)",ExpressionAttributeValues:{":u":{S:id},":p":{S:"exam#"}},ConsistentRead:true,...(cursor?{ExclusiveStartKey:cursor}:{})}));
        for(const item of page.Items||[]){try{const e=JSON.parse(item.data.S),questions=cleanExamQuestions(e.questions,e.count,e.format);if(typeof e.id==="string"&&typeof e.title==="string"&&questions&&item.itemId.S==="exam#"+e.id)items.push({...e,questions});}catch(_){}}
        cursor=page.LastEvaluatedKey;
      }while(cursor&&Object.keys(cursor).length);
      if(!ownsStorage()||request!==examLoad)return;
      list.replaceChildren();if(!items.length){list.textContent="No saved exams yet.";return;}
      items.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
      for(const e of items){
        const row=examElement("div"),title=examElement("span",e.title+" · "+e.questions.length+" questions"),open=examElement("button","Open"),del=examElement("button","Delete");
        row.className="fc-deck";open.type=del.type="button";del.className="secondary-btn";
        open.onclick=()=>{if(examBusy||attempt?.active||!ownsStorage())return;if(exam&&!examSaved&&!confirm("Replace unsaved exam?"))return;showExamReady(e,true);examStatus("Opened saved exam. No credits used.");};
        del.onclick=async()=>{if(examBusy||attempt?.active||!ownsStorage()||!confirm("Delete saved exam?"))return;del.disabled=true;try{await cloudDelete("exam#"+e.id);if(exam?.id===e.id){examSaved=false;$("exam-save").hidden=false;}await loadExams();}catch{examStatus("Could not delete exam.");del.disabled=false;}};
        row.append(title,open,del);list.append(row);
      }
    }catch{if(request===examLoad)list.textContent="Saved exams unavailable. Refresh to retry.";}
  }
  async function saveCurrentExam(){
    if(!exam||!ownsStorage())throw new Error("Sign in again.");
    const current=exam;await cloudPut("exam#"+current.id,current);
    if(exam===current&&ownsStorage()){examSaved=true;$("exam-save").hidden=true;}
    await loadExams();
  }
  $("exam-save").onclick=async()=>{if(examBusy||attempt?.active)return;setExamBusy(true);$("exam-save").disabled=true;try{await saveCurrentExam();examStatus("Exam saved.");}catch{examStatus("Save failed. Retry without generating again.");}finally{setExamBusy(false);$("exam-save").disabled=false;}};
  $("exam-import").onclick=()=>{if(examBusy||attempt?.active)return;$("exam-notes").value=els.notes.value.slice(0,24000);examStatus(els.notes.value.length>24000?"Imported first 24,000 characters. Check coverage before generating.":"Copied notes from Quiz Generator.");};
  $("exam-refresh").onclick=()=>void refreshCredits();$("exam-reload").onclick=()=>void loadExams();
  document.querySelector('[data-tab="exam-tab"]')?.addEventListener("click",()=>{void loadExams();if(!creditStatus)void refreshCredits();});
  document.addEventListener("visibilitychange",()=>{if(attempt?.active)tickExam();});
  $("exam-generate").onclick=async()=>{
    if(examBusy||attempt?.active||!ownsStorage())return;
    if(exam&&!examSaved&&!confirm("Replace unsaved exam?"))return;
    const notes=$("exam-notes").value.trim(),count=Number($("exam-count").value),type=$("exam-format").value,difficulty=$("exam-difficulty").value,title=$("exam-title").value.trim()||"Practice exam";
    if(notes.length<80||notes.length>24000||![20,30].includes(count)||!["Mixed","Multiple Choice","True / False"].includes(type)||!["Easy","Medium","Hard"].includes(difficulty)){examStatus("Add detailed notes (80–24,000 characters) and choose valid settings.");return;}
    setExamBusy(true);$("exam-generate").disabled=true;
    try{
      if(!creditStatus||Date.parse(creditStatus.resetAt)<=Date.now())await refreshCredits();
      if(!creditStatus)throw new Error("Credit balance unavailable. Refresh and try again.");
      if (!creditStatus.examCost) throw new Error("Price unavailable. Refresh your balance.");
      if(creditStatus.remaining<creditStatus.examCost)throw new Error("Not enough credits for this exam.");
      examStatus("Generating a complete practice exam…");
      const response=await signedQuizRequest({action:"exam",notes,count,type,difficulty,requestId:crypto.randomUUID()});
      const result=await response.json();if(!response.ok)throw new Error(typeof result?.error==="string"?result.error:"Exam service unavailable.");
      const questions=cleanExamQuestions(result.questions,count,type);if(!questions||!ownsStorage())throw new Error("Exam data invalid or session expired.");
      showExamReady({id:crypto.randomUUID(),title,count,format:type,difficulty,createdAt:new Date().toISOString(),questions},false);
      try{await saveCurrentExam();examStatus("Exam generated and saved. Start when ready.");}catch{examStatus("Exam generated but not saved. Retry saving without additional credits.");}
    }catch(error){examStatus(error.message||"Unable to generate exam.");}
    finally{setExamBusy(false);$("exam-generate").disabled=false;if(ownsStorage())void refreshCredits();}
  };

  // Advanced planner: no automatic AI calls when opening plans or checking tasks.
  let advancedPlan=null,apBusy=false,apSaved=false,apLoad=0,apWrite=Promise.resolve(),apRevision=0,apDirty=false;
  let apSourceNotes="";
  const apStatus=message=>{$("ap-status").textContent=message;};
  function checkpointSource(notes,topics,cumulative=false){
    if(typeof notes!=="string"||!notes.trim())return "";
    if(cumulative)return notes.trim();
    const norm=v=>v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
    const keys=[...new Set(topics.filter(t=>typeof t==="string").map(norm).filter(t=>t.length>=3))];
    if(!keys.length)return "";
    const blocks=notes.split(/\n\s*\n/).flatMap(block=>block.length>1800?block.split(/\n|(?<=[.!?])\s+/):[block]).map(t=>t.trim()).filter(Boolean);
    const result=blocks.filter(block=>{const words=" "+norm(block)+" ";return keys.some(k=>words.includes(" "+k+" "));});
    return result.join("\n\n");
  }
  function renderPlanSourceStatus(){
    $("ap-source-status").textContent=apSourceNotes?"Source notes attached for this page session. Checkpoint excerpts are editable.":"No source notes attached. Paste or import the original notes above, then attach them, or enter your own checkpoint notes.";
  }
  function localDate(now=new Date()){return now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0");}
  function planDateValue(value){
    if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;
    const n=Date.parse(value+"T00:00:00Z");return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===value?n:NaN;
  }
  function planDayCount(start,end){return (planDateValue(end)-planDateValue(start))/86400000;}
  function cleanAdvancedPlan(value){
    if(!value||typeof value.id!=="string"||!/^[0-9a-f-]{36}$/.test(value.id)||typeof value.title!=="string"||!value.title.trim()||value.title.length>100||
      ![20,30,45,60,90].includes(value.minutes)||typeof value.overview!=="string"||!value.overview.trim()||value.overview.length>1200||
      !Array.isArray(value.days)||value.days.length<1||value.days.length>21)return null;
    const start=value.days[0]?.date,n=planDayCount(start,value.examDate);
    if(n!==value.days.length)return null;
    const days=[];
    for(let i=0;i<n;i++){
      const d=value.days[i];
      if(!d||d.day!==i+1||planDateValue(d.date)!==planDateValue(start)+i*86400000||typeof d.focus!=="string"||!d.focus.trim()||d.focus.length>120||!Array.isArray(d.tasks)||d.tasks.length<2||d.tasks.length>4)return null;
      const tasks=[];
      for(const t of d.tasks){
        if(!t||!["read","recall","practice","review"].includes(t.kind)||typeof t.topic!=="string"||!t.topic.trim()||t.topic.length>100||
          typeof t.instruction!=="string"||!t.instruction.trim()||t.instruction.length>400||!Number.isInteger(t.minutes)||t.minutes<5||t.minutes>value.minutes)return null;
        tasks.push({kind:t.kind,topic:t.topic,instruction:t.instruction,minutes:t.minutes,done:t.done===true});
      }
      if(tasks.reduce((sum,t)=>sum+t.minutes,0)>value.minutes||!tasks.some(t=>t.kind!=="read")||
        (i===n-1&&!tasks.some(t=>t.kind==="review"||t.kind==="recall")))return null;
      days.push({day:i+1,date:d.date,focus:d.focus,tasks});
    }
    return {id:value.id,title:value.title.trim(),createdAt:typeof value.createdAt==="string"?value.createdAt:"",examDate:value.examDate,minutes:value.minutes,overview:value.overview,days};
  }
  function updatePlanDates(){
    const today=localDate();$("ap-date").min=new Date(planDateValue(today)+86400000).toISOString().slice(0,10);
    $("ap-date").max=new Date(planDateValue(today)+21*86400000).toISOString().slice(0,10);
    const n=planDayCount(today,$("ap-date").value);
    $("ap-days").textContent=!Number.isInteger(n)?"Select an exam date.":n<1||n>21?"Choose a date 1–21 days away.":n+" day(s) · "+n*Number($("ap-minutes").value)+" available minutes";
  }
  function apPriorityContext(notes,records,now=Date.now()){
    // Only match topic labels actually present in the current notes, not scores from unrelated classes.
    const normalized=notes.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ");
    const data=summarizePerformance(records,{days:"30",repeat:"first",now});
    return data.topics.filter(t=>t.eligible&&t.percent<90&&(" "+normalized+" ").includes(" "+t.topic.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()+" "))
      .slice(0,8).map(t=>({topic:t.topic,total:t.total,correct:t.correct,attempts:t.attempts}));
  }
  function plannerMatches(notes) {
    if (!ownsStorage()) return [];
    const records = new Map([...performanceRecords, ...pendingPerformance]);
    return apPriorityContext(notes, [...records.values()]);
  }

  function prioritySummary(matches) {
    if (!matches.length) {
      if (!performanceLoaded && !performanceRecords.size && !pendingPerformance.size)
        return "No history loaded yet. You can still plan from notes alone.";
      return "No matching review priorities. A topic needs at least 5 questions across 2 different sets, with accuracy below 90% on first attempts in the last 30 days.";
    }
    return "First attempts · Last 30 days · Lowest accuracy first — " +
      matches.map(t => t.topic + " (" + t.correct + "/" + t.total + " correct)").join(" · ");
  }

  // First cover each priority, then revisit the lowest scores between other topics.
  function recallSchedule(matches, days, progress) {
    const slots = Array(days).fill(null);
    if (!matches.length) return slots;
    const used = matches.map(() => 0);
    let previous = -1;
    for (let day = 1; day <= days; day++) {
      if (progress[day]?.done) continue;
      let best = -1, weight = -1;
      matches.forEach((t, i) => {
        if (matches.length > 2 && previous === i) return;
        const score = used[i] ? (1 - t.correct / t.total) / used[i] : 2;
        if (score > weight) { best = i; weight = score; }
      });
      const t = matches[best];
      const prompts = [
        "Explain " + t.topic + " from memory. Check your notes and correct one gap.",
        "Give an example of " + t.topic + " and explain why it fits. Verify it in your notes.",
        "Write a question about " + t.topic + ". Answer it without notes, then check your reasoning."
      ];
      slots[day - 1] = {topic:t.topic, prompt:prompts[used[best]++ % prompts.length]};
      previous = best;
    }
    return slots;
  }

  window.estudiosoRecallSchedule = (notes, days, progress) => {
    const matches = plannerMatches(notes);
    const slots = recallSchedule(matches, days, progress);
    $("plan-focus-status").textContent = slots.some(Boolean)
      ? "Recall time adjusted. " + prioritySummary(matches)
      : matches.length ? "All days complete." : prioritySummary(matches);
    return slots;
  };

  function previewPriorities() {
    const context = $("ap-context");
    if (!context) return;
    const notes = $("ap-notes").value.trim();
    context.textContent = $("ap-personalize").checked
      ? (notes ? prioritySummary(plannerMatches(notes)) : "Add notes to preview matching topics.") +
        " Only matching topic totals are shared with your notes when you generate a plan."
      : "Optional. Only relevant aggregate topic scores are sent with your notes when enabled.";
  }
  $("ap-personalize").addEventListener("change", previewPriorities);
  $("ap-notes").addEventListener("input", previewPriorities);

  function updatePlanProgress(){
    if(!advancedPlan)return;
    const tasks=advancedPlan.days.flatMap(d=>d.tasks),done=tasks.filter(t=>t.done).length;
    $("ap-progress").max=tasks.length;$("ap-progress").value=done;
    $("ap-progress-text").textContent=done+" / "+tasks.length+" tasks complete";
    $("ap-save").hidden=apSaved&&!apDirty;
  }
  function renderAdvancedPlan(){
    $("ap-result").hidden=!advancedPlan||!ownsStorage();const root=$("ap-schedule");root.replaceChildren();
    if(!advancedPlan||!ownsStorage())return;
    $("ap-heading").textContent=advancedPlan.title;$("ap-overview").textContent=advancedPlan.overview;renderPlanSourceStatus();
    const firstIncomplete=advancedPlan.days.find(d=>d.tasks.some(t=>!t.done))?.day;
    for(const d of advancedPlan.days){
      const day=perfEl("details"),header=perfEl("summary","Day "+d.day+" · "+d.date+" · "+d.focus+" · "+d.tasks.reduce((n,t)=>n+t.minutes,0)+" min");
      day.className="ap-day";day.open=d.day===firstIncomplete;day.append(header);
      for(const t of d.tasks){
        const label=perfEl("label"),check=perfEl("input"),text=perfEl("span"),heading=perfEl("strong",t.kind.charAt(0).toUpperCase()+t.kind.slice(1)+" · "+t.topic+" · "+t.minutes+" min");
        label.className="ap-task";check.type="checkbox";check.checked=t.done;check.disabled=apBusy;
        text.append(heading,perfEl("small",t.instruction));label.append(check,text);day.append(label);
        check.onchange=()=>{if(!ownsStorage()||apBusy)return;t.done=check.checked;apDirty=true;updatePlanProgress();void queuePlanSave();};
      }
      const checkpoint=perfEl("details"),summary=perfEl("summary","Optional checkpoint quiz"),hint=perfEl("p","Review and edit the source notes before opening the quiz setup. The quiz is charged separately only when you generate it.");
      checkpoint.className="ap-checkpoint";checkpoint.append(summary,hint);
      const draft=perfEl("textarea");draft.rows=5;draft.setAttribute("aria-label","Checkpoint source notes for day "+d.day);draft.placeholder="Paste source notes relevant to this day.";
      let initialized=false;
      checkpoint.addEventListener("toggle",()=>{
        if(!checkpoint.open||initialized)return;initialized=true;
        draft.value=checkpointSource(apSourceNotes,d.tasks.map(t=>t.topic),d.day===advancedPlan.days.length);
        if(!draft.value)hint.textContent="No matching source excerpt found. Paste your own relevant notes here. No AI request has been made.";
      });
      const size=perfEl("select");size.setAttribute("aria-label","Checkpoint question count");
      for(const n of [5,8,10]){const opt=perfEl("option",n+" questions");opt.value=String(n);size.append(opt);}
      const prepare=perfEl("button","Open quiz setup");prepare.type="button";prepare.className="secondary-btn";
      prepare.onclick=()=>{if(!ownsStorage()||apBusy)return;if(draft.value.trim().length<80){hint.textContent="Add at least 80 characters of relevant source notes first.";draft.focus();return;}if(draft.value.length>24000){hint.textContent="Shorten the checkpoint notes to 24,000 characters first.";return;}window.estudiosoPrepareCheckpoint({title:advancedPlan.title+" — Day "+d.day+" checkpoint",notes:draft.value.trim(),count:Number(size.value)});};
      checkpoint.append(draft,size,prepare);window.knoviNotes?.(draft);day.append(checkpoint);
      root.append(day);
    }
    updatePlanProgress();
  }
  function queuePlanSave(){
    if(!advancedPlan||!ownsStorage())return Promise.resolve(false);
    const current=advancedPlan,snapshot=JSON.parse(JSON.stringify(current)),revision=++apRevision;
    apDirty=true;updatePlanProgress();
    apWrite=apWrite.catch(()=>{}).then(async()=>{
      if(!ownsStorage())return false;
      try{await cloudPut("aiplan#"+snapshot.id,snapshot);
        if(advancedPlan===current&&revision===apRevision&&ownsStorage()){apSaved=true;apDirty=false;updatePlanProgress();apStatus("Plan and progress saved.");}
        return true;
      }catch{if(advancedPlan===current&&revision===apRevision&&ownsStorage()){apDirty=true;updatePlanProgress();apStatus("Plan not synced. Retry saving without spending credits.");}return false;}
    });
    return apWrite;
  }
  async function loadAdvancedPlans(){
    const request=++apLoad,list=$("ap-saved");list.textContent="Loading saved plans…";
    if(!ownsStorage()){list.textContent="Sign in to view plans.";return;}
    try{
      const items=[];let cursor;
      do{
        const page=await db("Query",id=>({KeyConditionExpression:"userId = :u AND begins_with(itemId, :p)",ExpressionAttributeValues:{":u":{S:id},":p":{S:"aiplan#"}},ConsistentRead:true,...(cursor?{ExclusiveStartKey:cursor}:{})}));
        for(const item of page.Items||[]){try{const p=cleanAdvancedPlan(JSON.parse(item.data.S));if(p&&item.itemId.S==="aiplan#"+p.id)items.push(p);}catch(_){}}
        cursor=page.LastEvaluatedKey;
      }while(cursor&&Object.keys(cursor).length);
      if(!ownsStorage()||request!==apLoad)return;
      list.replaceChildren();if(!items.length){list.textContent="No saved AI study plans yet.";return;}
      items.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
      for(const p of items){
        const row=perfEl("div"),name=perfEl("span",p.title+" · "+p.days.length+" days"),open=perfEl("button","Open"),del=perfEl("button","Delete");
        row.className="fc-deck";open.type=del.type="button";del.className="secondary-btn";
        open.onclick=async()=>{if(apBusy||!ownsStorage())return;apBusy=true;try{await apWrite;if(apDirty&&!confirm("Replace the current unsaved plan?"))return;if(!ownsStorage())return;const response=await db("GetItem",id=>({Key:cloudKey(id,"aiplan#"+p.id),ConsistentRead:true}));const fresh=cleanAdvancedPlan(JSON.parse(response.Item?.data?.S||"null"));if(!fresh||fresh.id!==p.id)throw new Error("Plan unavailable.");advancedPlan=fresh;apSourceNotes="";apSaved=true;apDirty=false;apStatus("Opened saved plan. No credits used.");}catch{apStatus("Could not open plan. Refresh and retry.");}finally{apBusy=false;renderAdvancedPlan();}};
        del.onclick=async()=>{if(apBusy||!ownsStorage()||!confirm("Delete this study plan?"))return;apBusy=true;del.disabled=true;try{await apWrite;await cloudDelete("aiplan#"+p.id);if(advancedPlan?.id===p.id){advancedPlan=null;apSourceNotes="";apSaved=false;apDirty=false;}await loadAdvancedPlans();}catch{apStatus("Could not delete plan.");del.disabled=false;}finally{apBusy=false;renderAdvancedPlan();}};
        row.append(name,open,del);list.append(row);
      }
    }catch{if(request===apLoad)list.textContent="Saved plans unavailable. Refresh to retry.";}
  }
  $("ap-date").onchange=updatePlanDates;$("ap-minutes").onchange=updatePlanDates;updatePlanDates();
  $("ap-import").onclick=()=>{if(apBusy)return;$("ap-notes").value=els.notes.value.slice(0,24000);previewPriorities();apStatus(els.notes.value.length>24000?"Imported the first 24,000 characters. Check coverage.":"Copied notes from Quiz Generator.");};
  $("ap-refresh").onclick=()=>void refreshCredits();$("ap-reload").onclick=()=>void loadAdvancedPlans();
  $("ap-save").onclick=()=>{if(!apBusy)void queuePlanSave();};
  $("ap-copy").onclick=async()=>{
    if(!advancedPlan||!ownsStorage())return;
    const p=advancedPlan,text=[p.title,p.overview,...p.days.flatMap(d=>["Day "+d.day+" · "+d.date+" · "+d.focus,...d.tasks.map(t=>(t.done?"[x] ":"[ ] ")+t.minutes+" min · "+t.topic+" — "+t.instruction)])].join("\n\n");
    try{await navigator.clipboard.writeText(text);apStatus("Plan copied.");}catch{apStatus("Clipboard unavailable.");}
  };
  let plannerMode="standard";
  function selectPlannerMode(mode){
    if(!["standard","ai"].includes(mode))return;
    plannerMode=mode;
    $("planner-standard").hidden=mode!=="standard";$("planner-ai").hidden=mode!=="ai";
    $("planner-mode-standard").setAttribute("aria-pressed",String(mode==="standard"));
    $("planner-mode-ai").setAttribute("aria-pressed",String(mode==="ai"));
    if(mode==="ai"){previewPriorities();updatePlanDates();void loadAdvancedPlans();if(!creditStatus)void refreshCredits();}
  }
  $("planner-mode-standard").onclick=()=>selectPlannerMode("standard");
  $("planner-mode-ai").onclick=()=>selectPlannerMode("ai");
  document.querySelector('[data-tab="plan-tab"]')?.addEventListener("click",()=>{if(plannerMode==="ai"){updatePlanDates();void loadAdvancedPlans();if(!creditStatus)void refreshCredits();}});
  $("ap-from-standard").onclick=()=>{
    if(apBusy)return;
    const source=$("plan-notes-input").value.trim();
    if(source.length>24000){apStatus("Standard notes exceed 24,000 characters. Select a focused subset before importing.");return;}
    if($("ap-notes").value.trim()&&$("ap-notes").value.trim()!==source&&!confirm("Replace your AI planner draft with the standard planner inputs?"))return;
    $("ap-notes").value=source;previewPriorities();$("ap-date").value=$("exam-date").value;$("ap-minutes").value=$("daily-minutes").value;
    updatePlanDates();apStatus("Copied standard planner inputs. Review them before generating.");
  };
  $("ap-attach").onclick=()=>{
    if(apBusy||!advancedPlan||!ownsStorage())return;
    const notes=$("ap-notes").value.trim();
    if(notes.length<80||notes.length>24000){apStatus("Paste 80–24,000 characters of original notes above first.");return;}
    if(!confirm("Attach these notes to the currently open plan for this page session? Existing checkpoint drafts will be reset."))return;
    apSourceNotes=notes;renderAdvancedPlan();apStatus("Notes attached for checkpoints. No credits used.");
  };
  $("ap-generate").onclick=async()=>{
    if(apBusy||!ownsStorage())return;
    const notes=$("ap-notes").value.trim(),examDate=$("ap-date").value,startDate=localDate(),minutes=Number($("ap-minutes").value),title=$("ap-title").value.trim().slice(0,100)||"AI study plan",personalize=$("ap-personalize").checked;
    const days=planDayCount(startDate,examDate);
    if(notes.length<80||notes.length>24000||!Number.isInteger(days)||days<1||days>21||![20,30,45,60,90].includes(minutes)){apStatus("Add detailed notes and choose an exam date 1–21 days away.");return;}
    apBusy=true;$("ap-generate").disabled=true;renderAdvancedPlan();
    try{
      await apWrite;if(apDirty&&!confirm("Replace the current unsaved plan?"))return;
      if(!creditStatus||Date.parse(creditStatus.resetAt)<=Date.now())await refreshCredits();
      if(!creditStatus)throw new Error("Credit balance unavailable. Refresh and try again.");
      if (!creditStatus.planCost) throw new Error("Price unavailable. Refresh your balance.");
      if(creditStatus.remaining<creditStatus.planCost)throw new Error("Not enough credits for this plan.");
      if(personalize&&!performanceLoaded)await loadPerformance();
      const priorities=personalize?plannerMatches(notes):[];
      apStatus("Generating your study schedule…");
      const response=await signedQuizRequest({action:"study_plan",notes,startDate,examDate,minutes,priorities,requestId:crypto.randomUUID()});
      const result=await response.json();if(!response.ok)throw new Error(typeof result?.error==="string"?result.error:"Planner service unavailable.");
      const plan=cleanAdvancedPlan({...result.plan,id:crypto.randomUUID(),title,createdAt:new Date().toISOString()});
      if(!plan||plan.examDate!==examDate||plan.minutes!==minutes||plan.days[0].date!==startDate||!ownsStorage())throw new Error("Plan data invalid or session expired.");
      advancedPlan=plan;apSourceNotes=notes;apSaved=false;apDirty=true;renderAdvancedPlan();
      await queuePlanSave();await loadAdvancedPlans();
    }catch(error){apStatus(error.message||"Unable to generate plan.");}
    finally{apBusy=false;$("ap-generate").disabled=false;renderAdvancedPlan();if(ownsStorage())void refreshCredits();}
  };

  async function requestQuestions(notes, count, type, difficulty) {
    if (!creditStatus || Date.parse(creditStatus.resetAt) <= Date.now()) await refreshCredits();
    if (!creditStatus) throw new Error("Credit balance is unavailable. Refresh and try again.");
    if (!validPrice(creditStatus.quizCosts[count])) throw new Error("Quiz price unavailable. Refresh your balance.");
    if (creditStatus.remaining < creditStatus.quizCosts[count]) throw new Error("Not enough AI credits for this quiz.");
    const response = await signedQuizRequest({action: "quiz", notes, count, type, difficulty, requestId: crypto.randomUUID()});
    let parsed;
    try { parsed = await response.json(); } catch (_) { throw new Error("Invalid quiz service response."); }
    if (!response.ok) throw new Error(typeof parsed?.error === "string" ? parsed.error : "Quiz service error (" + response.status + ").");
    const questions = Array.isArray(parsed) ? parsed : parsed.questions;
    const valid = window.knoviGenerationQuality.questions(questions,count,type).map(cleanQuestion).filter(Boolean);
    if (!valid.length) throw new Error("No valid, explained questions were returned. Refresh your credit balance before retrying.");
    return valid.slice(0, count);
  }

  async function saveQuiz(title, questions, difficulty, id) {
    const quiz = {
      id,
      title, difficulty, createdAt: new Date().toISOString(), questions
    };
    await cloudPut("quiz#"+quiz.id,quiz);
    cloudQuizzes.unshift(quiz);
    renderSaved();
  }

  function renderSaved() {
    if (!els.saved) return;
    const quizzes = ownsStorage() && cloudReady ? cloudQuizzes : [];
    els.saved.innerHTML = "";
    if (ownsStorage() && !cloudReady) { els.saved.textContent = "Cloud quizzes unavailable. Refresh to retry."; return; }
    if (!quizzes.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "Your saved practice quizzes will appear here.";
      els.saved.appendChild(empty);
      return;
    }
    quizzes.forEach((quiz) => {
      const row = document.createElement("div");
      row.className = "saved-item";
      const details = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = quiz.title || "Untitled quiz";
      const meta = document.createElement("small");
      meta.textContent = " · " + quiz.questions.length + " questions · " + (quiz.difficulty || "Medium");
      details.append(name, meta);
      const actions = document.createElement("div");
      const play = document.createElement("button");
      play.type = "button"; play.textContent = "Practice";
      play.addEventListener("click", () => startQuiz(pick.value?quiz.questions.filter(q=>q?.topic===pick.value):quiz.questions,{targeted:!!pick.value,setId:quiz.id,title:quiz.title||"Untitled quiz",difficulty:quiz.difficulty}));
      const remove = document.createElement("button");
      remove.type = "button"; remove.className = "secondary-btn small-btn"; remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        try { await cloudDelete("quiz#"+quiz.id); cloudQuizzes = cloudQuizzes.filter(item=>item.id!==quiz.id); renderSaved(); }
        catch (error) { setStatus(error.message,"error"); remove.disabled = false; }
      });
      const topics=[...new Set(quiz.questions.map(q=>q?.topic).filter(t=>typeof t==="string"&&t.trim()))];
      const pick=perfEl("select");
      if(topics.length>1){
        pick.setAttribute("aria-label","Practice topic for "+quiz.title);
        pick.add(new Option("All topics",""));
        for(const topic of topics)pick.add(new Option(topic,topic));
        pick.onchange=()=>{play.textContent=pick.value?"Practice topic":"Practice";};
        actions.append(pick);
      }
      actions.append(play, remove);
      row.append(details, actions);
      els.saved.appendChild(row);
    });
  }

  function startQuiz(questions, context=state.context) {
    if(!ownsStorage())return;
    const base=context||{};
    state.context={setId:typeof base.setId==="string"&&base.setId&&base.setId.length<=120?base.setId:crypto.randomUUID(),title:typeof base.title==="string"&&base.title.trim()?base.title.trim().slice(0,100):"Practice quiz",difficulty:["Easy","Medium","Hard"].includes(base.difficulty)?base.difficulty:"Unknown",targeted:base.targeted===true};
    state.attemptId=crypto.randomUUID();state.recorded=false;state.answers=[];
    state.questions = questions.map(cleanQuestion).filter(Boolean);
    state.index = 0; state.score = 0; state.missed = []; state.answered = false;
    if (!state.questions.length) { setStatus("This saved quiz has no valid questions.", "error"); return; }
    showView(els.quiz);
    renderQuestion();
  }

  function renderQuestion() {
    const q = state.questions[state.index];
    state.answered = false;
    els.progress.textContent = "Question " + (state.index + 1) + " of " + state.questions.length;
    els.liveScore.textContent = "Score: " + state.score;
    els.question.textContent = q.question;
    els.options.innerHTML = "";
    els.feedback.classList.add("hidden");
    els.next.classList.add("hidden");
    q.options.forEach((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "option-btn";
      button.textContent = option;
      button.addEventListener("click", () => answerQuestion(button, option, q));
      els.options.appendChild(button);
    });
  }

  function answerQuestion(selectedButton, selected, question) {
    if (state.answered) return;
    state.answered = true;
    state.answers[state.index]=selected;
    let hash=2166136261;
    for(const ch of question.question)hash=Math.imul(hash^ch.codePointAt(0),16777619);
    markReview("quiz:"+state.context.setId+":"+hash);
    const correct = selected === question.answer;
    if (correct) state.score++;
    else state.missed.push({...question, selected});
    [...els.options.querySelectorAll("button")].forEach((button) => {
      button.disabled = true;
      if (button.textContent === question.answer) button.classList.add("correct");
    });
    if (!correct) selectedButton.classList.add("wrong");
    els.liveScore.textContent = "Score: " + state.score;
    const verdict = correct ? "Correct." : "Correct answer: " + question.answer;
    els.feedback.replaceChildren(perfEl("strong", verdict), perfEl("p", explainAnswer(question, selected)));
    els.feedback.classList.remove("hidden");
    els.next.textContent = state.index + 1 < state.questions.length ? "Next question" : "See results";
    els.next.classList.remove("hidden");
  }

  function showResults() {
    showView(els.results);
    const total = state.questions.length;
    const percent = Math.round((state.score / total) * 100);
    els.final.textContent = state.score + " / " + total + " correct · " + percent + "%";
    if(!state.recorded&&!state.context?.targeted&&state.answers.length===total){state.recorded=true;recordPerformance({id:state.attemptId,setId:state.context.setId,kind:"quiz",title:state.context.title.slice(0,100),difficulty:["Easy","Medium","Hard"].includes(state.context.difficulty)?state.context.difficulty:"Unknown",completedAt:new Date().toISOString(),total,correct:state.score,unanswered:0,topics:performanceTopics(state.questions,state.answers)}); }
    let review = $("missed-review");
    if (!review) {
      review = document.createElement("div");
      review.id = "missed-review";
      els.final.insertAdjacentElement("afterend", review);
    }
    review.innerHTML = "";
    if (state.missed.length) {
      const heading = document.createElement("h3");
      heading.textContent = "Questions to revisit";
      const list = document.createElement("ul");
      state.missed.forEach((q) => {
        const item = document.createElement("li");
        const prompt = document.createElement("strong"); prompt.textContent = q.question;
        const answer = document.createElement("p"); answer.textContent = "Your answer: " + (q.selected || "—") + " · Correct answer: " + q.answer;
        const explanation = document.createElement("p"); explanation.textContent = explainAnswer(q, q.selected);
        item.append(prompt, answer, explanation);
        list.appendChild(item);
      });
      review.append(heading, list);
      addRecall(review, state.missed, "Flashcards for missed questions");
      let missedButton = $("missed-questions-btn");
      if (!missedButton) {
        missedButton = document.createElement("button");
        missedButton.id = "missed-questions-btn";
        missedButton.type = "button";
        els.results.querySelector(".button-group").appendChild(missedButton);
      }
      missedButton.textContent = "Practice missed questions (" + state.missed.length + ")";
      missedButton.classList.remove("hidden");
      missedButton.onclick = () => startQuiz(state.missed,{...state.context,targeted:true});
    } else {
      const success = document.createElement("p");
      success.textContent = "Great work — you answered every question correctly.";
      review.appendChild(success);
      const cards = document.createElement("div");
      review.append(cards);
      addRecall(cards, state.questions, "Flashcards for all questions");
      const missedButton = $("missed-questions-btn");
      if (missedButton) missedButton.classList.add("hidden");
    }
  }

  if (els.generate) els.generate.addEventListener("click", async () => {
    const notes = (els.notes.value || "").trim();
    if (notes.length > 24000) {
      setStatus("Your notes exceed 24,000 characters. Split them into focused topics so no content is silently discarded.", "error");
      els.notes.focus();
      return;
    }
    if (notes.length < 80) {
      setStatus("Add a little more detail first (at least a few complete notes or definitions).", "error");
      els.notes.focus();
      return;
    }
    const count = Number(els.count.value) || 5;
    if (els.generate.disabled) return;
    const type = els.type.value;
    const difficulty = els.difficulty.value;
    const title = els.topic.value.trim() || "Study session";
    els.generate.disabled = true;
    setStatus("Building questions from your notes…", "info");
    try {
      const questions = await requestQuestions(notes, count, type, difficulty);
      if (!ownsStorage()) throw new Error("Your session changed. Sign in again.");
      if (questions.length < count) {
        setStatus("Created " + questions.length + " validated questions. The response did not contain " + count + " distinct, usable questions. Review this result before generating again.", "warning");
      } else {
        setStatus("Your practice quiz is ready.", "success");
      }
      const quizId=crypto.randomUUID();
      try { await saveQuiz(title, questions, difficulty, quizId); }
      catch (error) { setStatus("Quiz generated but not saved to cloud: "+error.message,"warning"); }
      if (ownsStorage()) startQuiz(questions,{setId:quizId,title,difficulty});
    } catch (error) {
      setStatus(error.message || "Could not generate the quiz. Please try again.", "error");
    } finally {
      els.generate.disabled = false;
      if (ownsStorage()) void refreshCredits();
    }
  });

  if (els.next) els.next.addEventListener("click", () => {
    if (!state.answered) return;
    state.index++;
    if (state.index < state.questions.length) renderQuestion();
    else showResults();
  });
  if (els.restart) els.restart.addEventListener("click", () => startQuiz(state.questions));
  if (els.newQuiz) els.newQuiz.addEventListener("click", () => showView(els.setup));

  renderSaved();
  showView(els.setup);
  if (ownsStorage()) {
    void refreshCredits();
    els.generate.disabled = true;
    if (els.saved) els.saved.textContent = "Loading saved quizzes…";
    void loadPerformance();
    loadCloudQuizzes().then(renderSaved).catch(error=>{ renderSaved(); setStatus(error.message,"error"); }).finally(()=>{ els.generate.disabled = false; });
  }
})();