#!/usr/bin/env bash
# Prepare a code-only change set for an existing disabled candidate.
# Never executes the change set, enables payments, reads secrets, or opens routes.
set -euo pipefail
export AWS_PAGER=""
cd "$(dirname "$0")"
REGION=us-east-2
STACK=knovi-billing-production-candidate
for cmd in aws npm node zip sha256sum python3; do command -v "$cmd" >/dev/null || { echo "Missing $cmd"; exit 1; }; done
if [[ -f package-lock.json ]]; then npm ci --ignore-scripts --no-audit --no-fund; else npm install --ignore-scripts --no-audit --no-fund; fi
npm test
node --check lambda.mjs
KNOVI_BILLING_ENABLED=true KNOVI_BILLING_MODE=live KNOVI_BILLING_TEST_SUBJECTS="" KNOVI_BILLING_ORIGIN=https://studyknovi.app KNOVI_COGNITO_ISSUER=https://cognito-idp.us-east-2.amazonaws.com/us-east-2_fixture KNOVI_COGNITO_CLIENT_ID=fixture KNOVI_BILLING_ACCOUNT=acct_fixture node --input-type=module -e 'const m=await import("./lambda.mjs"); for(const k of ["api","webhook"]){if((await m[k]({})).statusCode!==404)throw Error("Empty pilot allowlist did not fail closed")} console.log("Empty live pilot allowlist rejected")'
if [[ "${1:-}" != "--prepare" ]]; then echo "Build-only checks passed. No AWS changes."; exit 0; fi
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" --output json > "$WORK/stack.json"
BUCKET="$(python3 - "$WORK/stack.json" <<'PY'
import json,sys
s=json.load(open(sys.argv[1]))["Stacks"][0]
p={i["ParameterKey"]:i["ParameterValue"] for i in s["Parameters"]}
if s["StackStatus"]!="UPDATE_COMPLETE" or p.get("Enabled")!="false" or p.get("BillingMode")!="live":
    sys.exit("Expected completed, disabled live candidate; no changes prepared.")
if not p.get("ArtifactBucket"):
    sys.exit("Missing existing artifact bucket.")
print(p["ArtifactBucket"])
PY
)"
ACCOUNT="$(aws sts get-caller-identity --region "$REGION" --query Account --output text)"
aws s3api head-bucket --bucket "$BUCKET" --region "$REGION" --expected-bucket-owner "$ACCOUNT" >/dev/null
echo "Owner review: upload one private ZIP to existing S3 bucket and prepare a disabled code-only change set. Small storage costs may apply. Nothing will execute; billing stays off."
read -r -p "Account owner: type PREPARE to approve: " APPROVAL
[[ "$APPROVAL" == PREPARE ]] || { echo "Stopped."; exit 0; }
cp lambda.mjs core.mjs repository.mjs credit-account.mjs package.json package-lock.json "$WORK/"
cp -a node_modules "$WORK/"
(cd "$WORK" && zip -qr artifact.zip lambda.mjs core.mjs repository.mjs credit-account.mjs package.json package-lock.json node_modules)
HASH="$(sha256sum "$WORK/artifact.zip" | cut -d' ' -f1)"
KEY="disabled-pilot/$HASH.zip"
aws s3api put-object --bucket "$BUCKET" --key "$KEY" --body "$WORK/artifact.zip" --region "$REGION" --expected-bucket-owner "$ACCOUNT" >/dev/null
python3 - "$WORK/stack.json" "$KEY" > "$WORK/parameters.json" <<'PY'
import json,sys
s=json.load(open(sys.argv[1]))["Stacks"][0]
out=[({"ParameterKey":"ArtifactKey","ParameterValue":sys.argv[2]} if p["ParameterKey"]=="ArtifactKey" else {"ParameterKey":p["ParameterKey"],"UsePreviousValue":True}) for p in s["Parameters"]]
# Re-use all prior values including Enabled=false. No secret values are printed.
print(json.dumps(out))
PY
CHANGE="review-disabled-pilot-$(date +%s)"
aws cloudformation create-change-set --stack-name "$STACK" --change-set-name "$CHANGE" --change-set-type UPDATE --use-previous-template --capabilities CAPABILITY_IAM --parameters "file://$WORK/parameters.json" --region "$REGION" >/dev/null
aws cloudformation wait change-set-create-complete --stack-name "$STACK" --change-set-name "$CHANGE" --region "$REGION"
aws cloudformation describe-change-set --stack-name "$STACK" --change-set-name "$CHANGE" --region "$REGION" --query '{Status:Status,ExecutionStatus:ExecutionStatus,Changes:Changes[].ResourceChange.{Action:Action,Name:LogicalResourceId}}' --output json
echo "Prepared $CHANGE for account owner review. No changes executed. Billing remains off."
