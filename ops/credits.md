# AI credits — phase 1 (not active)

The working frontend and Lambda handler are intentionally unchanged. The new pure policy module is a candidate for integration, not a deployed credit system. Run `node --test backend/credits.test.mjs` offline.

## Policy
- Free 50, Plus 500, Pro 2000 per UTC calendar month; no rollover.
- Quizzes: 5 questions = 5 credits, 10 = 8, 20 = 15. The existing 8-question option provisionally costs 8; review before release.
- Future costs: flashcards 6, summary 6, AI study plan 10, tutor message 3, exam 20. Saved-material access and retakes are free.
- Tier comes from the server, never from client input. An absent account defaults to Free; an unknown/malformed tier fails closed. No self-service paid tier assignment or billing integration is included.

## Integration gates
1. Inspect existing estudioso-credits key schema and account/balance attributes without dumping user records. Candidate schema is userId/recordType, ACCOUNT.tier and BALANCE#YYYY-MM.used. Confirm any existing data and migration requirements. Keep usage records and account data intact.
2. Add strict structured quiz requests and construct prompts server-side; enforce count, allowed question types, input/output limits and authentication. Old arbitrary prompt requests must not become an unmetered bypass. Coordinate client compatibility and rollout.
3. Use the conditional transaction from credits.mjs to reserve credits before provider calls. Test live DynamoDB semantics in an isolated environment, including concurrent requests, tier changes, exhausted balances and unavailable database. Never call the AI provider when a debit fails. Distinguish conditional failures from transient errors; do not expose raw AWS errors.
4. Establish a bounded retry/idempotency and failure/refund policy before enabling charging. A replay of a successful debit must not allow an additional provider call without a new reservation. No refund logic exists yet.
5. Review and obtain approval for narrow runtime permissions on the credit table, including the operations needed by the transaction. Do not widen the runtime role globally. Do not let browser Cognito roles modify credits or tiers.
6. Extend ops/prepare.py to package credits.mjs and run both authentication and credit tests. The current packaging script intentionally still packages only the existing live handler.
7. Add authenticated read-only credit status and accurate cost preview to the frontend. Never display guessed balances as authoritative. Test monthly boundaries, errors, and signed-in quiz generation.
8. Review the pending deployment pipeline and runtime-role migration before rollout; retain rollback protection. No AWS changes are authorized by this document.

## Verification
Six offline policy tests passed locally on Node 22.16.0. They check calculations and transaction request structure only; they do not execute DynamoDB transactions or establish production compatibility.
