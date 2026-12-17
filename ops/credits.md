# AI credits — implementation candidate (not live)

The credit feature branch contains the authenticated balance endpoint, structured quiz requests, atomic reservations and conditional refunds, dashboard and test changes. Do not merge or deploy this branch until the gates below are satisfied. The current live quiz generator uses the old request protocol.

## Policy

- Free 50, Plus 500, Pro 2000 per UTC calendar month; no rollover.
- Quizzes: 5 questions = 2 credits, 8 = 4, 10 = 5, 20 = 8. The UI currently offers 5, 8 and 10.
- AI flashcard decks: 4 credits for a requested 10, 15 or 20 cards. Saved deck study, shuffle and review are free. AI note summaries: 4 credits per concise or detailed study guide. Saved guides, copying, and text export are free. AI Tutor: 2 credits per valid response (including a safe redirection); copying and reading previous messages are free. Future features: AI study plan 6, exam 10. Saved quizzes and retakes are free.
- Charge for the requested quiz size, even if the notes only support fewer questions. A generation with no valid questions, cards, study guide or tutor response is refunded. Flashcard decks may contain fewer cards than requested when notes are insufficient. Future feature prices are reference only.
- Tier is server-controlled; an absent ACCOUNT defaults to Free. A malformed tier or balance fails closed. There is no paid subscription or billing integration.

## Protocol and candidate DynamoDB schema

POST action=credit_status returns authenticated tier, monthly allowance, used, remaining, resetAt, quizCosts, flashcardCost, summaryCost, tutorCost and tutorAvailable. It does not call Groq or charge credits.
POST action=quiz requires notes, count, type, difficulty and a UUIDv4 requestId. The Lambda constructs its own prompt. Arbitrary legacy messages are rejected rather than becoming an unmetered bypass.

POST action=flashcards requires notes, count (10, 15 or 20), and a UUIDv4 requestId. The server charges the fixed four-credit cost, filters malformed or duplicate fronts and caps returned cards. Decks are saved under flashcards#<id> in EstudiosoUserData using the existing identity-scoped browser data access. Verify IAM isolation and allowed key prefixes before enabling cloud deck storage. Study progress is session-only. If saving fails, the current deck can be saved again without an AI charge.

POST action=summary requires notes (80–24,000 characters), detail (concise or detailed), and a UUIDv4 requestId. The fixed four-credit reservation shares existing replay protection and conditional refunds. The server requests source-grounded overview, sections, definitions and takeaways, validates output shape and size (not factual accuracy), and rejects unusable guides. Saved guides use summary#<id> in EstudiosoUserData; review IAM isolation and allowed prefixes before rollout. Copy, text export and save retries never call AI. Notes can be pasted or transferred from the quiz input.

POST action=tutor accepts a question (1–1,500 characters), optional notes (up to 12,000 characters), mode (explain, guide, example), up to three complete recent exchanges (alternating student/tutor; 1,500/3,000 characters per turn), and UUIDv4 requestId. The backend sets the academic and age-appropriate safety instructions in a separate system message and treats notes/history as untrusted data. Only bounded plain-text answers are accepted. A two-credit reservation uses the existing conditional refund and replay logic. The browser stores conversation history only in memory, with a maximum of 50 exchanges, and allows copying or clearing it without calling AI. The AI provider still receives the submitted context; review provider retention terms and publish an appropriate privacy notice before release.

**Tutor release gate:** TUTOR_ENABLED defaults to disabled and is not to be enabled publicly until an independent input/output safety moderation layer, age-appropriate safeguards, abuse/rate limits, adversarial tests (including prompt injection and dangerous/sensitive requests), and privacy review are in place. A system prompt and JSON shape validation alone do not guarantee safe or accurate content. Test with synthetic inputs in authorized isolated staging only. No production flag change is authorized by this document.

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
7. Verify live balance, quiz debit, failed-generation refund, out-of-credit rejection, saved quiz retakes, flashcard and summary generation, tutor gated availability and follow-ups, text export and cloud save/reopen/delete, cross-account isolation, monthly rollover and safe logs before enabling charging for users.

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
