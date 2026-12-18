(() => {
  "use strict";
  const mb = 1024 * 1024;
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
        return await timed(task.promise);
      } catch (e) {
        await task?.destroy().catch(()=>{});
        if (e.name === "PasswordException") throw Error("Unlock this PDF and save a copy first.");
        if (e.name === "InvalidPDFException") throw Error("Invalid PDF. Export a new PDF and try again.");
      }
    }
    throw Error("PDF reader unavailable. Check your connection or try exporting as text.");
  }

  async function draw(page, maxSide) {
    const base = page.getViewport({scale:1});
    const viewport = page.getViewport({scale:maxSide / Math.max(base.width,base.height)});
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await timed(page.render({canvasContext:canvas.getContext("2d"),viewport}).promise);
    return canvas;
  }

  async function readPdf(file, report, previews, active, room) {
    const pdf = await openPdf(file);
    let worker, ocrFailed = false, scanned = 0, length = 0;
    const records = [], skipped = [], chunks = [];
    try {
      if (pdf.numPages > 60) throw Error("Split the PDF into files of 60 pages or fewer.");
      for (let p = 1; p <= pdf.numPages && active() && length < room; p++) {
        const step = p + " of " + pdf.numPages;
        report("Reading page " + step + "…");
        let page, text = "", imageUrl = "";
        try {
          page = await pdf.getPage(p);
          const content = await page.getTextContent().catch(()=>null);
          text = (content?.items || []).map(i=>i.str ? i.str + (i.hasEOL ? "\n" : " ") : "")
            .join("").replace(/[ \t]+/g," ").trim();
          // Some scans have only a selectable page number or a broken text layer.
          if (!ocrFailed && (text.replace(/[^\p{L}\p{N}]/gu,"").length < 12 || text.includes("\uFFFD"))) {
            report("Reading scan " + step + " on this device…");
            const canvas = await draw(page, 2100);
            try {
              if (!worker) {
                const {default:ocr} = await import(cdn+"tesseract.js@7.0.0/dist/tesseract.esm.min.js");
                const starting = ocr.createWorker("eng",1,{errorHandler:()=>{}});
                try { worker = await timed(starting); }
                catch (e) { starting.then(w=>w.terminate()).catch(()=>{}); throw e; }
              }
              const {data} = await timed(worker.recognize(canvas));
              if (data.text.trim() && (data.text.trim().length > text.length || text.includes("\uFFFD"))) {
                text = data.text.trim();
                scanned++;
              }
            } catch { ocrFailed = true; }
            finally { canvas.width = 0; }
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
      if (!chunks.length) throw Error(ocrFailed ? "Scan reader unavailable. Reconnect and retry, or paste the text." : "No readable text. Try a clearer scan or paste the text.");
      const info = [];
      if (scanned) info.push("Check the recognized text for mistakes.");
      if (skipped.length) info.push("Unreadable pages " + skipped.join(", ") + ".");
      if (ocrFailed) info.push("Scan recognition unavailable. Check for missing text.");
      if (chunks.length + skipped.length < pdf.numPages) info.push("Stopped at the notes limit.");
      return {text:chunks.join("\n\n"), records, info};
    } finally {
      await worker?.terminate().catch(()=>{});
      await pdf.destroy().catch(()=>{});
    }
  }

  window.knoviNotes = field => {
    if (!field) return;
    const quiz = field.id === "notes-input", plan = field.id === "plan-notes-input";
    const el = tag => document.createElement(tag);
    const zone = quiz ? document.getElementById("drop-zone") : plan ? document.getElementById("plan-drop-zone") : el("div");
    if (!quiz && !plan) field.before(zone);
    zone.classList.add("drop-zone","note-import");
    const label = zone.querySelector("label") || el("label");
    const input = zone.querySelector("input") || el("input");
    const status = zone.querySelector("#plan-file-status, #file-badge") || el("p");
    const hint = el("p");
    input.type = "file";
    input.id ||= "import-notes-" + ++serial;
    input.multiple = true;
    input.accept = ".pdf,.txt,.md,.csv,application/pdf";
    label.htmlFor = input.id;
    label.textContent = "Drop notes here or choose files";
    hint.className = "credit-muted";
    hint.textContent = "PDF, TXT, MD or CSV · Up to 5 files, 10 MB each · English scan recognition";
    status.classList.remove("hidden");
    status.setAttribute("role","status");
    zone.prepend(label,hint,input);
    if (!status.parentNode) zone.append(status);
    let busy = false, version = 0, count = 0, bytes = 0;
    field.addEventListener("knovi-clear",()=>{version++; count = bytes = 0; status.textContent = "";});
    async function add(files) {
      if (!files.length || busy || !account || account !== window.estudiosoAccount()) return;
      const key = version;
      const active = () => key === version && field.isConnected && account === window.estudiosoAccount();
      const report = msg => { if (active()) status.textContent = msg; };
      if (files.length + count > 5 || files.reduce((n,f)=>n+f.size,bytes)>25*mb)
        return report("Choose up to 5 files totaling 25 MB or less." + (plan ? " Clear attachments to start over." : ""));
      const limit = plan ? 250000 : field.maxLength > 0 ? field.maxLength : 24000;
      const messages = [], added = [];
      busy = input.disabled = true;
      try {
        for (const file of files) {
          if (!active()) return;
          const remaining = () => limit - field.value.length - (field.value ? 2 : 0);
          if (remaining() <= 0) { messages.push("Notes full. Shorten your notes before adding more."); break; }
          report("Reading " + file.name + "…");
          try {
            if (file.size > 10*mb) throw Error("File exceeds 10 MB.");
            if (!isPdf(file) && !plain.test(file.name)) throw Error("Use PDF, TXT, MD or CSV.");
            const {text,records,info} = isPdf(file) ?
              await readPdf(file, report, plan, active, remaining()) :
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
        report([added.length ? "Added " + added.join(", ") + "." : "", ...messages].join(" ").trim());
      } finally { busy = input.disabled = false; }
    }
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
