#!/usr/bin/env bash
# Owner-reviewed preflight only. Never enables payments or creates public routes.
set -euo pipefail
export AWS_PAGER=""
cd "$(dirname "$0")"
REGION=us-east-2
STACK=knovi-billing-production-candidate
ROLE=CognitoIdentityPoolAuthRole-wPwyQDU8
for cmd in aws npm node zip sha256sum; do
  command -v "$cmd" >/dev/null || { echo "Missing executable: $cmd"; exit 1; }
done
echo "Building billing candidate. No live Stripe keys are required."
npm install --ignore-scripts --no-audit --no-fund
npm test
node --check lambda.mjs
KNOVI_BILLING_ENABLED=false node --input-type=module -e 'const m=await import("./lambda.mjs"); for(const name of ["api","webhook"]){const r=await m[name]({}); if(r.statusCode!==404)throw Error("Disabled handler check failed")} console.log("Disabled handlers passed")'
ACCOUNT="$(aws sts get-caller-identity --region "$REGION" --query Account --output text)"
AUTH_ROLE="$(aws iam get-role --role-name "$ROLE" --region "$REGION" --query Role.Arn --output text)"
[[ "$ACCOUNT" =~ ^[0-9]{12}$ && "$AUTH_ROLE" == arn:aws:iam::"$ACCOUNT":role/* ]] || { echo "AWS identity or role mismatch"; exit 1; }
aws cloudformation validate-template --region "$REGION" --template-body file://template.json >/dev/null
echo "Source tests, disabled handler checks and template validation passed."
if [[ "${1:-}" != "--prepare-change-set" ]]; then
  echo "Build-only check finished. No cloud resources were created."
  exit 0
fi
echo "Owner review: creates a private artifact bucket (if absent), uploads a ZIP,"
echo "and creates a CloudFormation change set for an entirely disabled billing stack."
echo "The bucket/object may incur small AWS storage charges. No Lambda, database or"
echo "public endpoint will be provisioned until the owner executes the change set."
read -r -p "Account owner: type PREPARE to approve this change-set preparation: " APPROVAL
[[ "$APPROVAL" == PREPARE ]] || { echo "Stopped"; exit 0; }
# Existing stacks are never updated by this script.
if aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" >/dev/null 2>&1; then
  echo "Stack already exists. Stop and review its change set in CloudFormation."
  exit 1
fi
BUCKET="knovi-billing-review-${ACCOUNT}-${REGION}"
if ! aws s3api head-bucket --bucket "$BUCKET" --region "$REGION" --expected-bucket-owner "$ACCOUNT" >/dev/null 2>&1; then
  aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" --create-bucket-configuration LocationConstraint="$REGION" >/dev/null
fi
aws s3api put-public-access-block --bucket "$BUCKET" --region "$REGION" --expected-bucket-owner "$ACCOUNT" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-encryption --bucket "$BUCKET" --region "$REGION" --expected-bucket-owner "$ACCOUNT" --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp lambda.mjs core.mjs repository.mjs credit-account.mjs package.json package-lock.json "$WORK/"
cp -a node_modules "$WORK/"
(cd "$WORK" && zip -qr artifact.zip lambda.mjs core.mjs repository.mjs credit-account.mjs package.json package-lock.json node_modules)
HASH="$(sha256sum "$WORK/artifact.zip" | cut -d' ' -f1)"
KEY="disabled-candidate/$HASH.zip"
aws s3api put-object --bucket "$BUCKET" --key "$KEY" --body "$WORK/artifact.zip" --region "$REGION" --expected-bucket-owner "$ACCOUNT" >/dev/null
# Placeholders are never accessed: IAM policies remove secret and credit-table access
# when Enabled=false. This script cannot switch either activation parameter on.
PLACEHOLDER="arn:aws:secretsmanager:$REGION:$ACCOUNT:secret:knovi/billing-production-unconfigured"
CHANGE="review-disabled-$(date +%s)"
aws cloudformation create-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$CHANGE" --change-set-type CREATE --capabilities CAPABILITY_IAM --template-body file://template.json --parameters   "ParameterKey=ArtifactBucket,ParameterValue=$BUCKET"   "ParameterKey=ArtifactKey,ParameterValue=$KEY"   "ParameterKey=SecretArn,ParameterValue=$PLACEHOLDER"   "ParameterKey=BillingMode,ParameterValue=live"   "ParameterKey=ExpectedAccount,ParameterValue=acct_unconfigured"   "ParameterKey=CognitoIssuer,ParameterValue=https://cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x"   "ParameterKey=CognitoClientId,ParameterValue=3rnfhleib6217ns4gdoit1edb1"   "ParameterKey=CognitoAuthRoleArn,ParameterValue=$AUTH_ROLE"   "ParameterKey=Origin,ParameterValue=https://example.invalid"   "ParameterKey=Enabled,ParameterValue=false"   "ParameterKey=CreateRoutes,ParameterValue=false"
aws cloudformation wait change-set-create-complete --region "$REGION" --stack-name "$STACK" --change-set-name "$CHANGE" || { echo "Change set failed; inspect its status reason in CloudFormation before doing anything else."; exit 1; }
aws cloudformation describe-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$CHANGE" --query '{Status:Status,ExecutionStatus:ExecutionStatus,Changes:Changes[].ResourceChange.{Action:Action,Type:ResourceType,Name:LogicalResourceId}}' --output json
echo "Change set ready for owner review. Nothing executed. Billing remains disabled."
