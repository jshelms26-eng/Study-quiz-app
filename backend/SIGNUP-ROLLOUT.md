# Signup rollout checklist (not deployed)

Knovi's intended audience is 13+. The draft page asks an age in whole years before collecting registration information; the server trigger validates the temporary age data received through Cognito SignUp validation data and does not log or store it. The answer is self-reported, not identity or age verification. Review applicability of children's privacy law, including audience classification and the neutral-screen guidance, with the responsible operator before launch. Do not use a checkbox alone as the age screen.

## Staged behavior
- New signup page: neutral age question, no email/password request for an ineligible visitor, local 24-hour unavailable marker (no birth date retained).
- Eligible visitors see a preview notice; registration controls are disabled. Existing users continue using the current hosted login.
- The pre-sign-up Lambda handler is only source code until deployed and attached. Hosted Cognito self-service signup remains unchanged until the coordinated rollout. Once attached, signups without the validated temporary age field must fail; existing sign-ins do not invoke this trigger.
- Existing email verification is unchanged; never set auto-confirm or auto-verify for a self-asserted address.
- The current pool uses email as username and requires a password. Custom signup intentionally uses Cognito's public SignUp, ConfirmSignUp and ResendConfirmationCode APIs. No public-client secret is required or permitted.

## Deployment gates
1. Review the final privacy notice and terms (operator identity, AI processor retention, deletion/backup practices, and eligibility policy). Confirm final production and test origins.
2. Provision an isolated test pool/client and minimal Lambda execution role with no access to study tables, no unnecessary permissions, and appropriate logs retention. Confirm cost and change permissions first.
3. Deploy and attach the pre-sign-up handler in the test pool. Check that valid new users can register and verify email, direct signups missing validation data fail, ineligible/invalid cases fail, existing users can still sign in, and no signup payload or age is logged. Review Cognito managed-login signup UX; direct managed-login registration without age data must not silently create accounts.
4. After successful test verification and explicit release approval, deploy the approved signup page and backend trigger in a coordinated production release. Enable registration only when the server-side trigger is confirmed operational. Preserve all existing Cognito settings, callback URLs and existing users. Use an approved narrowly scoped invocation permission for the specific pool.
5. Verify live new-user signup, existing-user login/logout, and error paths with a dedicated test account. Keep an approved rollback plan: if anything fails, disable new custom signup, preserve existing sign-in, and review signup access before removing the trigger. Never silently re-enable unscreened registration.
6. Retest callback and logout when the final domain moves, and remove preview URLs when the PR is no longer needed.

Local tests: `node tests/signup.test.cjs`, `node tests/export.test.cjs`, `node tests/deletion-dry-run.test.cjs`.
Public responsive QA is a preview-only test fixture in `tests/mobile-preview.html`; exclude it from the final public deployment if desired.
