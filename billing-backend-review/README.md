# Knovi account compatibility bridge (disabled review package)

This is a standalone Lambda-compatible package for reviewing the account update design against the existing Knovi credit table's key structure. The actual table was confirmed to use string userId and recordType keys. Existing local backend source reads ACCOUNT.tier and charges BALANCE#YYYY-MM.used; deployed attribute semantics still require verification.

The planner emits an atomic conditional ACCOUNT update plus a unique event receipt against a **synthetic fixture table only**. Existing ACCOUNT.tier is preserved as the manual grant on initial migration. Managed rows separately track subscriptionTier and subscriptionRevision; the existing study backend can continue to read the derived effective tier. Preserving usage records and fencing concurrent account edits are deliberate design choices. Existing beta/admin grant tools must be updated or reviewed so they do not bypass the new manualTier policy.

Run `node --test account-bridge.test.mjs`. The Lambda-compatible handler rejects HTTP and purchase actions, accepts only synthetic review fixtures, and has no credentials, cloud SDK, API URLs, or database write implementation. No resources have been deployed. This is not a live payments backend, a checkout endpoint, or a production migration script.

The actual production integration requires an authorized owner-led implementation of verified payment events, account binding and authoritative revision allocation, real persistence, reconciliation and rollback, and deployment tests. Do not connect live Stripe credentials or use the synthetic table planner to change real memberships.
