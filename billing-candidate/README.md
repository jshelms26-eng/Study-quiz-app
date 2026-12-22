# Knovi billing deployment candidate — owner review required

Unlike the earlier offline review, this package includes the actual Stripe subscription service, Cognito-authenticated Lambda entrypoints, durable DynamoDB ledger, conditional transaction that updates the existing ACCOUNT tier, and a CloudFormation deployment template. No live credentials, actual charges or cloud deployments have been performed. The template is disabled by default and creates no function URLs by default; in the disabled state IAM grants neither secret access nor write access to production credits.

Run the package tests with `node --test core.test.mjs repository.test.mjs` (mock clients, no network). Build with pinned Stripe SDK and a reviewed, locked AWS SDK dependency set; the Lambda ZIP must include core.mjs, repository.mjs, credit-account.mjs, lambda.mjs and installed dependencies. The template consumes a private S3 artifact. It must be validated in AWS and tested in an isolated environment by the adult owner or authorized developer before use.

## Integration contract
- API accepts billing_status, billing_checkout and billing_portal only, with validated Cognito ID token and IAM-authenticated function URL.
- The webhook verifies Stripe's raw-body signature and account/mode, refreshes current subscription status, and atomically commits receipt + billing ledger + account tier; duplicates are not applied twice. Risk events conservatively place the customer on hold. Owner review is required for resolving holds.
- Existing manual grants and paid grants are stored separately. Legacy ACCOUNT.tier is treated as the manual grant initially. Old grant automation (including beta grant) must be updated to preserve both fields or later events can require manual review. Monthly balance records are never reset by billing.
- The production client adapter in billing-ui.js exposes enabled(), bind(), and destination(). The review branch now includes the hidden membership panel and an explicit signed request route. Its production endpoint remains null, so no checkout call can occur. Nothing has been merged to main or deployed to production.
- Production secrets remain owner-managed in Secrets Manager. Never commit or share key values. Live mode and test mode use separate tables and configuration. Tax policy is an explicit owner decision, not inferred.

## Owner release gate
The account owner should have the authorized developer validate and deploy this disabled candidate, review live catalog/portal/tax and credentials directly, inspect CloudFormation change set and IAM policies, test production-schema transactions and the complete browser return flow in isolation, then authorize the final rollout. AWS ValidateTemplate accepted the template syntax; this is not full change-set, quota, IAM, or provisioning validation. Local cfn-lint and cfn-guard were unavailable and have not run; in particular, review Lambda concurrency, role permissions, Cognito role invocation, cost controls, webhook monitoring, idempotency and Stripe risk-event behavior. Do not activate before that review. There is no live connection yet.

This package neither changes the existing sandbox nor the live study app until the owner reviews deployment.
