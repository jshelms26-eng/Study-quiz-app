"use strict";
// Deploy as a Cognito pre-sign-up trigger only after coordinated signup rollout
// and privacy review. No input event, email, or age is logged or persisted here.
async function handler(event) {
  const value = event?.request?.validationData?.knoviAgeYears;
  if (event?.triggerSource !== "PreSignUp_SignUp" ||
      typeof value !== "string" || !/^(?:0|[1-9]\d{0,2})$/.test(value) ||
      Number(value) < 13 || Number(value) > 120) {
    throw new Error("Account creation is not available.");
  }
  // Cognito still verifies email ownership. No automatic verification or confirmation.
  return event;
}
module.exports = { handler };
