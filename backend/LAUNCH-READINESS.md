# Knovi release notes and acceptance checklist (draft)
 
## Approved plan pricing
- Free: $0/mo, 50 monthly credits.
- Plus: $3.99/mo, 500 monthly credits (10× Free).
- Pro: $7.99/mo, 2,000 monthly credits (4× Plus).
- Paid tiers are informational only; no purchases, recurring charges, or payment-provider configuration is enabled.

The proposed prices are intentionally student-friendly. Before the responsible operator introduces any paid offering, verify the actual AI provider/model, token consumption across all tools, storage and operational expenses, and the sustainability of these allowances at realistic and maximum use. Do not promise margins or unlimited use.

## Membership entitlement behavior — proposed acceptance rules
- Existing backend remains the sole authority for entitlements, balance, reset date and feature costs. The browser cannot grant itself a tier or change a balance.
- The credit allowance currently resets on the first of each UTC calendar month; this is distinct from any later billing cycle. A monthly allowance is not a monetary balance. New study generations consume the quoted credits; saved quizzes, basic plans and retakes remain free.
- Suggested future entitlement policy (needs operator review and backend verification): a higher assigned tier increases the current month's allowance without erasing credits already spent; repeating the same assignment cannot award credits twice. A lower assigned tier takes effect at the next entitlement period rather than unexpectedly removing an existing allowance. Revoked/expired entitlements return to Free under the disclosed terms. Preserve all study content when tiers change.
- No real payment or subscription state is simulated or created here. Tests exercise synthetic credit status inputs only.
- Confirm backend server-side tier ownership, atomic credit reservation, request idempotency, failed generation refunds, monthly reset, simultaneous requests and cross-account access before releasing paid plans. The deployed Lambda implementation was not available in this Git repository, so these server-side invariants remain unverified by this change.

## Account data and privacy
- Test export with a deliberately designated test account: check a JSON download is created, record count is sensible and no other account's data is included. Do not publish exported data or inspect unnecessary personal content.
- Deletion requests use the dedicated support address and verified ownership. Do not ask for passwords or one-time codes. Export before deletion if requested. Dry run with isolated fixtures; do not delete an existing account unless the owner specifically requests that permanent action and its identity has been verified.
- Verified cloud settings: operational backend log retention 30 days; all four DynamoDB tables have 35-day point-in-time recovery. Recovery history begins December 18, 2026. Disclose backup expiry and handle deletion requests consistently.
- Responsible operator and current AI processor/retention need verification before final legal review. Current plans are drafts, not a claim of legal compliance.
- At the owner's request, keep existing signup flow. Knovi's intended audience remains 13+. Review audience classification, children's privacy and response to known under-13 accounts prior to launch. No new DOB/age collection is introduced by this release.

## Release sequence
1. Run the local tests. Verify preview sign-in, public pages, authenticated workspace and account export with the designated test account.
2. Verify and review the final privacy/terms wording and plan policies; record remaining backend checks and confirm the final domain when available.
3. Obtain approval for the production release. Evaluate the deployed build, sign-in/out, account access and mobile layouts. Do not enable paid offerings with incomplete backend verification.
4. When domain changes, verify the exact authorized HTTPS sign-in/logout callback URLs, TLS, links and deployment settings; remove stale test callbacks after QA. No domain migration before the owner supplies the final domain.

## Reproducible tests
- `node tests/memberships.test.cjs` runs actual app credit-status and quiz guard code against dummy responses.
- `node tests/session-isolation.test.cjs` runs the actual signed study-service request code with mock identity and study-service responses. It checks account/session changes, missing or expired sessions, concurrent identity lookup behavior, and rejection of old-session responses. It does not validate deployed IAM policies or backend authorization.
- `node tests/export.test.cjs` runs the actual export handler against mocked records, including pagination and failure/session isolation.
- `node tests/deletion-dry-run.test.cjs` checks a synthetic deletion workflow only.
- `tests/mobile-preview.html` renders real public pages and static, script-free narrow workspace copies. It is a visual fixture, not a substitute for authenticated behavior testing. Exclude the test harness from the public release if desired.
