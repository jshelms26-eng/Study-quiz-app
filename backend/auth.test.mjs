import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { registerHooks } from "node:module";

// Intercept the Lambda-provided SDK before loading the handler. No live calls.
registerHooks({
  resolve(name, context, next) {
    if (name !== "@aws-sdk/client-dynamodb") return next(name, context);
    const stub = `
      export class DynamoDBClient { send(command) { return globalThis.readItem(command); } }
      export class GetItemCommand { constructor(input) { this.input = input; } }
    `;
    return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(stub) };
  }
});

const issuer = "https://cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x";
const claims = {
  iss: issuer, aud: "3rnfhleib6217ns4gdoit1edb1", sub: "synthetic-user",
  token_use: "id", exp: Math.floor(Date.now() / 1000) + 300
};
function signingKey(kid) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return { privateKey, jwk: { ...publicKey.export({ format: "jwk" }), alg: "RS256", use: "sig", kid } };
}
const original = signingKey("first");
const rotated = signingKey("second");
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
function token(changes = {}, key = original, header = {}) {
  const input = encode({ alg: "RS256", kid: key.jwk.kid, ...header }) + "." + encode({ ...claims, ...changes });
  return input + "." + sign("RSA-SHA256", Buffer.from(input), key.privateKey).toString("base64url");
}
const event = idToken => ({
  requestContext: { http: { method: "POST" } },
  body: JSON.stringify({ idToken, messages: [{ content: "private study notes for local tests" }] })
});

let run = 0;
async function fixture(t) {
  const state = { reads: 0, requests: 0, lookups: 0, keys: [original.jwk], logs: [] };
  for (const level of ["log", "warn", "error"]) {
    t.mock.method(console, level, (...args) => state.logs.push(JSON.stringify(args)));
  }
  process.env.GROQ_API_KEY = "mock";
  globalThis.readItem = command => {
    state.reads++;
    assert.equal(command.input.Key.userId.S, claims.sub);
    return {};
  };
  t.mock.method(globalThis, "fetch", async url => {
    if (url === issuer + "/.well-known/jwks.json") {
      state.lookups++;
      if (state.offline) throw new Error("private network detail");
      return Response.json({ keys: state.keys });
    }
    assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
    state.requests++;
    return Response.json({ choices: [] });
  });
  const { handler } = await import("./index.mjs?case=" + ++run);
  t.after(() => {
    assert.doesNotMatch(state.logs.join(" "), /eyJ|synthetic-user|private network detail|private study notes/);
  });
  return { handler, state };
}

test("valid preview requests use the signed subject and reuse signing keys", async t => {
  const { handler, state } = await fixture(t);
  for (let i = 0; i < 2; i++) assert.equal((await handler(event(token()))).statusCode, 200);
  assert.deepEqual([state.lookups, state.reads, state.requests], [1, 2, 2]);
});

test("invalid sessions stop before DynamoDB and Groq", async t => {
  const { handler, state } = await fixture(t);
  for (const bad of [
    undefined, "not-a-token", "a.b.c", token({ exp: 1 }), token({ nbf: claims.exp }),
    token({ iss: "wrong" }), token({ aud: "wrong" }), token({ sub: "" }),
    token({ token_use: "access" }), token({}, original, { alg: "none" }),
    token({}, rotated, { kid: "first" }), token({}, rotated)
  ]) {
    const response = await handler(event(bad));
    assert.equal(response.statusCode, 401);
    assert.deepEqual(JSON.parse(response.body), { error: "Invalid or expired session. Sign in again." });
  }
  assert.deepEqual([state.reads, state.requests], [0, 0]);
});

test("a new Cognito key works on the first request after rotation", async t => {
  const { handler, state } = await fixture(t);
  assert.equal((await handler(event(token()))).statusCode, 200);
  state.keys = [rotated.jwk];
  assert.equal((await handler(event(token({}, rotated)))).statusCode, 200);
  assert.equal(state.lookups, 2);
});

test("a signing key outage fails closed with 503 and recovers", async t => {
  const { handler, state } = await fixture(t);
  state.offline = true;
  assert.equal((await handler(event(token()))).statusCode, 503);
  assert.deepEqual([state.reads, state.requests], [0, 0]);
  state.offline = false;
  assert.equal((await handler(event(token()))).statusCode, 200);
});

test("base64 Lambda event bodies still require a signed ID token", async t => {
  const { handler } = await fixture(t);
  for (const [jwt, status] of [[token(), 200], [undefined, 401]]) {
    const input = event(jwt);
    input.body = Buffer.from(input.body).toString("base64");
    input.isBase64Encoded = true;
    assert.equal((await handler(input)).statusCode, status);
  }
});

test("bad JSON returns 400 without logging request data", async t => {
  const { handler } = await fixture(t);
  assert.equal((await handler({ body: "private study notes" })).statusCode, 400);
});

test("rejecting unknown keys does not continuously refresh the cache", async t => {
  const { handler, state } = await fixture(t);
  assert.equal((await handler(event(token()))).statusCode, 200);
  for (let i = 0; i < 4; i++) {
    const bad = token({}, rotated, { kid: "unrecognized-" + i });
    assert.equal((await handler(event(bad))).statusCode, 401);
  }
  assert.equal(state.lookups, 2);
  assert.equal((await handler(event(token()))).statusCode, 200);
});

test("reason codes stay in server logs and exclude credentials", async t => {
  const { handler, state } = await fixture(t);
  for (const [jwt, reason] of [
    [undefined, "missing_id_token"], [token({ exp: 1 }), "expired"],
    [token({ aud: "other" }), "wrong_client"],
    [token({}, rotated, { kid: "first" }), "invalid_signature"]
  ]) {
    const result = await handler(event(jwt));
    assert.equal(result.statusCode, 401);
    assert.deepEqual(JSON.parse(result.body), { error: "Invalid or expired session. Sign in again." });
    assert.deepEqual(JSON.parse(state.logs.at(-1)), ["quiz_auth", reason]);
  }
});

test("unusable key sets fail closed without reaching data services", async t => {
  const { handler, state } = await fixture(t);
  state.keys = [];
  assert.equal((await handler(event(token()))).statusCode, 503);
  assert.deepEqual([state.reads, state.requests], [0, 0]);
});
