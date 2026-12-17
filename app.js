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

  // Display-only quote until server-side metering is deployed.
  const previewQuizCosts = Object.freeze({5: 2, 8: 4, 10: 5, 20: 8});
  const updateCreditPreview = () => {
    const node = $("quiz-credit-preview");
    if (!node) return;
    const count = Number(els.count?.value);
    const cost = previewQuizCosts[count];
    node.textContent = Number.isInteger(cost)
      ? "Planned cost: " + cost + " credits · Not charged yet"
      : "Credit estimate unavailable · Not charged yet";
  };
  els.count?.addEventListener("change", updateCreditPreview);
  updateCreditPreview();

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

  async function requestQuestions(notes, count, type, difficulty) {
    const typeRules = type === "True / False"
      ? 'Every question must have exactly two options: ["True", "False"].'
      : type === "Mixed"
        ? 'Use a balanced mix of four-option multiple choice and true/false questions.'
        : "Every question must have four distinct multiple-choice options.";
    const prompt = [
      "You are an expert teacher writing a reliable practice assessment.",
      "Create exactly " + count + " original " + difficulty.toLowerCase() + "-difficulty questions based ONLY on the supplied class notes.",
      "Ground every correct answer in the notes. Do not invent facts, dates, formulas, or terminology that are not supported by the notes.",
      "Test a spread of distinct concepts; avoid duplicate questions and trivia about wording.",
      typeRules,
      "Distractors must be plausible but clearly wrong according to the notes. Avoid 'all of the above' and trick wording.",
      "Explanations should briefly explain the correct idea and correct a likely misconception.",
      "If the notes do not support enough distinct questions, return fewer high-quality questions rather than making things up.",
      'Return a JSON object only: {"questions":[{"question":"...","options":["..."],"answer":"...","explanation":"..."}]}.',
      "NOTES:\n" + notes.slice(0, 24000)
    ].join("\n\n");

    const response = await signedQuizRequest({ messages: [{ role: "user", content: prompt }] });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error("Quiz service error (" + response.status + "). " + detail.slice(0, 240));
    }
    const payload = await response.json();
    const content = payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content;
    if (!content) throw new Error("The quiz service returned an empty response.");
    let parsed;
    try { parsed = typeof content === "string" ? JSON.parse(content) : content; }
    catch (_) { throw new Error("The quiz service returned invalid question data. Please try again."); }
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
    else state.missed.push(question);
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
        item.textContent = q.question;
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
    if (notes.length < 80) {
      setStatus("Add a little more detail first (at least a few complete notes or definitions).", "error");
      els.notes.focus();
      return;
    }
    const count = Number(els.count.value) || 5;
    const type = els.type.value;
    const difficulty = els.difficulty.value;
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
      try { await saveQuiz(els.topic.value.trim() || "Study session", questions, difficulty); }
      catch (error) { setStatus("Quiz generated but not saved to cloud: "+error.message,"warning"); }
      if (ownsStorage()) startQuiz(questions);
    } catch (error) {
      setStatus(error.message || "Could not generate the quiz. Please try again.", "error");
    } finally {
      els.generate.disabled = false;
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
    els.generate.disabled = true;
    if (els.saved) els.saved.textContent = "Loading saved quizzes…";
    loadCloudQuizzes().then(renderSaved).catch(error=>{ renderSaved(); setStatus(error.message,"error"); }).finally(()=>{ els.generate.disabled = false; });
  }
})();