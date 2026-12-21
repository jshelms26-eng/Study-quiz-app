#!/usr/bin/env bash
# Run in the authorized AWS CloudShell; not on a production deployment host.
set -euo pipefail
export AWS_PAGER=""
REGION=us-east-2
STACK=knovi-billing-sandbox
cd "$(dirname "$0")"
for cmd in aws npm node zip sha256sum; do command -v "$cmd" >/dev/null || { echo "Missing executable: $cmd"; exit 1; }; done
echo "Read-only identity, secret metadata and role checks. The secret value is NOT retrieved."
account="$(aws sts get-caller-identity --query Account --output text --region "$REGION")"
secret="$(aws secretsmanager describe-secret --secret-id knovi/billing-sandbox --region "$REGION" --query ARN --output text)"
role="$(aws iam get-role --role-name CognitoIdentityPoolAuthRole-wPwyQDU8 --query Role.Arn --output text)"
[[ "$secret" == arn:aws:secretsmanager:us-east-2:"$account":secret:knovi/billing-sandbox-* ]] || { echo "Unexpected secret"; exit 1; }
[[ "$role" == arn:aws:iam::"$account":role/* ]] || { echo "Unexpected role"; exit 1; }
echo "This only builds and tests source; no AWS resources have been created."
npm install --ignore-scripts --no-audit --no-fund </dev/null
npm test </dev/null
node --check lambda.mjs
node --input-type=module -e 'await import("./lambda.mjs"); console.log("Lambda imports OK")'
if [[ "${1:-}" != "--deploy-disabled" ]]; then
  echo "Preflight complete. No cloud resources created. Review the output before deployment."
  exit 0
fi
sandbox_account="${2:-}"
if [[ -z "$sandbox_account" ]]; then
  read -r -p "Enter the Stripe sandbox account ID (acct_ prefix, not a key): " sandbox_account </dev/tty
fi
[[ "$sandbox_account" =~ ^acct_[A-Za-z0-9]+$ ]] || { echo "Incorrect Stripe account ID"; exit 1; }
echo "Creates an isolated DynamoDB table, two disabled Lambda functions, restricted roles, logs and private staging bucket. These can consume AWS credits. Existing Knovi functions will not be edited."
echo "Account owner must approve these resources before proceeding."
confirm=""
while [[ -z "$confirm" ]]; do
  read -r -p "Type SANDBOX to approve creating these resources (or CANCEL to stop): " confirm </dev/tty || exit 1
done
[[ "$confirm" == SANDBOX ]] || exit 1
if aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" >/dev/null 2>&1; then
  echo "Stack already exists. Stop and review its configuration before making changes."
  exit 1
fi
bucket="knovi-billing-sandbox-${account}-${REGION}"
if ! aws s3api head-bucket --bucket "$bucket" --region "$REGION" --expected-bucket-owner "$account" >/dev/null 2>&1; then
  aws s3api create-bucket --bucket "$bucket" --region "$REGION" --create-bucket-configuration LocationConstraint="$REGION" >/dev/null
fi
aws s3api put-public-access-block --bucket "$bucket" --region "$REGION" --expected-bucket-owner "$account" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-encryption --bucket "$bucket" --region "$REGION" --expected-bucket-owner "$account" --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp lambda.mjs core.mjs repository.mjs package.json package-lock.json "$work/"
cp -a node_modules "$work/"
(cd "$work" && zip -qr artifact.zip lambda.mjs core.mjs repository.mjs package.json package-lock.json node_modules)
sha="$(sha256sum "$work/artifact.zip" | cut -d' ' -f1)"
key="sandbox-artifacts/$sha.zip"
aws s3api put-object --bucket "$bucket" --key "$key" --body "$work/artifact.zip" --region "$REGION" --expected-bucket-owner "$account" >/dev/null
aws cloudformation deploy --template-file template.json --stack-name "$STACK" --region "$REGION" --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --parameter-overrides \
  ArtifactBucket="$bucket" ArtifactKey="$key" SecretArn="$secret" SandboxAccount="$sandbox_account" \
  CognitoIssuer=https://cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x CognitoClientId=3rnfhleib6217ns4gdoit1edb1 CognitoAuthRoleArn="$role" Enabled=false PreviewOrigin=https://example.invalid TestSubjects=""
aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" --query 'Stacks[0].Outputs[].{Key:OutputKey,Value:OutputValue}' --output table
