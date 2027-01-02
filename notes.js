(() => {
  "use strict";
  const mb = 1024 * 1024, maxMB = 25;
  const cdn = "https://cdn.jsdelivr.net/npm/";
  const pdfPackage = "pdfjs-dist@5.6.205/legacy/build/";
  const plain = /\.(txt|md|csv)$/i;
  const isPdf = file => /\.pdf$/i.test(file.name) || file.type === "application/pdf";
  const account = window.estudiosoAccount();
  let serial = 0;

  async function timed(work, ms = 60000) {
    let timer;
    try {
      return await Promise.race([work, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error("Reader timed out. Try a smaller file.")), ms);
      })]);
    } finally { clearTimeout(timer); }
  }

  async function openPdf(file) {
    for (const host of [cdn, "https://unpkg.com/"]) {
      let task;
      try {
        const lib = await import(host + pdfPackage + "pdf.min.mjs");
        lib.GlobalWorkerOptions.workerSrc = host + pdfPackage + "pdf.worker.min.mjs";
        task = lib.getDocument({data:await file.arrayBuffer(), isEvalSupported:false,
          cMapUrl:host+"pdfjs-dist@5.6.205/cmaps/", cMapPacked:true,
          standardFontDataUrl:host+"pdfjs-dist@5.6.205/standard_fonts/",
          wasmUrl:host+"pdfjs-dist@5.6.205/wasm/"});
        return {pdf:await timed(task.promise),OPS:lib.OPS};
      } catch (e) {
        await task?.destroy().catch(()=>{});
        if (e.name === "PasswordException") throw Error("Unlock this PDF and save a copy first.");
        if (e.name === "InvalidPDFException") throw Error("Invalid PDF. Export a new PDF and try again.");
      }
    }
    throw Error("PDF reader unavailable. Check your connection or try exporting as text.");
  }

  async function draw(page, maxSide, operationsFilter) {
    const base = page.getViewport({scale:1});
    const viewport = page.getViewport({scale:maxSide / Math.max(base.width,base.height)});
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await timed(page.render({canvasContext:canvas.getContext("2d"),viewport,operationsFilter}).promise);
    return canvas;
  }

  // Keep reliable runs of printed words. Never infer missing answers or formulas.
  function scanDraft(tsv) {
    const lines = [];
    for (const row of (tsv || "").split("\n")) {
      const cols = row.split("\t");
      if (cols[0] === "4") lines.push([]);
      if (cols[0] === "5" && cols[11]?.trim() && lines.length)
        lines.at(-1).push({word:cols[11].trim(), score:Number(cols[10])});
    }
    const out = [];
    let omitted = false;
    for (const words of lines) {
      if (!words.length) continue;
      const full = words.map(w=>w.word).join(" ");
      const strong = w => w.score >= 80 && /[\p{L}\p{N}]/u.test(w.word);
      if (full.length < 2 || /\b[A-Z]{2,},(?=\s+[a-z])/.test(full)) { omitted = true; continue; }
      if (words.every(w=>w.score >= 78) && words.some(strong)) {
        out.push(full);
        continue;
      }
      omitted = true;
      if (/[-_=]{5,}/.test(full) && /\d/.test(full)) continue;
      // An answer written on the same line often follows a clear printed question.
      const end = words.findIndex(w=>w.word.endsWith("?"));
      const candidate = end >= 3 && !words[end+1]?.word.startsWith("(") ? words.slice(0,end+1) : words;
      let best = [], run = [];
      for (const w of candidate) {
        if (w.score >= 60 && !/[_|]{2,}/.test(w.word)) run.push(w);
        else run = [];
        if (run.length > best.length) best = run.slice();
      }
      while (best.length && !strong(best[0])) best.shift();
      while (best.length && !strong(best.at(-1))) best.pop();
      if (best[0] !== words[0] && best.at(-1) !== words.at(-1)) continue;
      if (best.length >= 2 && best.filter(strong).length >= Math.ceil(best.length * .65)) {
        out.push(best.map(w=>w.word).join(" ").replace(/(\p{Ll})’(?=\p{Ll}{5,}\b)/gu, "$1 "));
      }
    }
    return {text:out.join("\n"), omitted};
  }

  const imageFile = f => /\.(png|jpe?g|webp)$/i.test(f.name) || /^image\/(png|jpeg|webp)$/i.test(f.type);
  const review = "Image text added. Check handwriting, numbers and equations in your notes.";
  const unavailable = "Scanner unavailable. Check your connection and retry.";
  const unclear = "No readable text found. Try a clearer, upright photo or crop closer to the text.";

  function scanner() {
    let worker;
    return {
      async read(canvas) {
        if (!worker) {
          const {default:ocr} = await timed(import(cdn+"tesseract.js@7.0.0/dist/tesseract.esm.min.js"));
          const starting = ocr.createWorker("eng",1,{
            workerPath:new URL("/notes-worker.js?v=1",location.origin).href,
            workerBlobURL:false, errorHandler:()=>{}
          });
          try { worker = await timed(starting); }
          catch (e) { starting.then(w=>w.terminate()).catch(()=>{}); throw e; }
        }
        // Sparse text mode also reads labels scattered around a diagram.
        const run = async mode => {
          const {data} = await timed(worker.recognize(canvas,{tessedit_pageseg_mode:mode},{tsv:true,text:false}));
          return scanDraft(data.tsv);
        };
        const draft = await run("3");
        if (draft.text.length >= 80 && !draft.omitted) return draft.text;
        const sparse = await run("11");
        return sparse.text.length > draft.text.length ? sparse.text : draft.text;
      },
      async close() { await worker?.terminate().catch(()=>{}); }
    };
  }

  // Keep one lazy OCR worker per import. Cache only exact matches in this batch.
  function batchReader() {
    let engine = scanner();
    const scans = new Map();
    return {
      async read(canvas, cache = false) {
        let key;
        if (cache && globalThis.crypto?.subtle) {
          try {
            const {width:w,height:h} = canvas;
            const pixels = canvas.getContext("2d").getImageData(0,0,w,h).data;
            const digest = await crypto.subtle.digest("SHA-256", pixels);
            key = w + "x" + h + ":" + new Uint8Array(digest).join(".");
            if (scans.has(key)) return scans.get(key);
          } catch { /* A cache miss must not prevent a scan. */ }
        }
        try {
          const result = await engine.read(canvas);
          if (key && scans.size < 60) scans.set(key,result);
          return result;
        } catch (error) {
          await engine.close();
          engine = scanner();
          throw error;
        }
      },
      close() { scans.clear(); return engine.close(); }
    };
  }

  async function readImage(file,report,previews,active,reader) {
    report("Scanning " + file.name + " on this device…");
    const canvas = document.createElement("canvas");
    try {
      const image = await createImageBitmap(file).catch(()=>{throw Error("Cannot open image. Save as PNG or JPEG and retry.");});
      try {
        const side = Math.max(image.width,image.height);
        const scale = Math.min(3,2600/side);
        canvas.width = Math.max(1,Math.round(image.width*scale));
        canvas.height = Math.max(1,Math.round(image.height*scale));
        const ctx = canvas.getContext("2d",{alpha:false});
        ctx.fillStyle = "white";
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
      } finally { image.close(); }
      if (!active()) throw Error("Import stopped.");
      const text = await reader.read(canvas).catch(()=>{throw Error(unavailable);});
      if (!text) throw Error(unclear);
      const records = [];
      if (previews) {
        const thumb = document.createElement("canvas");
        const scale = Math.min(1,800/Math.max(canvas.width,canvas.height));
        thumb.width = Math.ceil(canvas.width*scale);
        thumb.height = Math.ceil(canvas.height*scale);
        thumb.getContext("2d").drawImage(canvas,0,0,thumb.width,thumb.height);
        records.push({fileName:file.name,pageNum:1,text,imageUrl:thumb.toDataURL("image/jpeg",.7)});
      }
      return {text,records,info:[review]};
    } finally { canvas.width = 0; }
  }

  function mergeText(native,scan) {
    const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
    const original = " "+norm(native)+" ";
    const extra = scan.split("\n").filter(line=>!original.includes(" "+norm(line)+" "));
    return [native,...extra].filter(Boolean).join("\n");
  }

  async function readPdf(file, report, previews, active, room, reader, fast) {
    const {pdf,OPS} = await openPdf(file);
    const images = new Set(Object.entries(OPS).filter(([k])=>/^paint(?:Inline)?Image/.test(k)).map(([,v])=>v));
    const glyphs = new Set([OPS.showText,OPS.showSpacedText,OPS.nextLineShowText,OPS.nextLineSetSpacingShowText]);
    const failed = [], empty = [];
    let unavailableReader = false, scanned = 0, length = 0;
    const records = [], skipped = [], chunks = [];
    try {
      if (pdf.numPages > 60) throw Error("Split the PDF into files of 60 pages or fewer.");
      for (let p = 1; p <= pdf.numPages && active() && length < room; p++) {
        const step = p + " of " + pdf.numPages;
        report("Reading page " + step + "…");
        let page, text = "", imageUrl = "";
        try {
          page = await pdf.getPage(p);
          const [content,ops] = await Promise.all([
            page.getTextContent().catch(()=>null),
            fast ? null : timed(page.getOperatorList()).catch(()=>null)
          ]);
          text = (content?.items || []).map(i=>i.str ? i.str + (i.hasEOL ? "\n" : " ") : "")
            .join("").replace(/[ \t]+/g," ").trim();
          const broken = text.includes("\uFFFD");
          const hasImages = !fast && (!ops || ops.fnArray.some(op=>images.has(op)));
          if (unavailableReader && (hasImages || broken || !text)) failed.push(p);
          else if (hasImages || broken || !text) {
            report("Scanning images on page " + step + " on this device…");
            let canvas;
            try {
              if (!active()) return;
              // Omit native glyphs during OCR so selectable prose stays intact.
              const filter = ops && text && !broken ? i=>!glyphs.has(ops.fnArray[i]) : undefined;
              canvas = await draw(page,2600,filter);
              const scan = await reader.read(canvas,!!filter).catch(error=>{ unavailableReader = true; throw error; });
              if (scan) {
                const merged = mergeText(broken ? text.split("\n").filter(line=>!line.includes("\uFFFD")).join("\n") : text,scan);
                if (merged !== text) scanned++;
                text = merged;
              } else if (hasImages) empty.push(p);
            } catch {
              failed.push(p);

            } finally { if (canvas) canvas.width = 0; }
          }
          if (previews && p <= 12) {
            const thumb = await draw(page, 800);
            imageUrl = thumb.toDataURL("image/jpeg",.7);
            thumb.width = 0;
          }
        } catch { /* Keep readable text even if an image or preview fails. */ }
        finally { page?.cleanup(); }
        if (!text) { skipped.push(p); continue; }
        chunks.push(text);
        length += text.length + (chunks.length > 1 ? 2 : 0);
        if (previews) records.push({fileName:file.name,pageNum:p,text,imageUrl});
      }
      if (!chunks.length) throw Error(failed.length ? unavailable : unclear);
      const info = [];
      if (scanned) info.push(review);
      if (skipped.length) info.push("Skipped pages " + skipped.join(", ") + ".");
      if (failed.length) info.push("Image scan failed on pages "+failed.join(", ")+". Retry to include them.");
      if (empty.length) info.push("No image text detected on pages "+empty.join(", ")+".");
      if (chunks.length + skipped.length < pdf.numPages) info.push("Stopped at the notes limit.");
      return {text:chunks.join("\n\n"), records, info};
    } finally {
      await pdf.destroy().catch(()=>{});
    }
  }

  const fileLimit = tier => ["plus","pro","unlimited"].includes(tier) ? 25 : 5;
  const upgrade = "Upgrade to Plus or Pro for up to 25 attachments.";
  function updateHint(hint) {
    const tier = window.knoviVerifiedTier?.();
    hint.textContent = "PDF, PNG, JPG, WebP, TXT, MD or CSV · " +
      (tier ? fileLimit(tier) + " files" : "5 files on Free, 25 on paid plans") +
      (hint.dataset.scope === "plan" ? " per plan" : " per batch") +
      " · 10 MB each · " + maxMB + " MB total. Paste screenshots into notes or upload files. Printed English text is scanned on your device.";
  }
  window.addEventListener("knovi-credit-updated", () =>
    document.querySelectorAll(".knovi-file-limit").forEach(updateHint));
  window.knoviNotes = field => {
    if (!field) return;
    const quiz = field.id === "notes-input", plan = field.id === "plan-notes-input";
    const el = tag => document.createElement(tag);
    const zone = quiz ? document.getElementById("drop-zone") : plan ? document.getElementById("plan-drop-zone") : el("div");
    // Keep the picker outside the textarea label: nested labels can forward unrelated clicks.
    if (!quiz && !plan) (field.closest("label") || field).before(zone);
    zone.classList.add("drop-zone","note-import");
    const label = zone.querySelector("label") || el("label");
    const input = zone.querySelector("input") || el("input");
    const status = zone.querySelector("#plan-file-status, #file-badge") || el("p");
    const hint = el("p");
    input.type = "file";
    input.id ||= "import-notes-" + ++serial;
    input.multiple = true;
    input.accept = ".pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp";
    label.htmlFor = input.id;
    label.textContent = "Drop files here or choose files";
    hint.className = "credit-muted knovi-file-limit";
    hint.dataset.scope = plan ? "plan" : "batch";
    updateHint(hint);
    status.classList.remove("hidden");
    status.setAttribute("role","status");
    zone.prepend(label,hint,input);
    if (!status.parentNode) zone.append(status);
    const speed = el("button");
    speed.type = "button";
    speed.className = "secondary-btn small-btn";
    let fast = false;
    function showMode() {
      speed.setAttribute("aria-pressed",String(fast));
      speed.textContent = fast ? "Fast PDF mode · On" : "Fast PDF mode · Off";
      modeHint.textContent = fast
        ? "Skips images on pages with selectable text. Scanned pages still use image recognition."
        : "Turn on for faster slide imports when all important text is selectable.";
    }
    const modeHint = el("p");
    modeHint.className = "credit-muted";
    speed.onclick = () => { fast = !fast; showMode(); };
    showMode();
    zone.append(speed,modeHint);
    const stop = el("button");
    stop.type = "button"; stop.className = "secondary-btn";
    stop.textContent = "Stop import"; stop.hidden = true;
    zone.append(stop);
    stop.onclick = () => { version++; stop.hidden = true; status.textContent = "Import stopped. Previously added notes were kept."; };
    let busy = false, version = 0, count = 0, bytes = 0;
    field.addEventListener("knovi-clear",()=>{version++; stop.hidden = true; count = bytes = 0; status.textContent = "";});
    async function add(files) {
      if (!files.length || busy || !account || account !== window.estudiosoAccount()) return;
      const key = version;
      const active = () => key === version && field.isConnected && account === window.estudiosoAccount();
      const report = msg => { if (active()) status.textContent = msg; };
      const tier = window.knoviVerifiedTier?.();
      const maxFiles = fileLimit(tier);
      const slots = Math.max(0, maxFiles - count);
      updateHint(hint);
      if (files.length > slots && tier === "free")
        return report("Free allows 5 attachments " + (plan ? "per plan. " : "per batch. ") + upgrade);
      if (files.length > slots && !tier)
        return report("Up to 5 attachments while membership is unverified. Refresh your balance on Overview and try again.");
      if (files.length > slots)
        return report("You selected " + files.length + " files. " + (slots ? "Choose up to " + slots + (plan ? " more for this plan." : " per batch.") : "Clear attachments to start a new set of " + maxFiles + "."));
      if (files.reduce((n,f)=>n+f.size,bytes)>maxMB*mb)
        return report("Files exceed " + maxMB + " MB " + (plan ? "per plan. Choose smaller files or clear attachments." : "per batch. Try smaller batches."));
      const limit = plan ? 250000 : field.maxLength > 0 ? field.maxLength : 24000;
      const messages = [], added = [];
      let position = 0;
      const reader = batchReader();
      busy = input.disabled = speed.disabled = true; stop.hidden = false;
      try {
        for (const file of files) {
          if (!active()) return;
          const remaining = () => limit - field.value.length - (field.value ? 2 : 0);
          if (remaining() <= 0) { messages.push("Notes full. Shorten your notes before adding more."); break; }
          report("Reading " + (++position) + " of " + files.length + " · " + file.name + "…");
          try {
            if (file.size > 10*mb) throw Error("File exceeds 10 MB.");
            if (!isPdf(file) && !imageFile(file) && !plain.test(file.name)) throw Error("Use PDF, PNG, JPG, WebP, TXT, MD or CSV.");
            const {text,records,info} = isPdf(file) ?
              await readPdf(file, report, plan, active, remaining(), reader, fast) :
              imageFile(file) ? await readImage(file, report, plan, active, reader) :
              {text:(await file.text()).trim(),records:[],info:[]};
            if (!active()) return;
            if (!text) throw Error("File is empty.");
            const room = remaining();
            if (room <= 0) throw Error("Notes full. Shorten them and retry.");
            const portion = text.slice(0,room).replace(/[\uD800-\uDBFF]$/,"");
            if (!portion) throw Error("No space left for this text.");
            field.value += (field.value ? "\n\n" : "") + portion;
            field.dispatchEvent(new Event("input",{bubbles:true}));
            if (plan) {
              count++; bytes += file.size;
              field.dispatchEvent(new CustomEvent("knovi-files",{detail:{files:[file],records}}));
            }
            if (quiz) {
              const topic = document.getElementById("topic-input");
              if (!topic.value.trim()) topic.value = file.name.replace(/\.[^.]+$/,"");
            }
            added.push(file.name);
            messages.push(...info);
            if (portion.length < text.length) messages.push("Only part of " + file.name + " fits the " + limit.toLocaleString() + " character limit.");
          } catch (e) { messages.push(file.name + " — " + e.message); }
        }
        if (added.length && (plan ? count : added.length) === 5 && window.knoviVerifiedTier?.() === "free")
          messages.push("Free attachment limit reached. " + upgrade);
        report([added.length ? "Added " + added.join(", ") + "." : "", ...new Set(messages)].join(" ").trim());
      } finally { await reader.close(); busy = input.disabled = speed.disabled = false; stop.hidden = true; }
    }
    field.addEventListener("paste",e=>{
      const files = Array.from(e.clipboardData?.files || []).filter(imageFile);
      if (!files.length || e.clipboardData.getData("text/plain")) return;
      e.preventDefault();
      if (busy) { status.textContent = "Wait for this import to finish, then paste again."; return; }
      void add(files);
    });
    input.addEventListener("change",()=>{const files = Array.from(input.files);input.value = "";void add(files);});
    for (const target of [field,zone]) {
      target.addEventListener("dragover",e=>{
        if (!Array.from(e.dataTransfer.types).includes("Files")) return;
        e.preventDefault();zone.classList.add("drag-over");
      });
      target.addEventListener("dragleave",()=>zone.classList.remove("drag-over"));
      target.addEventListener("drop",e=>{
        zone.classList.remove("drag-over");
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        if (busy) { status.textContent = "Wait for this import to finish, then drop your files again."; return; }
        void add(Array.from(e.dataTransfer.files));
      });
    }
  };
})();
