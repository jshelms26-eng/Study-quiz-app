# Estudioso verification and release pipeline

## Active now: read-only GitHub Actions verification

Every push to feature/ai-credit-system starts .github/workflows/verify.yml. Older in-progress runs for the same ref may be canceled in favor of the latest revision. The workflow uses a read-only repository token, no stored AWS credentials, and no deployment actions. It runs the offline Node test suite, checks the Lambda ZIP and allowlisted frontend, then tests staging packaging with synthetic resource identifiers. Do not use the synthetic configuration to deploy.

First verified run: https://github.com/jshelms26-eng/Study-quiz-app/actions/runs/50082220623 (55 tests passed, 0 failed, backend package and static frontend passed). That run preceded the isolated staging packaging step; check the newest commit's result separately. GitHub hosted runner availability and usage limits remain subject to the account. No AWS resources are provisioned.

## Build a staging release candidate

After the authorized account owner approves isolated staging resources, create a local JSON file outside the repository using ops/staging.example.json as the shape (replace every synthetic value). Only public resource identifiers belong in the configuration, never AWS credentials, API keys or tokens. The current build is intentionally Ohio-only. Do not reuse any production pool, client, Lambda URL or table. Check that the provided resources actually exist, are staging-only, and use the intended roles.

From a clean checkout of the reviewed commit, with Node 26:

    python3 ops/build_staging.py --config /path/to/staging.json --output /new/path/candidate

This produces frontend.zip, backend.zip, and manifest.json, with source commit, configuration fingerprint, and artifact SHA-256 digests. The rendered staging source is tested offline using the staging issuer and client. The build refuses known production identifiers, malformed configuration and dirty tracked source. This is a guard against accidental routing, not proof that the supplied AWS resources are isolated. Do not deploy the sample or automatically promote a staging-configured frontend to production.

## AWS automation handoff — not provisioned

Use the existing authorized temporary AWS login on the original computer. Do not create access keys or bypass account-owner approval. Review ops/launch-readiness.md before creating resources. Use a narrowly scoped AWS CodeConnections/CodePipeline/CodeBuild workflow, if the owner approves its cost and connection. A full Git checkout is required for the candidate builder; do not substitute an unverified ZIP for the checked commit.

Recommended stages:
1. Source: exact development commit from the approved GitHub connection. Only an approved release branch can feed deployment.
2. Verify: the full tests and staging build, using a staging-specific public config; compare the tested commit with successful GitHub verification. Build artifacts go into a private, encrypted bucket with short, reviewed retention; no provider credentials in artifacts.
3. Deploy staging: a dedicated role updates only the approved separate staging Lambda and static hosting target. Confirm exact code SHA, runtime, region, expected revision and resource identities before changes. Keep tutor disabled, do not use the live function URL. Verify IAM, CORS, Cognito, DynamoDB isolation and resource limits. Test using synthetic accounts and notes.
4. Staging acceptance: record real browser, model quality, security, privacy and cost evidence required by launch-readiness.md. A passing offline CI run cannot substitute for this gate.
5. Manual production approval: authorized owner reviews the exact source commit and production-specific build manifest, staging results and rollback plan. Build and verify separately for production configuration; never reuse staging configuration. Require a protected production deployment role and genuine approval step; GitHub branch protection and AWS pipeline gates still need setup.
6. Coordinated production deployment: verify the live baseline and preserve recoverable frontend/backend artifacts; update compatible versions together under an approved release procedure. Confirm health, sign-in and a synthetic study request. Keep rollback available; do not reverse or delete credit ledger records as part of code rollback.

No deployment role trust, production approval, automated AWS write, or rollback action is created by this document. No deployment commands should be executed against production until the launch gates are satisfied.

## One-time setup for authorized local Codex

Open the repository on the original Windows computer where the AWS CLI was configured. Inspect the existing AWS setup read-only using the authorized short-lived session. Compare it with the launch checklist, and report the actual staging resources, runtime permissions, pipeline resources, and missing prerequisites. Do not display secrets or full GetFunction output. Propose a least-privilege staging and CodePipeline plan with estimated costs and rollback. Stop before mutations for the account owner's explicit approval. After approved setup, verify staging end to end and keep production deployment blocked until its own approval. Reuse approved resources rather than duplicating infrastructure. Do not change the existing live site, tier records or shared data.

The GitHub portion works without the local Codex session. The AWS portion requires authorized AWS access and remains incomplete until verified.

## Optional isolated staging deployment from an authorized workstation

Use a clean checkout of the exact successful feature-branch commit, Python 3, Git, Node 26 and AWS CLI v2. The workflow above remains verification-only. Run from the repository root. Keep credentials, tokens and provider keys out of Git, terminal transcripts and chat.

    python ops/deploy_stage.py --account ACCOUNT_ID --commit FULL_VERIFIED_SHA

The default is read-only and uses the local estudioso profile and us-east-2. It checks identity, clean revision, existing ACTIVE estudioso-stage-credits table with string userId and recordType keys, and CloudFormation template validation. Supply --profile NAME if needed. Inspect ops/staging-stack.yaml with the account owner before applying. Review IAM grants and possible costs for Amplify hosting/builds, Cognito, DynamoDB, logging, Lambda and provider usage.

    python ops/deploy_stage.py --account ACCOUNT_ID --commit FULL_VERIFIED_SHA --apply

This builds a synthetic candidate, creates the dedicated estudioso-stage stack if absent, verifies outputs and destinations, rebuilds with the actual public identifiers, then publishes only to the staging function and isolated stage branch. The script never updates the stack template on subsequent releases. Review drift and stack changes separately. An interrupted release can leave a placeholder function or a newer staging backend than frontend. Inspect stack status and staging jobs before rerunning. The retained records table and separately managed credits table survive stack deletion. Review retained data and costs separately.

Create two synthetic users in the new invite-only staging pool. Use the printed site URL, verify authentication and credit_status first, and check that saved data is isolated across users. AI generation requires the account owner to configure a dedicated staging GROQ_API_KEY securely on the staging Lambda. Keep TUTOR_ENABLED false. Test credit deductions, refund handling, feedback, targeted recall, retakes and sign-out using synthetic notes before considering production. This script does not promote a release or change production permissions.
