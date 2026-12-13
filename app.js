let questions = [];
let currentIndex = 0;
let score = 0;
let missedQuestions = [];
let pdfjsPromise = null;
let attachedPdfImages = [];
let attachedPdfName = "";

// Block browser file-open behavior in the capture phase so dropped files never open a new tab
function preventDefaultFileOpen(e) {
  e.preventDefault();
}

window.addEventListener("dragover", preventDefaultFileOpen, { capture: true });
window.addEventListener("drop", preventDefaultFileOpen, { capture: true });
document.addEventListener("dragover", preventDefaultFileOpen, { capture: true });
document.addEventListener("drop", preventDefaultFileOpen, { capture: true });

// Screens
const inputScreen = document.getElementById("input-screen");
const quizScreen = document.getElementById("quiz-screen");
const resultsScreen = document.getElementById("results-screen");

// Inputs & Controls
const titleInput = document.getElementById("quiz-title-input");
const countSelect = document.getElementById("question-count-select");
const typeSelect = document.getElementById("question-type-select");
const difficultySelect = document.getElementById("difficulty-select");
const notesFileInput = document.getElementById("notes-file-input");
const dropZone = document.getElementById("drop-zone");
const notesInput = document.getElementById("notes-input");
const attachedFileInfo = document.getElementById("attached-file-info");
const pdfPreviews = document.getElementById("pdf-previews");
const generateBtn = document.getElementById("generate-btn");
const statusMsg = document.getElementById("status-msg");
const missedBtn = document.getElementById("missed-btn");

// Load saved decks on page load
window.addEventListener("DOMContentLoaded", () => {
  renderSavedDecks();
});

function renderAttachedPdfUi(fileName, images) {
  if (attachedFileInfo) {
    if (fileName && images.length > 0) {
      attachedFileInfo.textContent = `Visual PDF attached: "${fileName}" (${images.length} page image(s) sent to vision model)`;
      attachedFileInfo.classList.remove("hidden");
    } else {
      attachedFileInfo.textContent = "";
      attachedFileInfo.classList.add("hidden");
    }
  }

  if (pdfPreviews) {
    pdfPreviews.innerHTML = "";
    if (images.length > 0) {
      images.forEach((src, idx) => {
        const img = document.createElement("img");
        img.src = src;
        img.alt = `PDF Page ${idx + 1} preview`;
        img.className = "pdf-preview-thumb";
        pdfPreviews.appendChild(img);
      });
      pdfPreviews.classList.remove("hidden");
    } else {
      pdfPreviews.classList.add("hidden");
    }
  }
}

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs").then((lib) => {
      lib.GlobalWorkerOptions.workerSrc =
        "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs";
      return lib;
    });
  }
  return pdfjsPromise;
}

// Extract text from PDF pages and render compact page images to stay within token limits
async function parsePdfWithVision(file) {
  const pdfjsLib = await getPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pageTexts = [];
  const pageImages = [];
  const maxVisionPages = Math.min(pdf.numPages, 2);

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    statusMsg.style.color = "#2563eb";
    statusMsg.textContent = `Reading PDF page ${pageNum} of ${pdf.numPages}...`;

    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const pageStr = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (pageStr) {
      pageTexts.push(`--- Page ${pageNum} ---\n${pageStr}`);
    }

    if (pageNum <= maxVisionPages) {
      const viewport = page.getViewport({ scale: 0.85 });
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);

      await page.render({ canvasContext: context, viewport }).promise;
      pageImages.push(canvas.toDataURL("image/jpeg", 0.6));
    }
  }

  return {
    text: pageTexts.join("\n\n"),
    images: pageImages,
    totalPages: pdf.numPages
  };
}

// File & drag-and-drop ingestion for PDF and text notes
async function loadNotesFromFile(file) {
  if (!file) return;

  try {
    const fileNameLower = file.name.toLowerCase();
    const isPdf = file.type === "application/pdf" || fileNameLower.endsWith(".pdf");

    if (isPdf) {
      const { text, images, totalPages } = await parsePdfWithVision(file);
      attachedPdfImages = images;
      attachedPdfName = file.name;
      renderAttachedPdfUi(file.name, images);

      notesInput.value =
        text ||
        `PDF "${file.name}" (${totalPages} page(s)) attached for visual/graph concept analysis.`;

      if (!titleInput.value.trim()) {
        titleInput.value = file.name.replace(/\.[^/.]+$/, "");
      }

      statusMsg.style.color = "#2563eb";
      const pageNote =
        totalPages > images.length
          ? ` (first ${images.length} of ${totalPages} pages captured as images)`
          : "";
      statusMsg.textContent = `Loaded "${file.name}"${pageNote}.`;
      return;
    }

    attachedPdfImages = [];
    attachedPdfName = "";
    renderAttachedPdfUi("", []);

    const text = await file.text();
    if (!text.trim()) {
      statusMsg.style.color = "#dc2626";
      statusMsg.textContent = "That file looks empty. You can still type or paste notes in Class Notes.";
      return;
    }

    notesInput.value = text;

    if (!titleInput.value.trim()) {
      titleInput.value = file.name.replace(/\.[^/.]+$/, "");
    }

    statusMsg.style.color = "#2563eb";
    statusMsg.textContent = `Loaded "${file.name}" into Class Notes.`;
  } catch (err) {
    statusMsg.style.color = "#dc2626";
    statusMsg.textContent = "Could not read that file. You can still type or paste notes in Class Notes.";
    console.error(err);
  }
}

if (notesFileInput) {
  notesFileInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    await loadNotesFromFile(file);
  });
}

function wireDropTarget(targetEl) {
  if (!targetEl) return;

  ["dragenter", "dragover"].forEach((eventName) => {
    targetEl.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = "copy";
      }
      dropZone?.classList.add("drag-over");
    });
  });

  ["dragleave"].forEach((eventName) => {
    targetEl.addEventListener(eventName, (e) => {
      if (targetEl === dropZone && e.relatedTarget && dropZone.contains(e.relatedTarget)) {
        return;
      }
      dropZone?.classList.remove("drag-over");
    });
  });

  targetEl.addEventListener("drop", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropZone?.classList.remove("drag-over");

    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      await loadNotesFromFile(files[0]);
    } else {
      statusMsg.style.color = "#dc2626";
      statusMsg.textContent = "No file detected on drop—try dragging directly from your computer/Downloads or use Choose Notes File.";
    }
  });
}

wireDropTarget(dropZone);
wireDropTarget(notesInput);

// Generate new quiz via /api/quiz serverless route
generateBtn.addEventListener("click", async () => {
  const title = titleInput.value.trim() || `Study Quiz (${new Date().toLocaleDateString()})`;
  const questionCount = Number(countSelect.value) || 5;
  const questionType = typeSelect.value;
  const difficulty = difficultySelect ? difficultySelect.value : "medium";
  const notes = notesInput.value.trim();

  if (!notes && attachedPdfImages.length === 0) {
    statusMsg.style.color = "#dc2626";
    statusMsg.textContent = "Please type/paste some class notes or load a file first.";
    return;
  }

  generateBtn.disabled = true;
  statusMsg.style.color = "#2563eb";
  statusMsg.textContent = `Generating ${questionCount} concept-based ${difficulty} questions...`;

  try {
    const generated = await fetchQuizFromAI(
      notes,
      questionCount,
      questionType,
      difficulty,
      attachedPdfImages
    );
    saveDeck(title, generated, difficulty);
    renderSavedDecks();
    startQuiz(generated);
  } catch (err) {
    statusMsg.style.color = "#dc2626";
    statusMsg.textContent = err.message || "Error generating quiz. Check Console.";
    console.error(err);
  } finally {
    generateBtn.disabled = false;
  }
});

function startQuiz(quizQuestions) {
  questions = quizQuestions;
  currentIndex = 0;
  score = 0;
  missedQuestions = [];
  statusMsg.textContent = "";
  inputScreen.classList.add("hidden");
  resultsScreen.classList.add("hidden");
  quizScreen.classList.remove("hidden");
  renderQuestion();
}

function renderQuestion() {
  const q = questions[currentIndex];
  document.getElementById("progress").textContent = `Question ${currentIndex + 1} of ${questions.length}`;
  document.getElementById("live-score").textContent = `Score: ${score}`;
  document.getElementById("question-text").textContent = q.question;

  const optionsList = document.getElementById("options-list");
  const feedbackBox = document.getElementById("feedback-box");
  const nextBtn = document.getElementById("next-btn");

  optionsList.innerHTML = "";
  feedbackBox.classList.add("hidden");
  nextBtn.classList.add("hidden");

  q.options.forEach((optionText) => {
    const btn = document.createElement("button");
    btn.textContent = optionText;
    btn.className = "option-btn";
    btn.onclick = () => handleAnswer(btn, optionText, q);
    optionsList.appendChild(btn);
  });
}

function handleAnswer(selectedBtn, selectedText, questionObj) {
  const allButtons = document.querySelectorAll(".option-btn");
  allButtons.forEach((b) => (b.disabled = true));

  if (selectedText === questionObj.answer) {
    selectedBtn.classList.add("correct");
    score++;
    document.getElementById("live-score").textContent = `Score: ${score}`;
  } else {
    selectedBtn.classList.add("wrong");
    missedQuestions.push(questionObj);
    allButtons.forEach((b) => {
      if (b.textContent === questionObj.answer) {
        b.classList.add("correct");
      }
    });
  }

  const feedbackBox = document.getElementById("feedback-box");
  feedbackBox.textContent = questionObj.explanation;
  feedbackBox.classList.remove("hidden");

  const nextBtn = document.getElementById("next-btn");
  nextBtn.textContent = currentIndex + 1 < questions.length ? "Next Question" : "See Results";
  nextBtn.classList.remove("hidden");
}

document.getElementById("next-btn").addEventListener("click", () => {
  currentIndex++;
  if (currentIndex < questions.length) {
    renderQuestion();
  } else {
    showResults();
  }
});

function showResults() {
  quizScreen.classList.add("hidden");
  resultsScreen.classList.remove("hidden");
  const percent = Math.round((score / questions.length) * 100);
  document.getElementById("final-score-text").textContent =
    `You scored ${score} out of ${questions.length} (${percent}%)`;

  if (missedQuestions.length > 0) {
    missedBtn.textContent = `Practice Missed Questions (${missedQuestions.length})`;
    missedBtn.classList.remove("hidden");
  } else {
    missedBtn.classList.add("hidden");
  }
}

missedBtn.addEventListener("click", () => {
  startQuiz([...missedQuestions]);
});

document.getElementById("retry-btn").addEventListener("click", () => {
  startQuiz(questions);
});

document.getElementById("home-btn").addEventListener("click", () => {
  resultsScreen.classList.add("hidden");
  inputScreen.classList.remove("hidden");
});

// LocalStorage Deck Management
function saveDeck(title, quizQuestions, difficulty = "medium") {
  const decks = JSON.parse(localStorage.getItem("saved_decks") || "[]");
  decks.unshift({ id: Date.now(), title, difficulty, questions: quizQuestions });
  localStorage.setItem("saved_decks", JSON.stringify(decks));
}

function renderSavedDecks() {
  const decks = JSON.parse(localStorage.getItem("saved_decks") || "[]");
  const section = document.getElementById("saved-section");
  const list = document.getElementById("saved-list");

  if (decks.length === 0) {
    section.classList.add("hidden");
    return;
  }

  section.classList.remove("hidden");
  list.innerHTML = "";

  decks.forEach((deck) => {
    const row = document.createElement("div");
    row.className = "saved-item";

    const levelLabel = deck.difficulty ? deck.difficulty.toUpperCase() : "MEDIUM";
    const nameSpan = document.createElement("span");
    nameSpan.textContent = `${deck.title} · ${levelLabel} (${deck.questions.length} Qs)`;

    const actions = document.createElement("div");

    const playBtn = document.createElement("button");
    playBtn.textContent = "Study";
    playBtn.onclick = () => startQuiz(deck.questions);

    const delBtn = document.createElement("button");
    delBtn.textContent = "Delete";
    delBtn.className = "delete-btn";
    delBtn.onclick = () => {
      const updated = decks.filter((d) => d.id !== deck.id);
      localStorage.setItem("saved_decks", JSON.stringify(updated));
      renderSavedDecks();
    };

    actions.appendChild(playBtn);
    actions.appendChild(delBtn);
    row.appendChild(nameSpan);
    row.appendChild(actions);
    list.appendChild(row);
  });
}

// Serverless /api/quiz call (concept-driven; uses qwen/qwen3.8-27b when page images are attached)
async function fetchQuizFromAI(
  notes,
  questionCount,
  questionType,
  difficulty = "medium",
  pageImages = []
) {
  let typeInstruction = 'Each item must have 4 options in "options".';
  if (questionType === "true-false") {
    typeInstruction = 'Make every question True/False with "options": ["True", "False"].';
  } else if (questionType === "mixed") {
    typeInstruction = 'Mix 4-option multiple-choice questions and True/False questions (["True", "False"]).';
  }

  const difficultyRules = {
    easy: "DIFFICULTY - EASY: Test core conceptual definitions and what a concept means in plain terms without relying on tricky wording.",
    medium: "DIFFICULTY - MEDIUM: Test conceptual understanding, relationships between properties (such as period, amplitude, frequency, or cycle repetition), and why a rule holds or breaks.",
    hard: "DIFFICULTY - HARD: Test deeper conceptual reasoning, new scenarios/examples, and common misconceptions—explaining why wrong options are conceptually flawed."
  };

  const difficultyInstruction = difficultyRules[difficulty] || difficultyRules.medium;
  const hasImages = Array.isArray(pageImages) && pageImages.length > 0;
  const trimmedNotes = hasImages ? notes.slice(0, 2200) : notes.slice(0, 12000);
  const visualInstruction = hasImages
    ? "Use the attached PDF page images and notes to extract the underlying mathematical/scientific concepts and visual patterns, and write original concept-checking questions rather than copying worksheet prompts or answer-key solutions verbatim. Include how the visual concept applies in the explanation."
    : "Write original concept-checking questions that test understanding of the underlying ideas and principles rather than copying phrases word-for-word from the notes.";

  const promptText = `Create ${questionCount} original concept-based study questions grounded in the ideas from these notes${hasImages ? " and attached PDF page images" : ""}.
Do NOT simply copy worksheet questions or read off answer-key values; test conceptual understanding, reasoning, definitions, and how concepts apply to new situations.
${difficultyInstruction}
${typeInstruction}
${visualInstruction}
Return ONLY a JSON object with this exact shape:
{
  "questions": [
    {
      "question": "Question text?",
      "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
      "answer": "Option 1",
      "explanation": "Short conceptual explanation of why it is right and why key distractors are not."
    }
  ]
}
Make sure "answer" matches one of the strings in "options" word for word.

Source Material:
${trimmedNotes}`;

  const messageContent = hasImages
    ? [
        { type: "text", text: promptText },
        ...pageImages.slice(0, 2).map((dataUrl) => ({
          type: "image_url",
          image_url: { url: dataUrl }
        }))
      ]
    : promptText;

  const modelId = hasImages ? "qwen/qwen3.8-27b" : "openai/gpt-oss-120b";

  const response = await fetch("/api/quiz", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: modelId,
      messages: [{ role: "user", content: messageContent }],
      response_format: { type: "json_object" },
      temperature: 0.55
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Quiz API error (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const contentText = data.choices?.[0]?.message?.content;
  const parsed = JSON.parse(contentText);

  if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new Error("Model did not return a valid questions list.");
  }

  return parsed.questions;
}