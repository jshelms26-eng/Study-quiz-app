# Knovi Stripe billing (live-ready, disabled by default)

Independent Lambda and authenticated HTTP API. No changes to the quiz Lambda or existing credit balances. The paid plan IDs map to $2.99/month (Plus, 500 credits) and $5.99/month (Pro, 2,000 credits). The existing quiz backend continues to calculate calendar-month credit allowance and usage; this service changes only the ACCOUNT tier and its Stripe ownership marker. Complimentary tiers without the Stripe marker are not overwritten.

## Before deployment
- A verified adult Stripe account owner must finish remaining Stripe account requirements and review the billing terms, refund and cancellation policies, payout setup, applicable tax obligations, and pricing.
- In AWS Secrets Manager, the authorized account owner stores a secret containing JSON fields stripeSecretKey and stripeWebhookSecret. Do not place secrets in Git, frontend JS or chat. Use a live key only after the account is eligible to accept charges.
- Review this code, test locally (node --test billing/core.test.mjs), and validate the SAM template. Deployment creates a Lambda, API Gateway, and an execution role and may incur AWS charges; obtain explicit approval.
- Deploy the template in us-east-2 with StripeSecretArn and BillingEnabled=false. The API base URL is returned by the stack. The existing DynamoDB table is not created or replaced. The managed runtime includes AWS SDK v3; confirm the runtime package/version in deployment or bundle pinned SDK dependencies.
- The Stripe account owner registers the exact API URL /webhook and the events checkout.session.completed, checkout.session.async_payment_succeeded, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.paid, invoice.payment_failed. Store that endpoint's signing secret securely. Configure the Stripe customer portal with cancellation and payment-method management; do not allow arbitrary product swaps.
- Review a checkout confirmation, unpaid invoice, cancellation, duplicate webhook, and credit refresh using simulated/test fixtures before live launch; no real card testing without explicit authorization.
- Activate the API only after live processing is authorized. Set the frontend API_BASE in billing-ui.js to the exact stack output; keep disabled if not ready. The backend refuses test credentials, incorrect prices, and unverified users.
- The webhook re-fetches the current subscription and its invoice; repeated events do not reset usage or grant additional credits. It downgrades Stripe-managed accounts on cancellation or unpaid status, without touching manual complimentary memberships.
- This is a draft pending deployment, real Stripe event delivery validation, and confirmation that production credit_status observes the ACCOUNT tier change. No real charges have been created.

## Local tests
From repository root:
    node --test billing/core.test.mjs
