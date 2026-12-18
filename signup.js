// The live switch must remain false until the pre-sign-up trigger is deployed,
// policy review is complete, and the coordinated production release is approved.
(function (root) {
  "use strict";
  const LIVE_SIGNUP = false;
  const CLIENT_ID = "3rnfhleib6217ns4gdoit1edb1"; // Public SPA client, not a secret.
  const ENDPOINT = "https://cognito-idp.us-east-2.amazonaws.com/";
  const BLOCKED_KEY = "knovi.signup-unavailable-until";
  const BLOCK_MS = 24 * 60 * 60 * 1000;
  const ageDecision = raw => {
    const text = String(raw ?? "").trim();
    if (!/^(?:0|[1-9]\d{0,2})$/.test(text)) return "invalid";
    const years = Number(text);
    return years > 120 ? "invalid" : years < 13 ? "unavailable" : "eligible";
  };
  function makeRequest(operation, payload) {
    return fetch(ENDPOINT, {
      method: "POST", cache: "no-store", credentials: "omit",
      headers: { "Content-Type": "application/x-amz-json-1.1", "X-Amz-Target": "AWSCognitoIdentityProviderService." + operation },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(15000)
    }).then(async res => {
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(String(body.__type || "").split("#").pop());
      return body;
    });
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = { ageDecision }; return; }
  const $ = id => document.getElementById(id);
  const age = $("age-form"), registration = $("registration-form"), verification = $("confirmation-form");
  const status = $("signup-status"), unavailable = $("age-unavailable");
  let eligibleYears = null, pendingEmail = null, busy = false;
  function setStatus(message) { status.textContent = message; }
  function blocked() {
    try { return Number(localStorage.getItem(BLOCKED_KEY)) > Date.now(); } catch { return false; }
  }
  function deny() {
    eligibleYears = null; age.reset(); registration.reset();
    age.hidden = true; registration.hidden = true; unavailable.hidden = false;
  }
  if (blocked()) deny();
  age.addEventListener("submit", e => {
    e.preventDefault();
    const raw = $("age-years").value;
    const decision = ageDecision(raw);
    if (blocked() || decision === "unavailable") {
      try { localStorage.setItem(BLOCKED_KEY, String(Date.now() + BLOCK_MS)); } catch {}
      deny(); setStatus(""); return;
    }
    if (decision !== "eligible") { setStatus("Please enter a valid age in whole years."); return; }
    eligibleYears = Number(raw); // Kept in memory only; never persisted or logged.
    age.reset(); age.hidden = true; registration.hidden = false; setStatus("");
    $("signup-preview-note").hidden = LIVE_SIGNUP;
    if (!LIVE_SIGNUP) for (const input of registration.querySelectorAll("input,button")) input.disabled = true;
    if (LIVE_SIGNUP) $("signup-email").focus();
  });
  registration.addEventListener("submit", async e => {
    e.preventDefault();
    if (!LIVE_SIGNUP || busy || blocked() || ageDecision(eligibleYears) !== "eligible" || !$("signup-terms").checked) return;
    const email = $("signup-email").value.trim();
    const password = $("signup-password").value;
    if (!email || !/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/.test(password)) { setStatus("Check your email and password requirements."); return; }
    busy = true; $("signup-submit").disabled = true; setStatus("Creating your account…");
    try {
      await makeRequest("SignUp", { ClientId: CLIENT_ID, Username: email, Password: password, UserAttributes: [{Name:"email",Value:email}], ValidationData:[{Name:"knoviAgeYears",Value:String(eligibleYears)}] });
      pendingEmail = email; eligibleYears = null; registration.reset(); registration.hidden = true;
      verification.hidden = false; setStatus("Check your email for the verification code."); $("signup-code").focus();
    } catch { setStatus("Unable to create an account. Check your details or contact support."); }
    finally { $("signup-password").value = ""; busy = false; $("signup-submit").disabled = false; }
  });
  verification.addEventListener("submit", async e => {
    e.preventDefault(); if (!LIVE_SIGNUP || !pendingEmail || busy) return;
    busy = true; setStatus("Verifying…");
    try {
      await makeRequest("ConfirmSignUp", {ClientId:CLIENT_ID,Username:pendingEmail,ConfirmationCode:$("signup-code").value.trim()});
      pendingEmail = null; verification.reset(); verification.hidden = true; $("signup-complete").hidden = false; setStatus("");
    } catch { setStatus("Unable to verify the code. Check it or request a new one."); }
    finally { busy = false; }
  });
  $("resend-code").addEventListener("click", async () => {
    if (!LIVE_SIGNUP || !pendingEmail || busy) return;
    busy = true;
    try { await makeRequest("ResendConfirmationCode",{ClientId:CLIENT_ID,Username:pendingEmail}); setStatus("Check your email for a new code."); }
    catch { setStatus("Unable to resend the code. Try again later."); }
    finally { busy = false; }
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
