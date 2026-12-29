// Keep the OCR worker on our origin and resolve its WebAssembly binary explicitly.
const coreBase = "https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0/";
importScripts(coreBase + "tesseract-core-lstm.js");
const loadCore = self.TesseractCore;
self.TesseractCore = options => loadCore({...options, locateFile: file => coreBase + file});
importScripts("https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js");
