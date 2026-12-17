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
  let creditRequest = 0;
  function updateCreditPreview() {
    const node = $("quiz-credit-preview");
    const fc = $("fc-cost");
    if (fc) fc.textContent = creditStatus ? creditStatus.flashcardCost + " credits per deck · " + creditStatus.remaining + " remaining" : "Credit balance unavailable. Refresh balance in Quiz Generator.";
    const sum = $("sum-cost");
    if (sum) sum.textContent = creditStatus ? creditStatus.summaryCost + " credits per guide · " + creditStatus.remaining + " remaining" : "Credit balance unavailable. Refresh balance in Quiz Generator.";
    const tc = $("tutor-cost");
    if (tc) tc.textContent = !creditStatus ? "Credit balance unavailable — refresh to retry." : !creditStatus.tutorAvailable ? "AI Tutor is not enabled yet." : creditStatus.tutorCost + " credits per response · " + creditStatus.remaining + " remaining";
    if ($("tutor-send")) $("tutor-send").disabled = !creditStatus?.tutorAvailable || creditStatus.remaining < creditStatus.tutorCost || $("tutor-form")?.dataset.busy === "true";
    const ec = $("exam-cost");
    if (ec) ec.textContent = creditStatus ? creditStatus.examCost + " credits per exam · " + creditStatus.remaining + " remaining · Retakes free" : "Credit balance unavailable. Refresh to retry.";
    if (!node) return;
    const cost = creditStatus?.quizCosts?.[Number(els.count?.value)];
    node.textContent = Number.isInteger(cost)
      ? cost + " credits for the requested quiz size" + (creditStatus.remaining < cost ? " · Not enough credits" : "")
      : "Credit cost unavailable — refresh balance before generating.";
  }
  els.count?.addEventListener("change", updateCreditPreview);
  updateCreditPreview();

  function renderCreditStatus(message) {
    const balance = $("credit-balance"), tier = $("credit-tier"), reset = $("credit-reset"), bar = $("credit-progress");
    if (!balance || !tier || !reset || !bar) return;
    if (creditStatus) {
      balance.textContent = creditStatus.remaining.toLocaleString() + " / " + creditStatus.allowance.toLocaleString() + " credits remaining";
      tier.textContent = creditStatus.tier[0].toUpperCase() + creditStatus.tier.slice(1);
      reset.textContent = "Resets " + new Date(creditStatus.resetAt).toLocaleDateString(undefined, {timeZone: "UTC", month: "long", day: "numeric", year: "numeric"}) + " (UTC)";
      bar.max = creditStatus.allowance; bar.value = creditStatus.remaining; bar.hidden = false;
    } else {
      balance.textContent = "Balance unavailable"; tier.textContent = "Not verified"; reset.textContent = message || "Refresh balance to retry."; bar.hidden = true;
    }
    updateCreditPreview();
  }
  async function refreshCredits() {
    const request = ++creditRequest;
    creditStatus = null;
    renderCreditStatus("Checking your balance…");
    if (!ownsStorage()) { renderCreditStatus("Sign in to see your balance."); return; }
    try {
      const response = await signedQuizRequest({action: "credit_status"});
      if (!response.ok) throw new Error("Unavailable");
      const {credits: c} = await response.json();
      if (!c || !["free","plus","pro"].includes(c.tier) || !Number.isSafeInteger(c.allowance) || c.allowance <= 0 ||
          !Number.isSafeInteger(c.remaining) || c.remaining < 0 || c.remaining > c.allowance ||
          !Number.isSafeInteger(c.examCost) || c.examCost <= 0 || typeof c.tutorAvailable !== "boolean" || !Number.isSafeInteger(c.tutorCost) || c.tutorCost <= 0 || !Number.isSafeInteger(c.summaryCost) || c.summaryCost <= 0 || !Number.isSafeInteger(c.flashcardCost) || c.flashcardCost <= 0 || !Number.isFinite(Date.parse(c.resetAt)) || ![5,8,10,20].every(n => Number.isSafeInteger(c.quizCosts?.[n]) && c.quizCosts[n] > 0)) throw new Error("Invalid balance");
      if (request !== creditRequest || !ownsStorage()) return;
      creditStatus = c; renderCreditStatus();
    } catch {
      if (request === creditRequest) renderCreditStatus("Credit service unavailable. Refresh to retry.");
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
  const cleanQuestion = (item) => {
    if (!item || typeof item.question !== "string" || !item.question.trim()) return null;
    const options = Array.isArray(item.options) ? item.options.map((v) => String(v).trim()).filter(Boolean) : [];
    const answer = String(item.answer || "").trim();
    if (options.length < 2 || !options.includes(answer)) return null;
    return {
      question: item.question.trim(),
      options: [...new Set(options)],
      answer,
      explanation: String(item.explanation || "Review the related idea in your notes.").trim()
    };
  };

  async function readFile(file) {
    if (!file) return;
    const name = file.name.toLowerCase();
    try {
      let text = "";
      if (name.endsWith(".pdf") || file.type === "application/pdf") {
        if (!window.pdfjsLib) throw new Error("The PDF reader did not load. Refresh and try again.");
        const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
        const pages = [];
        for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
          setStatus("Reading page " + pageNo + " of " + pdf.numPages + "…", "info");
          const page = await pdf.getPage(pageNo);
          const content = await page.getTextContent();
          const line = content.items.map((item) => item.str || "").join(" ").replace(/\s+/g, " ").trim();
          if (line) pages.push("[Page " + pageNo + "]\n" + line);
        }
        text = pages.join("\n\n");
        if (!text) throw new Error("This PDF has no selectable text. Try copying its text into the notes box.");
      } else {
        text = await file.text();
      }
      if (!text.trim()) throw new Error("That file appears to be empty.");
      els.notes.value = text;
      if (!els.topic.value.trim()) els.topic.value = file.name.replace(/\.[^.]+$/, "");
      if (els.fileBadge) {
        els.fileBadge.textContent = "Loaded " + file.name + " · " + text.trim().split(/\s+/).length.toLocaleString() + " words";
        els.fileBadge.classList.remove("hidden");
      }
      setStatus("Notes loaded. Check the extracted text, then generate your practice quiz.", "success");
    } catch (error) {
      setStatus(error.message || "Could not read that file.", "error");
    }
  }

  if (els.file) els.file.addEventListener("change", async () => {
    await readFile(els.file.files && els.file.files[0]);
    els.file.value = "";
  });

  const dropZone = $("drop-zone");
  if (dropZone) {
    ["dragenter", "dragover"].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
      event.preventDefault(); dropZone.classList.add("drag-over");
    }));
    ["dragleave", "drop"].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
      event.preventDefault(); dropZone.classList.remove("drag-over");
    }));
    dropZone.addEventListener("drop", async (event) => {
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) await readFile(file);
    });
  }

  if (els.notes) els.notes.addEventListener("input", () => {
    if (els.fileBadge) els.fileBadge.classList.add("hidden");
  });

  async function signedAwsRequest(payload, service = "lambda", action = "") {
    let session;
    try { session = JSON.parse(sessionStorage.getItem("estudioso.session")); } catch {}
    if (!session?.idToken || session.expires <= Date.now()) throw new Error("Sign in to Estudioso before generating a quiz.");
    const region = "us-east-2";
    const logins = {"cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x": session.idToken};
    async function identityCall(action, data) {
      const response = await fetch("https://cognito-identity.us-east-2.amazonaws.com/", {
        method: "POST", headers: {"Content-Type":"application/x-amz-json-1.1","X-Amz-Target":"AWSCognitoIdentityService."+action},
        body: JSON.stringify(data)
      });
      if (!response.ok) throw new Error("AWS identity request failed ("+response.status+"). Check account permissions.");
      return response.json();
    }
    const identity = await identityCall("GetId", {IdentityPoolId:"us-east-2:bfaeb922-43f1-40ac-a3d9-0eb7302c5595",Logins:logins});
    const result = await identityCall("GetCredentialsForIdentity",{IdentityId:identity.IdentityId,Logins:logins});
    const credentials = result.Credentials;
    if (!credentials?.AccessKeyId || !credentials.SecretKey || !credentials.SessionToken) throw new Error("AWS credentials unavailable.");
    if (!ownsStorage()) throw new Error("Your session changed. Sign in again.");
    const url = new URL(service === "dynamodb" ? "https://dynamodb.us-east-2.amazonaws.com/" : "https://wduwdecn3h7o6w62qlfnnjc7ka0dpxmf.lambda-url.us-east-2.on.aws/");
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
    const response = await fetch(url,{method:"POST",headers,body,credentials:"omit"});
    if (!ownsStorage()) throw new Error("Your session changed. Sign in again.");
    return response;
  }

  const signedQuizRequest = payload => signedAwsRequest(payload);
  async function db(action, params) {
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
      for (const entry of page.Items || []) { try { const q = JSON.parse(entry.data.S); if (Array.isArray(q.questions) && typeof q.id === "string" && entry.itemId.S === "quiz#"+q.id) items.push(q); } catch (_) {} }
      cursor = page.LastEvaluatedKey;
    } while (cursor && Object.keys(cursor).length);
    cloudQuizzes = items.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
    cloudReady = true;
  }
  window.estudiosoCloud = { getPlan: async () => { const response = await db("GetItem",id=>({Key:cloudKey(id,"plan#current"),ConsistentRead:true})); return response.Item ? JSON.parse(response.Item.data.S) : null; }, savePlan: value => cloudPut("plan#current",value) };

  // Saved decks use the existing identity-scoped cloud storage, separate from quizzes.
  let deck = null, deckIndex = 0, flipped = false, mastered = new Set(), deckSaved = false;
  let deckBusy = false, deckLoad = 0;
  const fcStatus = message => { $("fc-status").textContent = message; };
  const cleanCards = cards => Array.isArray(cards) ? cards.slice(0,20).filter(c =>
    typeof c?.front === "string" && c.front.trim() && c.front.length <= 300 &&
    typeof c?.back === "string" && c.back.trim() && c.back.length <= 1000
  ).map(c => ({front:c.front.trim(),back:c.back.trim()})) : [];
  function renderCard() {
    if (!deck || !ownsStorage()) { $("fc-study").hidden = true; return; }
    $("fc-study").hidden = false;
    $("fc-study-title").textContent = deck.title;
    $("fc-progress").textContent = "Card " + (deckIndex+1) + " of " + deck.cards.length;
    $("fc-side").textContent = flipped ? "Answer" : "Question";
    $("fc-text").textContent = deck.cards[deckIndex][flipped ? "back" : "front"];
    $("fc-card").setAttribute("aria-pressed", String(flipped));
    $("fc-card").setAttribute("aria-label", flipped ? "Show question" : "Reveal answer");
    $("fc-mastery").textContent = mastered.size + " of " + deck.cards.length + " marked as known this session";
    $("fc-prev").disabled = deckIndex === 0;
    $("fc-next").disabled = deckIndex === deck.cards.length-1;
    $("fc-save").hidden = deckSaved;
  }
  function openDeck(value, saved) {
    deck = value; deckIndex = 0; flipped = false; mastered = new Set(); deckSaved = saved;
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
    deckIndex=0; flipped=false; renderCard();
  });
  for (const [id,known] of [["fc-review",false],["fc-known",true]]) {
    $(id).addEventListener("click", () => {
      if (!deck || !ownsStorage()) return;
      const card=deck.cards[deckIndex];
      if (known) mastered.add(card); else mastered.delete(card);
      if(deckIndex===deck.cards.length-1){flipped=false;renderCard();fcStatus(mastered.size===deck.cards.length?"All cards marked as known. Shuffle for another review.":"End of deck. Review the remaining cards or shuffle.");}else moveCard(1);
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
        row.className="fc-deck"; name.textContent=d.title+" · "+d.cards.length+" cards";
        study.type=remove.type="button"; study.textContent="Study"; remove.textContent="Delete"; remove.className="secondary-btn";
        study.onclick=()=>{if (!deckBusy && ownsStorage()) {if(deck&&!deckSaved&&!confirm("Replace your unsaved deck?"))return;openDeck({...d,cards:d.cards.map(c=>({...c}))},true); fcStatus("Opened saved deck. No credits used.");}};
        remove.onclick=async()=>{
          if (deckBusy || !ownsStorage() || !confirm("Delete this saved deck?")) return;
          remove.disabled=true;
          try {await cloudDelete("flashcards#"+d.id); if (deck?.id===d.id) {deck=null;renderCard();} await loadDecks();}
          catch {fcStatus("Could not delete deck. Try again.");remove.disabled=false;}
        };
        row.append(name,study,remove); list.append(row);
      }
    } catch { if (request===deckLoad) list.textContent="Saved decks unavailable. Refresh to retry."; }
  }
  async function saveCurrentDeck() {
    if (!deck || !ownsStorage()) throw new Error("Sign in again.");
    const current=deck;
    await cloudPut("flashcards#"+current.id,current);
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
      if (creditStatus.remaining<creditStatus.flashcardCost) throw new Error("Not enough credits for this deck.");
      fcStatus("Generating flashcards…");
      const response=await signedQuizRequest({action:"flashcards",notes,count,requestId:crypto.randomUUID()});
      const result=await response.json();
      if (!response.ok) throw new Error(typeof result?.error==="string"?result.error:"Flashcard service unavailable.");
      const cards=cleanCards(result.cards).slice(0,count);
      if (!ownsStorage() || !cards.length) throw new Error("No usable cards or session expired.");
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

  // Tutor history is intentionally held in memory only; no automatic cloud storage.
  let tutorHistory=[],tutorBusy=false;
  const tutorStatus=message=>{$("tutor-status").textContent=message;};
  function renderTutor(){
    const root=$("tutor-chat");root.replaceChildren();
    if(!ownsStorage()||!tutorHistory.length){
      const p=document.createElement("p");p.className="credit-muted";p.textContent="Ask a question about a school subject to get started.";root.append(p);return;
    }
    for(const turn of tutorHistory){
      const box=document.createElement("div"),label=document.createElement("strong"),p=document.createElement("p");
      box.className="tutor-turn "+(turn.role==="student"?"student":"assistant");
      label.textContent=turn.role==="student"?"You":"AI Tutor";p.textContent=turn.text;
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
      questions.push({question:raw.question.trim(),topic:raw.topic.trim(),options:raw.options.slice(),answer:raw.answer,explanation:raw.explanation.trim()});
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
        examElement("p","Correct answer: "+q.answer),examElement("p","Explanation: "+q.explanation));root.append(item);
    }
  }
  function finishExam(timedOut){
    if(!attempt?.active||!ownsStorage())return;
    attempt.active=false;stopExamClock();attempt.result=gradeExam(exam.questions,attempt.answers);
    const result=attempt.result,elapsed=Math.max(0,Math.floor((Math.min(Date.now(),attempt.deadline??Infinity)-attempt.started)/1000));
    $("exam-attempt").hidden=true;$("exam-results").hidden=false;$("exam-setup").hidden=false;$("exam-ready").hidden=false;
    $("exam-score").textContent=result.percent+"% · "+result.correct+" / "+result.total+" correct";
    $("exam-result-info").textContent=(timedOut?"Time expired · ":"")+result.unanswered+" unanswered · "+Math.floor(elapsed/60)+"m "+elapsed%60+"s";
    const topics=$("exam-topics");topics.replaceChildren();
    for(const t of result.topics){const box=examElement("div");box.className="exam-topic";
      const p=examElement("progress");p.max=t.total;p.value=t.correct;p.setAttribute("aria-label",t.topic+" score");
      box.append(examElement("strong",t.topic+" — "+t.correct+"/"+t.total),p);topics.append(box);}
    $("exam-review-filter").value="missed";renderExamReview();examStatus("Exam graded. Review your lowest-scoring topics first. Retakes are free.");
  }
  function startExam(){
    if(!exam||examBusy||attempt?.active||!ownsStorage())return;
    const duration=Number($("exam-duration").value);if(![0,20,30,45,60].includes(duration))return;
    const started=Date.now();
    attempt={active:true,index:0,answers:exam.questions.map(()=>null),flags:new Set(),started,deadline:duration?started+duration*60000:null,result:null};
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
    const r=attempt.result,text=[exam.title,r.correct+"/"+r.total+" correct ("+r.percent+"%)",...r.topics.map(t=>t.topic+": "+t.correct+"/"+t.total),...r.review.map(q=>q.number+". "+q.question+"\nYour answer: "+(q.selected??"Unanswered")+"\nCorrect: "+q.answer+"\n"+q.explanation)].join("\n\n");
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
  $("exam-save").onclick=async()=>{if(examBusy||attempt?.active)return;examBusy=true;$("exam-save").disabled=true;try{await saveCurrentExam();examStatus("Exam saved.");}catch{examStatus("Save failed. Retry without generating again.");}finally{examBusy=false;$("exam-save").disabled=false;}};
  $("exam-import").onclick=()=>{if(examBusy||attempt?.active)return;$("exam-notes").value=els.notes.value.slice(0,24000);examStatus(els.notes.value.length>24000?"Imported first 24,000 characters. Check coverage before generating.":"Copied notes from Quiz Generator.");};
  $("exam-refresh").onclick=()=>void refreshCredits();$("exam-reload").onclick=()=>void loadExams();
  document.querySelector('[data-tab="exam-tab"]')?.addEventListener("click",()=>{void loadExams();if(!creditStatus)void refreshCredits();});
  document.addEventListener("visibilitychange",()=>{if(attempt?.active)tickExam();});
  $("exam-generate").onclick=async()=>{
    if(examBusy||attempt?.active||!ownsStorage())return;
    if(exam&&!examSaved&&!confirm("Replace unsaved exam?"))return;
    const notes=$("exam-notes").value.trim(),count=Number($("exam-count").value),type=$("exam-format").value,difficulty=$("exam-difficulty").value,title=$("exam-title").value.trim()||"Practice exam";
    if(notes.length<80||notes.length>24000||![20,30].includes(count)||!["Mixed","Multiple Choice","True / False"].includes(type)||!["Easy","Medium","Hard"].includes(difficulty)){examStatus("Add detailed notes (80–24,000 characters) and choose valid settings.");return;}
    examBusy=true;$("exam-generate").disabled=true;
    try{
      if(!creditStatus||Date.parse(creditStatus.resetAt)<=Date.now())await refreshCredits();
      if(!creditStatus)throw new Error("Credit balance unavailable. Refresh and try again.");
      if(creditStatus.remaining<creditStatus.examCost)throw new Error("Not enough credits for this exam.");
      examStatus("Generating a complete practice exam…");
      const response=await signedQuizRequest({action:"exam",notes,count,type,difficulty,requestId:crypto.randomUUID()});
      const result=await response.json();if(!response.ok)throw new Error(typeof result?.error==="string"?result.error:"Exam service unavailable.");
      const questions=cleanExamQuestions(result.questions,count,type);if(!questions||!ownsStorage())throw new Error("Exam data invalid or session expired.");
      showExamReady({id:crypto.randomUUID(),title,count,format:type,difficulty,createdAt:new Date().toISOString(),questions},false);
      try{await saveCurrentExam();examStatus("Exam generated and saved. Start when ready.");}catch{examStatus("Exam generated but not saved. Retry saving without additional credits.");}
    }catch(error){examStatus(error.message||"Unable to generate exam.");}
    finally{examBusy=false;$("exam-generate").disabled=false;if(ownsStorage())void refreshCredits();}
  };

  async function requestQuestions(notes, count, type, difficulty) {
    if (!creditStatus || Date.parse(creditStatus.resetAt) <= Date.now()) await refreshCredits();
    if (!creditStatus) throw new Error("Credit balance is unavailable. Refresh and try again.");
    if (creditStatus.remaining < creditStatus.quizCosts[count]) throw new Error("Not enough AI credits for this quiz.");
    const response = await signedQuizRequest({action: "quiz", notes, count, type, difficulty, requestId: crypto.randomUUID()});
    let parsed;
    try { parsed = await response.json(); } catch (_) { throw new Error("Invalid quiz service response."); }
    if (!response.ok) throw new Error(typeof parsed?.error === "string" ? parsed.error : "Quiz service error (" + response.status + ").");
    const questions = Array.isArray(parsed) ? parsed : parsed.questions;
    const valid = Array.isArray(questions) ? questions.map(cleanQuestion).filter(Boolean) : [];
    if (!valid.length) throw new Error("No usable questions were returned. Add more detailed notes and try again.");
    return valid.slice(0, count);
  }

  async function saveQuiz(title, questions, difficulty) {
    const quiz = {
      id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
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
      play.addEventListener("click", () => startQuiz(quiz.questions));
      const remove = document.createElement("button");
      remove.type = "button"; remove.className = "secondary-btn small-btn"; remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        try { await cloudDelete("quiz#"+quiz.id); cloudQuizzes = cloudQuizzes.filter(item=>item.id!==quiz.id); renderSaved(); }
        catch (error) { setStatus(error.message,"error"); remove.disabled = false; }
      });
      actions.append(play, remove);
      row.append(details, actions);
      els.saved.appendChild(row);
    });
  }

  function startQuiz(questions) {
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
    const correct = selected === question.answer;
    if (correct) state.score++;
    else state.missed.push({...question, selected});
    [...els.options.querySelectorAll("button")].forEach((button) => {
      button.disabled = true;
      if (button.textContent === question.answer) button.classList.add("correct");
    });
    if (!correct) selectedButton.classList.add("wrong");
    els.liveScore.textContent = "Score: " + state.score;
    els.feedback.textContent = (correct ? "Correct. " : "Not quite. ") + question.explanation;
    els.feedback.classList.remove("hidden");
    els.next.textContent = state.index + 1 < state.questions.length ? "Next question" : "See results";
    els.next.classList.remove("hidden");
  }

  function showResults() {
    showView(els.results);
    const total = state.questions.length;
    const percent = Math.round((state.score / total) * 100);
    els.final.textContent = state.score + " / " + total + " correct · " + percent + "%";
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
        const explanation = document.createElement("p"); explanation.textContent = q.explanation;
        item.append(prompt, answer, explanation);
        list.appendChild(item);
      });
      review.append(heading, list);
      let missedButton = $("missed-questions-btn");
      if (!missedButton) {
        missedButton = document.createElement("button");
        missedButton.id = "missed-questions-btn";
        missedButton.type = "button";
        els.results.querySelector(".button-group").appendChild(missedButton);
      }
      missedButton.textContent = "Practice missed questions (" + state.missed.length + ")";
      missedButton.classList.remove("hidden");
      missedButton.onclick = () => startQuiz(state.missed);
    } else {
      const success = document.createElement("p");
      success.textContent = "Great work — you answered every question correctly.";
      review.appendChild(success);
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
        setStatus("Created " + questions.length + " grounded questions. Your notes did not support " + count + " distinct questions without guessing.", "warning");
      } else {
        setStatus("Your practice quiz is ready.", "success");
      }
      try { await saveQuiz(title, questions, difficulty); }
      catch (error) { setStatus("Quiz generated but not saved to cloud: "+error.message,"warning"); }
      if (ownsStorage()) startQuiz(questions);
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
    loadCloudQuizzes().then(renderSaved).catch(error=>{ renderSaved(); setStatus(error.message,"error"); }).finally(()=>{ els.generate.disabled = false; });
  }
})();