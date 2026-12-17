# AI credits — implementation candidate (not live)

See [launch-readiness.md](launch-readiness.md) for the latest release gates, hourly rate limiting, completion markers, and security/privacy hardening. Do not deploy the current branch directly to the live Lambda.

The credit feature branch contains the authenticated balance endpoint, structured quiz requests, atomic reservations and conditional refunds, dashboard and test changes. Do not merge or deploy this branch until the gates below are satisfied. The current live quiz generator uses the old request protocol.

## Policy

- Free 50, Plus 500, Pro 2000 per UTC calendar month; no rollover.
- Quizzes: 5 questions = 2 credits, 8 = 4, 10 = 5, 20 = 8. The UI currently offers 5, 8 and 10.
- AI flashcard decks: 4 credits for a requested 10, 15 or 20 cards. Saved deck study, shuffle and review are free. AI note summaries: 4 credits per concise or detailed study guide. Saved guides, copying, and text export are free. AI Tutor: 2 credits per valid response (including a safe redirection); copying and reading previous messages are free. Practice exam generation: 10 credits for 20 or 30 questions; saved retakes, grading and review are free. Advanced AI study plan: 6 credits; basic study plans, task completion, copying and reopening are free. Saved quizzes and retakes are free.
- Charge for the requested quiz size, even if the notes only support fewer questions. A generation with no valid questions, cards, study guide or tutor response is refunded. Flashcard decks may contain fewer cards than requested when notes are insufficient. Future feature prices are reference only.
- Tier is server-controlled; an absent ACCOUNT defaults to Free. A malformed tier or balance fails closed. There is no paid subscription or billing integration.

## Protocol and candidate DynamoDB schema

POST action=credit_status returns authenticated tier, monthly allowance, used, remaining, resetAt, quizCosts, flashcardCost, summaryCost, tutorCost, tutorAvailable, examCost and planCost. It does not call Groq or charge credits.
POST action=quiz requires notes, count, type, difficulty and a UUIDv4 requestId. The Lambda constructs its own prompt. Arbitrary legacy messages are rejected rather than becoming an unmetered bypass.

POST action=flashcards requires notes, count (10, 15 or 20), and a UUIDv4 requestId. The server charges the fixed four-credit cost, filters malformed or duplicate fronts and caps returned cards. Decks are saved under flashcards#<id> in EstudiosoUserData using the existing identity-scoped browser data access. Verify IAM isolation and allowed key prefixes before enabling cloud deck storage. Study progress is session-only. If saving fails, the current deck can be saved again without an AI charge.

POST action=summary requires notes (80–24,000 characters), detail (concise or detailed), and a UUIDv4 requestId. The fixed four-credit reservation shares existing replay protection and conditional refunds. The server requests source-grounded overview, sections, definitions and takeaways, validates output shape and size (not factual accuracy), and rejects unusable guides. Saved guides use summary#<id> in EstudiosoUserData; review IAM isolation and allowed prefixes before rollout. Copy, text export and save retries never call AI. Notes can be pasted or transferred from the quiz input.

POST action=tutor accepts a question (1–1,500 characters), optional notes (up to 12,000 characters), mode (explain, guide, example), up to three complete recent exchanges (alternating student/tutor; 1,500/3,000 characters per turn), and UUIDv4 requestId. The backend sets the academic and age-appropriate safety instructions in a separate system message and treats notes/history as untrusted data. Only bounded plain-text answers are accepted. A two-credit reservation uses the existing conditional refund and replay logic. The browser stores conversation history only in memory, with a maximum of 50 exchanges, and allows copying or clearing it without calling AI. The AI provider still receives the submitted context; review provider retention terms and publish an appropriate privacy notice before release.

**Tutor release gate:** TUTOR_ENABLED defaults to disabled and is not to be enabled publicly until an independent input/output safety moderation layer, age-appropriate safeguards, abuse/rate limits, adversarial tests (including prompt injection and dangerous/sensitive requests), and privacy review are in place. A system prompt and JSON shape validation alone do not guarantee safe or accurate content. Test with synthetic inputs in authorized isolated staging only. No production flag change is authorized by this document.

POST action=exam accepts notes (80–24,000 characters), count (20 or 30), type (Multiple Choice, True / False, Mixed), difficulty (Easy, Medium, Hard), and UUIDv4 requestId. A ten-credit reservation is refunded for an incomplete result, missing topic tags or a mixed-format result without both formats. The AI prompt requests representative coverage and distinct topic-tagged questions; factual correctness and coverage still require model evaluation. Exam question sets are stored under exam#<id> in EstudiosoUserData (verify allowed IAM prefixes and isolation). Attempts, scores and review flags remain in page memory. Optional wall-clock deadlines enforce time limits on interaction and submit when the browser resumes. Answers are withheld in the normal interface until submission, not secured against developer tools. Retakes are free and repeat the same questions. Objective grading awards one point per correct answer; unanswered questions count as incorrect. Topic breakdowns use AI-provided labels and are descriptive, not mastery estimates. No written-response grading or persistent attempt analytics yet.

Verify the existing estudioso-credits table uses userId (Cognito subject) and recordType as its key. Expected records are ACCOUNT.tier, BALANCE#YYYY-MM.used (integer), and REQUEST#<UUID> with month, cost and state. Do not overwrite or expose existing records. Verify existing account attributes and migration needs before activating this schema. No raw notes or tokens are stored in credit records.

The debit transaction checks the account tier, conditionally increments the current month's usage within the allowance, and inserts a unique request record. A duplicate request ID cannot reach Groq twice. No automatic client retry is performed. A new user-initiated generation has a new ID. Refunds for observed provider failures or invalid output are atomic and conditional on the original reservation, and return credits to the original month.

Limits: A hard Lambda timeout, ambiguous database write or client disconnect can leave a reservation outstanding. Successful generation with a lost response is not automatically refunded. There is no durable result replay or automated reconciliation yet. Establish an audited reconciliation/support procedure, bounded retry/rate limits and request-record retention before a public launch. Do not delete request records while their replay protection is needed.

## Deployment gates

1. Inspect the existing table schema and account/balance metadata with authorized AWS read-only access. Do not dump users' private records. Confirm any migration separately.
2. Review Lambda timeout relative to provider timeout, and test actual DynamoDB transaction conditions (including concurrent debits, tier changes, duplicates and repeated refunds) in isolated test data. The offline mocks do not establish AWS transaction behavior.
3. Request approval for narrowly scoped runtime permissions for the required operations on the exact credit table (GetItem, ConditionCheckItem, PutItem, UpdateItem as applicable to transactions). Browser Cognito roles must not be able to change credit or tier records. Keep all other AWS permissions restricted.
4. Run `python3 ops/prepare.py --node node` using Node 26. This now runs both test suites and packages index.mjs and credits.mjs. Update any pipeline package allowlist from one file to these exact two files before deployment.
5. Verify the frontend preview origin is authorized in Cognito and Lambda CORS. Verify production routing and any alternative Vercel /api/quiz route: no live unmetered generation endpoint may bypass limits. Preserve the working production app until an approved coordinated rollout.
6. Deploy and test the matching frontend/backend in an isolated or otherwise explicitly approved staging environment first. The old frontend and new backend are intentionally incompatible. Do not deploy one independently to the shared live Lambda. Plan coordinated release and rollback of both components, including schema compatibility.
7. Verify live balance, quiz debit, failed-generation refund, out-of-credit rejection, saved quiz retakes, flashcard and summary generation, tutor gated availability and follow-ups, practice exam generation, timeout, submission, grading and saved retakes, text export and cloud save/reopen/delete, cross-account isolation, monthly rollover and safe logs before enabling charging for users.

No AWS changes or rollout are authorized by this file. Automated tests are authored but have not been rerun in this chat after the integration changes. Live behavior remains unverified.


## Quality pass — pre-release

- Quiz difficulty rules now distinguish recall, application, and multi-step reasoning. The backend filters duplicate questions, case/whitespace-equivalent answer choices, ambiguous all/none choices, and empty explanations. The UI offers 20 questions and mixed formats; missed-question review shows the selected answer, correct answer, and explanation. These checks do not prove factual correctness.
- Detailed guides have a larger completion budget and prompts emphasizing relationships, processes, examples, formulas and qualifications. Flashcards emphasize one concept per card and include a jump to unmastered cards. The tutor has distinct teaching instructions for explain, guide, and example modes; its public release remains gated.
- The basic study planner is free and extractive, not an AI-generated six-credit plan. It retains bullet notes and formulas, uses daily source chunks for checkpoints, prepares rather than automatically sends a charged request, and uses calendar-day differences. It covers at most 21 days at a time. The stronger full-notes plan identity may reset progress from a previous version of the planner. The final day prepares cumulative notes; if the source exceeds the quiz input limit, users must select a subset before generating.
- Offline verification performed in a JavaScript isolate on fetched repository source: 18 credit assertions, 5 study planner assertions, 13 handler assertions with stubbed authentication/database/provider, followed by syntax, control-ID and plan regression checks. These are not the full Node test suite, live browser tests, model evaluations, or DynamoDB tests. Direct GitHub cloning from the execution container failed due to DNS/network restrictions.

## Required quality acceptance before launch

1. Run the full offline Node test suite and package verification. Test in desktop and mobile browsers with signed-in and expired sessions, slow network, empty notes, scanned PDFs, long inputs, credit exhaustion, failed save, and separate user accounts.
2. Evaluate actual model outputs with synthetic or permissioned notes from math, chemistry, biology, history and language classes. Include bullet-only notes, formulas, conflicting claims and incomplete notes. A human reviewer should check correct answers, distractor plausibility, difficulty, source fidelity, distinct flashcards, complete summary coverage and usefulness of tutor hints. Record failures and revise before launch; schema validation alone does not guarantee factual accuracy.
3. Confirm actual response sizes/latency, provider model limits, costs, and refund behavior. Test concurrent requests and staging database conditions; do not enable tutor publicly until the independent moderation and safety release gate is satisfied.
4. Verify the basic planner never silently spends credits, daily quiz notes match the day, and all balances match the server. Test long schedules, past dates, progress persistence and legacy progress migration.


## Free performance analytics

Completed quiz and exam attempts write aggregate results under result#<UTC ISO date>#<UUID> in EstudiosoUserData. No additional AI calls or credit deductions. Records include set and attempt IDs, title, type, difficulty, completion date, total/correct/unanswered counts and optional topic totals; no class notes, questions or individual answers. Verify identity-scoped IAM permissions for result# and cross-account isolation. Client-computed scores are for personal study, not official grades or tamper-proof assessments.

The dashboard loads up to 500 recent saved results, merges pending writes and filters by date, type and first recorded attempts/retakes. First recorded classifications derive from loaded history before date filtering, so deletion or truncation can change them. Weighted accuracy is total correct divided by total questions. The trend displays the latest 30 matching attempts. Topic priorities require at least five tagged questions across two selected attempts; AI labels may not correspond across subjects. No topics are invented for legacy quizzes. Missed-only practice is excluded. Individual answers and in-progress attempts stay in page memory; unsynced results can be retried while the page remains open.

23 targeted assertions on fetched source passed, including validation, filtering, weighted scoring, topic aggregation and completion hook inspection. JavaScript syntax and UI control checks passed. The permanent analytics Node tests are included in ops/prepare.py but full Node test execution remains pending. Verify save failures, retakes, deletion, pagination, browser sync, multi-device concurrency and IAM isolation in staging before release.


## Advanced AI study planner

POST action=study_plan accepts notes (80–24,000 characters), startDate and examDate (real ISO calendar dates, 1–21 days apart; start date within one UTC day of the server date), a daily time budget of 20/30/45/60/90 minutes, up to eight optional aggregate topic priority records and a UUIDv4 requestId. The six-credit charge uses the same atomic reservation and conditional refund mechanism as other features. The model is instructed to use source-grounded tasks, active recall, practice, spaced review and realistic time limits. The server assigns dates, requires every requested day and 2–4 tasks per day, requires at least one active task each day and recall or review on the final day, and rejects over-budget or incomplete plans with a refund. Validation does not prove pedagogical quality or factual accuracy.

The basic study planner remains separate and free. Performance personalization is opt-in; the browser sends only recent first-recorded aggregate topic scores meeting minimum sample requirements (five questions across two attempts), with exact normalized topic phrases present in the notes. No individual answers or unrelated topic scores are sent. The AI provider receives the notes and selected topic aggregates; review privacy disclosures before public release. Spaced repetition and prioritization are requested in the generation prompt but are not guaranteed by the validator.

Saved plans and self-reported task progress use aiplan#<UUID> records in EstudiosoUserData. Opening, copying, marking tasks and save retries are free; nothing automatically generates a quiz or other paid content. Same-page saves are serialized; simultaneous cross-device edits can overwrite progress and require staging verification. Failed saves remain retryable in page memory. Plans span the days before the exam, not the exam date, and are limited to 21 days.

19 targeted checks executed against fetched source passed: calendar arithmetic, invalid dates, daily limits, progress preservation, relevant performance context, mocked handler charging, replay rejection, refunds, insufficient credits and UI control references. JavaScript syntax checks passed. Additional Node regression tests are committed but the full Node test suite, actual AI evaluation, browser interaction and AWS integration remain pending. Verify the aiplan# prefix IAM isolation, concurrent saves, time budget adherence and failure handling in staging. No production changes made.


## Unified Study Planner workspace

The standard and personalized AI modes now share the Study Planner navigation tab, while keeping their existing separate saved data (plan#current and aiplan# records), pricing and task progress. Switching modes does not regenerate plans or copy draft inputs automatically. The standard-to-AI import is explicit.

Both modes prepare checkpoint quizzes through the same handoff, with confirmation before replacing existing quiz notes or leaving an active quiz. It only populates the quiz setup; the student must separately choose to generate the quiz at its displayed price. AI-plan checkpoint excerpts are selected from original source notes using the day's topic labels (all notes on the cumulative final day). Students can edit the excerpt, supply their own notes if no match exists, and select 5, 8 or 10 questions. Original notes are retained in page memory only, not added to cloud-saved AI plans; reopened plans require reattaching the original notes or entering checkpoint notes manually. This lexical matching is intentionally conservative and cannot guarantee complete topic coverage.

21 targeted isolated checks passed on the fetched source, including mode selection, navigation, source matching, existing-note protection and no automatic generation. JavaScript syntax passed. Added ops/planner-ui.test.mjs to the offline suite; full Node, browser, AWS and real AI testing remain pending. No production changes or data migration performed.


## Workspace UI overhaul

The development branch now uses Estudioso branding, an Overview dashboard, one global credit center, eight accessible navigation entries, quick-launch study tools, and a responsive light/dark/system theme. Existing tool IDs, account handlers, API requests, planner modes, and saved-data keys are preserved. The dashboard uses the existing account-scoped performance records (last 30 days, first recorded attempts; latest three recorded attempts shown separately), not fabricated metrics. Unavailable credits and unloaded history display placeholders. The tutor tile reflects the authenticated availability flag. Appearance preference is local to the browser and does not contain personal study data.

The redesigned stylesheet workspace.css is linked after existing feature styles. Ensure it is included in Amplify frontend artifacts and caching is refreshed. Mobile account controls remain visible; desktop sidebar can expand after collapsing. Signed-out users see a welcome screen with the original Cognito sign-in action, while the authenticated workspace remains hidden.

18 targeted source checks passed: JavaScript syntax, existing control references, navigation and dashboard links, centralized credit controls, theme/mobile CSS coverage, weighted dashboard metrics and evidence-based priorities. Added ops/workspace-ui.test.mjs to offline verification. These are source and pure-function checks, not a rendered browser or accessibility audit. Before deployment, test both themes at mobile/tablet/desktop sizes, keyboard navigation, focus, sign-in/sign-out and every tool's active/result/saved states. No production changes or AWS changes made.
