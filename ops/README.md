# Estudioso backend review and deployment

**Development candidate warning:** Follow [launch-readiness.md](launch-readiness.md) for the current feature branch. Do not use the historical direct-to-live deployment procedure for this candidate. The frontend/backend protocol has changed and requires isolated staging and coordinated rollout.

The Ohio Lambda `estudioso-quiz-backend` uses Node.js 26 and the `index.handler` entry point. The preview site signs its Lambda URL request with AWS IAM and includes the Cognito ID token in the JSON body. The primary site's JavaScript used `/api/quiz` at the time of the release. Its routing to this Lambda is unconfirmed.

## Access

- Use `estudioso-review` in `us-east-2` for inspection. It assumes `/estudioso/EstudiosoDeploy` as `EstudiosoReview` for 900 seconds from the browser-based `estudioso` profile. If the source session expires, renew it with `aws login --profile estudioso --region us-east-2` and choose Estudioso.
- Trust is limited to the approved project role and caller's STS UserId. A changed sign-in identity may require a new trust review.
- Read access includes the function package, URL configuration and log filtering. GetFunction can return environment secrets and a temporary package URL. Select specific fields, avoid printing full responses, and keep raw requests and tokens out of logs.
- Only an `EstudiosoDeploy` role session can update code. Session naming separates workflows. Anyone able to use the trusted source identity can choose that name. Human approval is required in the working process and is not an IAM approval gate. The source profile retains its existing administrative permissions.
- The current Lambda execution role has PowerUserAccess. Code changes can exercise that runtime authority. Reducing it requires a separate review and approval.

## Build and verify

Run `python ops/prepare.py --node <path-to-node-26>` from the workspace. It runs the offline tests and writes a deterministic ZIP containing only `index.mjs` and `credits.mjs` in the local temporary directory. The Lambda runtime provides the DynamoDB client. Keep the backend, ops files and ZIPs outside the static website upload.

The 401 fix was deployed on 2026-12-17 at 03:25:29 UTC. The unqualified function reported Active and Successful. Its handler matched the tested source byte for byte.

| Package | Lambda CodeSha256 |
| --- | --- |
| Rollback baseline | `ZbSrCDfrvOs9AlsoJS20CKK0n3+b5TEp6Nd30IVq8us=` |
| Deployed 401 fix | `FDNjewUF1TAMJNx8sASzoPZ7AvkogQn8Wfzs16idF+Y=` |

Nine offline tests cover valid and invalid synthetic ID tokens, key rotation, unavailable or malformed signing keys, cache behavior, request decoding and safe diagnostics. They replace the network and database with local doubles. A live invocation with a deliberately malformed test token returned 401 and produced the expected `quiz_auth malformed_token` warning. This negative check does not cover interactive sign-in or real quiz generation.

For an end-to-end check, use an authorized test account on the signed-in preview. Generate a quiz using non-sensitive sample notes and verify that questions render. Check the same time window in the backend log group. Never copy ID tokens or request bodies into logs or tickets. A 401 indicates a rejected session. A 503 indicates the verifier was unavailable and the client can retry later. For an unexpected rejection, inspect only the reason code and Lambda request ID.

## Historical approved 401-fix release procedure (not for the current candidate)

1. Get explicit approval for the target and candidate. Recheck the live revision, code hash and local test output. Stop for review if any differ. Keep a verified copy of the live ZIP for rollback. The pre-fix archive is retained under `~/.aws/estudioso-backups/` outside the repository. Verify its hash against the rollback baseline before use.
2. Assume the same role for 900 seconds with session name `EstudiosoDeploy` using the source profile. Keep the temporary credentials in process memory. Verify the caller identity before making a change.
3. Use UpdateFunctionCode on only the unqualified backend with the reviewed ZIP and the checked RevisionId. The function URL uses the live unqualified version, so an update affects requests immediately. Avoid printing the full response.
4. Confirm LastUpdateStatus and CodeSha256 with the review profile. Inspect subsequent `quiz_auth` reason codes. The role cannot invoke the function directly. An end-to-end test requires an authorized app session. Obtain separate approval before rolling back.
