"use strict";
const assert = require("node:assert/strict");
const {ageDecision} = require("../signup.js");
const {handler} = require("../backend/pre-signup.cjs");
(async () => {
  for (const [input, expected] of [["", "invalid"], ["-1", "invalid"], ["13.5", "invalid"], ["1e2","invalid"], ["0","unavailable"],["12","unavailable"],["13","eligible"],["17","eligible"],["120","eligible"],["121","invalid"],[null,"invalid"]]) assert.equal(ageDecision(input),expected);
  const make = (age, source="PreSignUp_SignUp") => ({triggerSource:source,request:{validationData:{knoviAgeYears:age}},response:{}});
  for (const x of ["13","17","120"]) { const e=make(x); assert.strictEqual(await handler(e),e); assert.equal(e.response.autoConfirmUser,undefined); assert.equal(e.response.autoVerifyEmail,undefined); }
  for (const x of [undefined,12,"12","", "13.0","013","121","Infinity","-1"]) await assert.rejects(handler(make(x)),/Account creation is not available/);
  await assert.rejects(handler(make("18","PreSignUp_ExternalProvider")));
  await assert.rejects(handler(make("18","PreSignUp_AdminCreateUser")));
  console.log("PASS: neutral age screen boundaries, fail-closed signup trigger, no auto-verification, and non-self-signup rejection.");
})().catch(e=>{console.error(e);process.exitCode=1;});
