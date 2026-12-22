# Knovi membership reconciliation — offline review

This directory implements and exercises a candidate application-side entitlement model. It is **not deployed**, accepts only synthetic subject identifiers, has no database or Stripe SDK dependency, and cannot process real payments or modify real memberships.

## Review decisions
- Free/Plus/Pro have UTC calendar-month allowances of 50/500/2000. Renewing or changing plans within a month does not reset usage. A downgrade below existing usage leaves zero remaining credits.
- Paid subscription entitlement and manual founder/beta grants are independent. Effective access is the higher of the two.
- An authoritative, already-verified sandbox snapshot must be reconciled per account. Its revision must be allocated under the same account lock as the authoritative read, independent of webhook creation time.
- Event receipt and entitlement change are one atomic operation in the model. A conflicting account version requires a new read and re-plan. Generation charges count once per request; refunds return to the original month once.
- The candidate policy removes paid entitlement after the authoritative state becomes ineligible, but preserves manual grants. This policy including renewal failures, grace periods, and calendar-month credits needs owner review.

## Scope and remaining engineering
The real study backend currently has legacy ACCOUNT tier and per-month usage records. The offline model shows how to reconcile those concepts but is not an adapter for that deployed schema. Before production use, the responsible adult owner and authorized developer must review the actual backend schema, billing lifecycle rules, atomic persistence and credit-debit conditions, account binding, signature verification, owner-managed credentials, and rollback/monitoring. The isolated sandbox and its test-only webhook are not production resources. No production IAM or deployment changes are made by this directory.

## Verify
From repository root: `node --test billing-launch-review/*.test.mjs`.
These are deterministic synthetic tests, not live Stripe, AWS transaction, or authenticated browser tests.
