(function () {
      const STORAGE_KEY = window.estudiosoStorageKey("noteToQuizPlanProgressV6");
      let savedProgress = {};
      try {
        savedProgress = STORAGE_KEY ? JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") : {};
      } catch (_) {}

      if (!savedProgress || typeof savedProgress !== "object" || Array.isArray(savedProgress)) savedProgress = {};
      let planLoaded = false;
      let planQueue = Promise.resolve();
      let planTimer;
      function persistProgress() {
        if (!STORAGE_KEY || STORAGE_KEY !== window.estudiosoStorageKey("noteToQuizPlanProgressV6") || !planLoaded) return;
        const snapshot = JSON.parse(JSON.stringify(savedProgress));
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); } catch (_) {}
        clearTimeout(planTimer);
        planTimer = setTimeout(() => {
          planQueue = planQueue.catch(() => {}).then(async () => {
            if (STORAGE_KEY !== window.estudiosoStorageKey("noteToQuizPlanProgressV6")) return;
            await window.estudiosoCloud.savePlan(snapshot);
            if (planFileStatus) planFileStatus.textContent = "Study progress saved to cloud.";
          }).catch(error => { if (planFileStatus) planFileStatus.textContent = "Study progress not synced: " + error.message; });
        }, 350);
      }

      function escapeHtml(str) {
        return String(str)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      }

      function isNoiseLine(line) {
        const t = line.trim();
        return (
          /^(---|©|copyright|all rights reserved|page\s*\d+\s*$|practice set\s*\d+\s*$|(?:name|date|period)\s*:\s*[_\s]*$)/i.test(t) ||
          /flamingo\s*math/i.test(t)
        );
      }

      let pdfPageRecords = [];

      // Sidebar & Tabs
      const navButtons = document.querySelectorAll(".nav-btn");
      const panels = document.querySelectorAll(".tab-panel");
      const sidebar = document.querySelector(".sidebar");
      const toggleSidebarBtn = document.getElementById("toggle-sidebar-btn");

      const menu = document.getElementById("mobile-menu");
      function setMenu(open) {
        sidebar.classList.toggle("menu-open",open);
        menu.setAttribute("aria-expanded",String(open));
        menu.textContent=open?"Close":"Menu";
      }
      menu.onclick=()=>setMenu(!sidebar.classList.contains("menu-open"));
      sidebar.addEventListener("keydown",event=>{
        if(event.key==="Escape" && sidebar.classList.contains("menu-open")){setMenu(false);menu.focus();}
      });
      const credits = document.getElementById("credit-dialog");
      document.getElementById("workspace-credit-link").onclick=()=>{if(!credits.open)credits.showModal();credits.scrollTop=0;};
      document.getElementById("more-credits").onclick=()=>{
        if(menu.offsetWidth){setMenu(false);menu.focus({preventScroll:true});}
        document.getElementById("workspace-credit-link").click();
        const plans=document.getElementById("monthly-plans");
        plans.focus({preventScroll:true});
        plans.scrollIntoView({block:"start"});
      };
      if(!window.estudiosoAccount())document.getElementById("welcome-signin").after(document.getElementById("account-status"));
      const demoReplay=document.getElementById("demo-replay");
      const demoMotion=window.matchMedia("(prefers-reduced-motion: reduce)");
      const syncDemoReplay=()=>{demoReplay.hidden=demoMotion.matches;};
      syncDemoReplay();
      demoMotion.addEventListener?.("change",syncDemoReplay);
      demoReplay.addEventListener("click",()=>{
        if(demoMotion.matches)return;
        const stage=document.querySelector(".landing-demo");
        stage.classList.add("motion-reset");
        void stage.offsetWidth;
        stage.classList.remove("motion-reset");
      });
      const reveal=document.getElementById("sample-reveal");
      reveal.onclick=()=>{
        const answer=document.getElementById("sample-solution");
        answer.hidden=!answer.hidden;
        reveal.setAttribute("aria-expanded",String(!answer.hidden));
        reveal.textContent=answer.hidden?"Reveal answer":"Hide answer";
      };
      function openTab(tabId) {
        if (!window.estudiosoAccount() || !Array.from(panels).some(p=>p.id===tabId)) return;
        if(tabId==="owner-dashboard-tab"&&!window.knoviOwnerDashboard?.eligible())return;
        navButtons.forEach((btn) => {
          const isMatch = btn.dataset.tab === tabId;
          btn.classList.toggle("active", isMatch);
          btn.setAttribute("aria-selected", String(isMatch));
          btn.tabIndex=isMatch?0:-1;
          if(isMatch) document.getElementById("workspace-current").textContent=btn.querySelector(".nav-label").textContent;
        });
        panels.forEach((panel) => {
          panel.classList.toggle("active", panel.id === tabId);
        });
      }
      navButtons.forEach(btn=>btn.addEventListener("click",()=>{
        openTab(btn.dataset.tab);
        if (menu.offsetWidth && sidebar.classList.contains("menu-open")) { setMenu(false); menu.focus({preventScroll:true}); }
        window.scrollTo({top:0,behavior:"instant"});
      }));
      document.querySelectorAll("[data-open-tab]").forEach(btn=>btn.addEventListener("click",()=>{
        const target=Array.from(navButtons).find(n=>n.dataset.tab===btn.dataset.openTab);
        if(target){
          target.click();
          const panel=document.getElementById(target.dataset.tab);
          panel.tabIndex=-1;panel.focus({preventScroll:true});
        }
      }));
      window.addEventListener("load",()=>{try{if(!window.estudiosoAccount())return;const tool=sessionStorage.getItem("knovi.entryTool");sessionStorage.removeItem("knovi.entryTool");if(tool) Array.from(navButtons).find(n=>n.dataset.tab===tool)?.click();}catch{}},{once:true});
      document.querySelector(".nav-list")?.addEventListener("keydown",event=>{
        if(!event.target.closest(".nav-btn"))return;
        const available=Array.from(document.querySelectorAll(".nav-btn")).filter(n=>!n.hidden);
        const index=available.indexOf(event.target);
        if(index<0)return;
        let next=index;
        if(["ArrowRight","ArrowDown"].includes(event.key))next=(index+1)%available.length;
        else if(["ArrowLeft","ArrowUp"].includes(event.key))next=(index+available.length-1)%available.length;
        else if(event.key==="Home")next=0;else if(event.key==="End")next=available.length-1;else return;
        event.preventDefault();available[next].click();if(menu.offsetWidth)setMenu(true);available[next].focus();
      });
      document.getElementById("welcome-signin").onclick=()=>document.getElementById("account-login").click();
      document.getElementById("landing-signin").onclick=()=>document.getElementById("welcome-signin").click();
      document.getElementById("landing-bottom-signin").onclick=()=>document.getElementById("welcome-signin").click();
      const themeSelect=document.getElementById("theme-select");
      themeSelect.value=document.documentElement.dataset.theme||"system";
      themeSelect.addEventListener("change",()=>{
        const theme=themeSelect.value;if(!["light","dark","system"].includes(theme))return;
        document.documentElement.dataset.theme=theme;
        try{localStorage.setItem("estudioso.theme",theme);}catch(_){}
      });
      if (toggleSidebarBtn && sidebar) {
        toggleSidebarBtn.addEventListener("click", () => {
          const collapsed=sidebar.classList.toggle("collapsed");
          toggleSidebarBtn.textContent=collapsed?"Expand":"Collapse sidebar";
          toggleSidebarBtn.setAttribute("aria-expanded",String(!collapsed));
          toggleSidebarBtn.setAttribute("aria-label",collapsed?"Expand sidebar":"Collapse sidebar");
        });
      }

      const quizNotesInput = document.getElementById("notes-input");
      const planFileList = document.getElementById("plan-file-list");
      const planFileStatus = document.getElementById("plan-file-status");
      const planNotesInput = document.getElementById("plan-notes-input");
      const clearPlanFilesBtn = document.getElementById("clear-plan-files-btn");
      const pullNotesBtn = document.getElementById("pull-notes-btn");
      const buildPlanBtn = document.getElementById("build-plan-btn");

      let attachedFiles = [];

      function renderFileChips() {
        if (!planFileList) return;
        planFileList.innerHTML = "";
        attachedFiles.forEach((f) => {
          const chip = document.createElement("span");
          chip.className = "file-chip";
          chip.textContent = f.name;
          planFileList.appendChild(chip);
        });
      }

      planNotesInput.addEventListener("knovi-files", ({detail}) => {
        attachedFiles.push(...detail.files.map(f => ({name:f.name,size:f.size})));
        pdfPageRecords.push(...detail.records);
        renderFileChips();
      });

      if (clearPlanFilesBtn) {
        clearPlanFilesBtn.addEventListener("click", () => {
          planNotesInput.dispatchEvent(new Event("knovi-clear"));
          attachedFiles = [];
          pdfPageRecords = [];
          renderFileChips();
          if (planFileStatus) planFileStatus.textContent = "";
        });
      }

      function getEffectiveNotesText() {
        const directPlan = planNotesInput ? planNotesInput.value.trim() : "";
        if (directPlan) return directPlan;

        const directQuiz = quizNotesInput ? quizNotesInput.value.trim() : "";
        if (directQuiz) {
          if (planNotesInput) planNotesInput.value = directQuiz;
          return directQuiz;
        }

        const fromPdfs = pdfPageRecords
          .filter((r) => r.text)
          .map((r) => `--- ${r.fileName} (Page ${r.pageNum}) ---\n${r.text}`)
          .join("\n\n");

        if (fromPdfs) {
          if (planNotesInput) planNotesInput.value = fromPdfs;
          return fromPdfs;
        }

        return "";
      }

      if (pullNotesBtn && planNotesInput) {
        pullNotesBtn.addEventListener("click", () => {
          const qNotes = quizNotesInput ? quizNotesInput.value.trim() : "";
          const qTopic = document.getElementById("topic-input")?.value.trim() || "";
          if (qNotes) {
            const sep = planNotesInput.value.trim() ? "\n\n" : "";
            planNotesInput.value = planNotesInput.value.trim() + sep + qNotes;
          } else if (qTopic && !planNotesInput.value.trim()) {
            planNotesInput.value = qTopic;
          }
        });
      }

      function getCleanTopicName(text, dayIndex) {
        const customTopic = document.getElementById("topic-input")?.value.trim();
        if (customTopic) return customTopic;

        const subjectMatches = text.match(
          /\b(periodic phenomena|periodic functions|trigonometric|amplitude|period|cycles|waves|derivatives|integrals|limits|probability|statistics|ecosystems|genetics|cells|kinematics)\b/gi
        );
        const topics = [];
        if (subjectMatches) {
          for (const m of subjectMatches) {
            const titleCased = m.replace(/\b\w/g, (c) => c.toUpperCase());
            if (!topics.includes(titleCased)) topics.push(titleCased);
          }
        }
        if (topics.length) {
          return topics[(dayIndex - 1) % topics.length];
        }
        return `Study Topic ${dayIndex}`;
      }

      function extractCleanSentences(text) {
        // Retain bullet notes, formulas, and lowercase fragments rather than requiring textbook prose.
        const parts = text.split(/\n+/).flatMap(line => line.trim().split(/(?<=[.?!])\s+/))
          .map(line => line.replace(/^\s*[-•*]\s+/,"").trim())
          .filter(line => line.length >= 3 && !isNoiseLine(line));
        const unique=[], seen=new Set();
        for (const part of parts) {
          const key=part.toLowerCase().replace(/\s+/g," ");
          if(!seen.has(key)){seen.add(key);unique.push(part);}
        }
        return unique;
      }

      function findRelevantPageImages(topicName, dayIndex) {
        const withImg = pdfPageRecords.filter((r) => r.imageUrl);
        if (!withImg.length) return [];

        const words = topicName
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 4);

        const scored = withImg.map((rec, idx) => {
          const hay = (rec.text || "").toLowerCase();
          let hits = 0;
          for (const w of words) {
            if (hay.includes(w)) hits++;
          }
          return { rec, hits, idx };
        });

        scored.sort((a, b) => b.hits - a.hits);
        const primary = scored[0]?.hits > 0 ? scored[0].rec : null;
        return primary ? [primary] : [];
      }

      function buildStructuredReviewSheet(fullText, dayIndex, totalDays) {
        const sentences = extractCleanSentences(fullText);
        const cleanText = fullText.replace(/^---\s*.*?\s*---$/gm, "\n").replace(/\s+/g, " ");
        const stopWords = new Set(("about after again also another because before being between both could does each from have into its more most other over same some than that their them then there these they this through under very what when where which while with would your will upon").split(" "));
        const wordCounts = new Map();
        cleanText.toLowerCase().match(/[a-z][a-z-]{3,}/g)?.forEach((word) => {
          if (!stopWords.has(word)) wordCounts.set(word, (wordCounts.get(word) || 0) + 1);
        });
        const keywords = [...wordCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([word]) => word);
        const headings = [...new Set(fullText.split(/\n/)
          .map((rawLine) => {
            const raw = rawLine.trim();
            return { text: raw.replace(/^#+\s*/, "").replace(/:$/, ""), marked: /^#+\s/.test(raw), colon: /:$/.test(raw) };
          })
          .filter((item) => item.text.length >= 3 && item.text.length <= 68 &&
            (item.marked || item.colon || (item.text === item.text.toUpperCase() && /[A-Z]/.test(item.text))) &&
            !isNoiseLine(item.text))
          .map((item) => item.text))];
        const customTopic = document.getElementById("topic-input")?.value.trim();
        const dayCount = Math.max(1, totalDays - 1);
        const chunkSize = Math.max(1, Math.ceil(sentences.length / dayCount));
        let selected = [];
        if (dayIndex < totalDays) {
          const start = (dayIndex - 1) * chunkSize;
          selected = sentences.slice(start, start + chunkSize);
        } else {
          const sampleCount = Math.min(totalDays === 1 ? sentences.length : 12, sentences.length);
          for (let i = 0; i < sampleCount; i++) {
            const index = sampleCount === 1 ? 0 : Math.round(i * (sentences.length - 1) / (sampleCount - 1));
            selected.push(sentences[index]);
          }
        }
        if (!selected.length && sentences.length && dayIndex < totalDays) {
          selected = [sentences[(dayIndex - 1) % sentences.length]];
        }
        const uniqueSelected = [...new Set(selected)];
        const localCounts = new Map();
        (uniqueSelected.join(" ").toLowerCase().match(/[a-z][a-z-]{3,}/g) || []).forEach((word) => {
          if (!stopWords.has(word)) localCounts.set(word, (localCounts.get(word) || 0) + 1);
        });
        const localKeywords = [...localCounts.entries()].sort((a, b) => b[1] - a[1]).map(([word]) => word);
        const inferredTopic = localKeywords.slice(0, 2).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" & ") ||
          keywords.slice(0, 2).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" & ") || "Core Concepts";
        const topic = dayIndex === totalDays ? "Cumulative Review" : headings[dayIndex - 1] || (customTopic ? customTopic + " · " + inferredTopic : inferredTopic);
        const concepts = uniqueSelected;
        const takeaways = uniqueSelected.slice(0, 4).map(point => "Recall without notes: " + point);
        if (!concepts.length) concepts.push("Your notes do not contain enough complete text to extract review points. Add headings, definitions, or examples.");
        if (!takeaways.length) {
          takeaways.push("Use active recall: explain the main ideas without looking, then check your notes for gaps.");
          takeaways.push("Revisit any terms, examples, or steps that were difficult to explain.");
        }
        const secondary = dayIndex === totalDays ? "Mixed Practice" : headings[dayIndex] || (keywords[2] ? keywords[2].charAt(0).toUpperCase() + keywords[2].slice(1) : "Recall & Practice");
        const checkpointNotes = (dayIndex === totalDays ? fullText : uniqueSelected.join("\n")).trim();
        return { topic, secondary, concepts, takeaways, checkpointNotes, images: findRelevantPageImages(topic, dayIndex) };
      }

      function renderCompiledHtml(sheet, dayTitle) {
        const renderBullets = (arr) =>
          `<ul class="compiled-notes-list">${arr.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`;

        const imagesBlock =
          sheet.images && sheet.images.length
            ? `<div class="pdf-previews" style="margin-top:10px;">${sheet.images
                .map(
                  (img) =>
                    `<img class="compiled-page-img" src="${img.imageUrl}" alt="Page ${img.pageNum} of ${escapeHtml(img.fileName)}" />`
                )
                .join("")}</div>`
            : "";

        return `
          <p class="compiled-notes-title">Compiled Study Sheet — ${escapeHtml(dayTitle)}</p>
          <p class="compiled-notes-title" style="margin-top:10px;font-size:0.82rem;">Key Ideas from Notes</p>
          ${renderBullets(sheet.concepts)}
          <p class="compiled-notes-title" style="margin-top:10px;font-size:0.82rem;">What to Focus On</p>
          ${renderBullets(sheet.takeaways)}
          ${imagesBlock}
        `;
      }

      function updateProgressBar(daysLeft) {
        let doneCount = 0;
        for (let d = 1; d <= daysLeft; d++) {
          if (savedProgress[d] && savedProgress[d].done) doneCount++;
        }
        const fill = document.getElementById("plan-progress-fill");
        if (fill && daysLeft > 0) {
          fill.style.width = `${Math.round((doneCount / daysLeft) * 100)}%`;
        }
      }

      const focusToggle = document.getElementById("plan-focus");
      const focusStatus = document.getElementById("plan-focus-status");
      focusToggle.onchange = () => {
        focusStatus.hidden = false;
        focusStatus.textContent = focusToggle.checked
          ? "Build your plan to match notes with recent results. Rebuild after new quizzes to update unfinished days. No extra time or credits."
          : "Rebuild to use the standard recall activities.";
      };
      if (buildPlanBtn) {
        buildPlanBtn.addEventListener("click", async () => {
          const examDateVal = document.getElementById("exam-date")?.value;
          const minutes = Number(document.getElementById("daily-minutes")?.value || 30);
          const qCount = Number(document.getElementById("checkpoint-count")?.value || 5);
          const notesText = getEffectiveNotesText();

          if (notesText.length < 40) {
            if (planFileStatus) planFileStatus.textContent = "Add a few paragraphs of notes or several clear topic points before building a study plan.";
            return;
          }

          if (!planLoaded) {
            buildPlanBtn.disabled = true;
            try {
              const cloud = await window.estudiosoCloud.getPlan();
              if (STORAGE_KEY !== window.estudiosoStorageKey("noteToQuizPlanProgressV6")) return;
              if (cloud && typeof cloud === "object" && !Array.isArray(cloud)) savedProgress = cloud;
              planLoaded = true;
            } catch (error) {
              if (planFileStatus) planFileStatus.textContent = "Could not load cloud progress: " + error.message;
              return;
            } finally { buildPlanBtn.disabled = false; }
          }
          const todayDate = new Date();
          const todayISO = todayDate.getFullYear() + "-" + String(todayDate.getMonth()+1).padStart(2,"0") + "-" + String(todayDate.getDate()).padStart(2,"0");
          if (examDateVal && examDateVal < todayISO) {
            if (planFileStatus) planFileStatus.textContent = "Choose today or a future exam date.";
            return;
          }
          const bytes = new TextEncoder().encode(notesText);
          const digest = await crypto.subtle.digest("SHA-256",bytes);
          if (STORAGE_KEY !== window.estudiosoStorageKey("noteToQuizPlanProgressV6")) return;
          const planKey = (examDateVal || "unscheduled") + ":" + Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
          if (savedProgress._planKey !== planKey) {
            savedProgress = { _planKey: planKey };
            persistProgress();
          }

                    let daysLeft = 5;
          if (examDateVal) {
            const diff = Math.round((Date.parse(examDateVal+"T00:00:00Z") - Date.parse(todayISO+"T00:00:00Z")) / 86400000);
            daysLeft = Math.max(1, Math.min(21, diff));
            if (diff > 21 && planFileStatus) planFileStatus.textContent = "This plan covers the first 21 days; rebuild closer to your exam for the remaining days.";
          }

          const headerBar = document.getElementById("plan-header-bar");
          const summaryEl = document.getElementById("plan-summary");
          const dayButtonsBar = document.getElementById("day-buttons-bar");
          const timelineEl = document.getElementById("study-plan-timeline");

          if (headerBar) headerBar.classList.remove("hidden");
          if (summaryEl) {
            const fileInfo = attachedFiles.length ? ` · ${attachedFiles.length} file(s)` : "";
            summaryEl.textContent = `${daysLeft} Days · ${minutes} min/day · ${qCount}-Q Checkpoints${fileInfo}`;
          }
          if (!dayButtonsBar || !timelineEl) return;

          dayButtonsBar.innerHTML = "";
          timelineEl.innerHTML = "";

          const readMin = Math.max(5, Math.round(minutes * 0.4));
          const recallMin = Math.max(5, Math.round(minutes * 0.3));
          const quizMin = Math.max(5, minutes - readMin - recallMin);

          focusStatus.hidden = !focusToggle.checked;
          const recallDays = focusToggle.checked && window.estudiosoRecallSchedule
            ? window.estudiosoRecallSchedule(notesText, daysLeft, savedProgress) : [];
          let activeDay = 1;

          function selectDay(dayNum) {
            activeDay = dayNum;
            dayButtonsBar.querySelectorAll(".day-tab-btn").forEach((b) => {
              b.classList.toggle("active", Number(b.dataset.day) === dayNum);
            });
            timelineEl.querySelectorAll(".day-panel").forEach((p) => {
              p.classList.toggle("hidden", Number(p.dataset.day) !== dayNum);
            });
          }

          for (let d = 1; d <= daysLeft; d++) {
            const prior = savedProgress[d];
            const dayState = {
              done: prior?.done === true,
              compiledOpen: prior?.compiledOpen === true,
              takeawaysOpen: prior?.takeawaysOpen !== false,
              takeaways: [0,1,2].map(i => Array.isArray(prior?.takeaways) && typeof prior.takeaways[i] === "string" ? prior.takeaways[i] : "")
            };
            savedProgress[d] = dayState;

            const focus = recallDays[d - 1];
            const sheet = buildStructuredReviewSheet(notesText, d, daysLeft);
            const isLast = d === daysLeft;
            const dayTitle = isLast
              ? `Mixed Exam Review — Day ${d}`
              : `${sheet.topic} — Day ${d}`;

            const dayBtn = document.createElement("button");
            dayBtn.type = "button";
            dayBtn.className = `day-tab-btn${d === 1 ? " active" : ""}${dayState.done ? " done-pill" : ""}`;
            dayBtn.dataset.day = String(d);
            dayBtn.textContent = `Day ${d}${isLast ? " (Review)" : ""}`;
            dayBtn.addEventListener("click", () => selectDay(d));
            dayButtonsBar.appendChild(dayBtn);

            const panel = document.createElement("div");
            panel.className = `day-panel${d === 1 ? "" : " hidden"}${dayState.done ? " done" : ""}`;
            panel.dataset.day = String(d);

            panel.innerHTML = `
              <div class="plan-card-top">
                <span class="day-pill">Day ${d}${isLast ? " · Final Prep" : ""}</span>
                <span class="time-pill">${minutes} min total</span>
              </div>
              <h4 class="plan-card-title">${escapeHtml(dayTitle)}</h4>
              <div class="topic-tags">
                <span class="topic-tag">${escapeHtml(sheet.topic)}</span>
                <span class="topic-tag">${escapeHtml(sheet.secondary)}</span>
              </div>
              <div class="session-blocks">
                <div class="session-block">
                  <strong>1. Review (${readMin}m)</strong>
                  <span>Compile &amp; read notes</span>
                </div>
                <div class="session-block">
                  <strong>2. Recall (${recallMin}m)</strong>
                  <span style="overflow-wrap:anywhere">${focus ? escapeHtml(focus.topic) : "Write 3 takeaways"}</span>
                </div>
                <div class="session-block">
                  <strong>3. Quiz (${quizMin}m)</strong>
                  <span>${qCount} practice Qs</span>
                </div>
              </div>

              ${focus ? '<p class="ap-day" style="overflow-wrap:anywhere"><strong>Recall practice · ' + recallMin + ' min</strong><br>' + escapeHtml(focus.prompt) + '</p>' : ""}
              <div class="day-toolbar">
                <button type="button" class="small-btn compile-notes-btn">Compile Review Notes</button>
                <button type="button" class="secondary-btn small-btn takeaways-btn">3 Takeaways Spot</button>
                <button type="button" class="secondary-btn small-btn quiz-now-btn">Prepare ${qCount}-Q Quiz</button>
                <button type="button" class="secondary-btn small-btn done-btn">${dayState.done ? "Completed" : "Mark Day Done"}</button>
              </div>

              <div class="compiled-notes-box${dayState.compiledOpen ? "" : " hidden"}">
                ${renderCompiledHtml(sheet, dayTitle)}
                <div class="plan-card-footer" style="margin-top:12px;">
                  <button type="button" class="secondary-btn small-btn copy-compiled-btn">Copy Study Sheet</button>
                </div>
              </div>

              <div class="takeaways-box${dayState.takeawaysOpen ? "" : " hidden"}">
                <p class="compiled-notes-title">3 Takeaways from Memory (No Peeking)</p>
                <label for="t1-d${d}">Takeaway 1</label>
                <input id="t1-d${d}" type="text" placeholder="Main concept or rule I remember..." value="${escapeHtml(dayState.takeaways[0] || "")}" />
                <label for="t2-d${d}">Takeaway 2</label>
                <input id="t2-d${d}" type="text" placeholder="Formula, example, or connection..." value="${escapeHtml(dayState.takeaways[1] || "")}" />
                <label for="t3-d${d}">Takeaway 3</label>
                <input id="t3-d${d}" type="text" placeholder="Something I still need to double-check..." value="${escapeHtml(dayState.takeaways[2] || "")}" />
              </div>
            `;

            const compiledBox = panel.querySelector(".compiled-notes-box");
            const bindCopyBtn = () => {
              compiledBox.querySelector(".copy-compiled-btn")?.addEventListener("click", (ev) => {
                const textToCopy = compiledBox.innerText.replace(/\n*Copy Study Sheet\s*$/i, "");
                navigator.clipboard?.writeText(textToCopy).then(() => {
                  ev.currentTarget.textContent = "Copied";
                  setTimeout(() => {
                    if (ev.currentTarget) ev.currentTarget.textContent = "Copy Study Sheet";
                  }, 1500);
                });
              });
            };
            bindCopyBtn();

            panel.querySelector(".compile-notes-btn").addEventListener("click", () => {
              const latestNotes = getEffectiveNotesText();
              const freshSheet = buildStructuredReviewSheet(latestNotes, d, daysLeft);
              compiledBox.innerHTML = `
                ${renderCompiledHtml(freshSheet, dayTitle)}
                <div class="plan-card-footer" style="margin-top:12px;">
                  <button type="button" class="secondary-btn small-btn copy-compiled-btn">Copy Study Sheet</button>
                </div>
              `;
              bindCopyBtn();
              compiledBox.classList.remove("hidden");
              dayState.compiledOpen = true;
              persistProgress();
            });

            const takeawaysBox = panel.querySelector(".takeaways-box");
            panel.querySelector(".takeaways-btn").addEventListener("click", () => {
              takeawaysBox.classList.toggle("hidden");
              dayState.takeawaysOpen = !takeawaysBox.classList.contains("hidden");
              if (dayState.takeawaysOpen) {
                panel.querySelector(`#t1-d${d}`)?.focus();
              }
              persistProgress();
            });

            [0, 1, 2].forEach((idx) => {
              const inputEl = panel.querySelector(`#t${idx + 1}-d${d}`);
              if (inputEl) {
                inputEl.addEventListener("input", () => {
                  dayState.takeaways[idx] = inputEl.value;
                  persistProgress();
                });
              }
            });

            panel.querySelector(".quiz-now-btn").addEventListener("click", () => {
              if (typeof window.estudiosoPrepareCheckpoint !== "function") {
                if(planFileStatus)planFileStatus.textContent="Quiz workspace unavailable. Refresh and try again.";
                return;
              }
              window.estudiosoPrepareCheckpoint({title:dayTitle,notes:sheet.checkpointNotes,count:qCount});
            });

            panel.querySelector(".done-btn").addEventListener("click", (e) => {
              dayState.done = !dayState.done;
              panel.classList.toggle("done", dayState.done);
              dayBtn.classList.toggle("done-pill", dayState.done);
              e.currentTarget.textContent = dayState.done ? "Completed" : "Mark Day Done";
              persistProgress();
              updateProgressBar(daysLeft);
            });

            timelineEl.appendChild(panel);
          }

          selectDay(activeDay);
          updateProgressBar(daysLeft);
          persistProgress();
        });
      }
    })();
