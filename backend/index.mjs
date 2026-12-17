import { createPublicKey, verify } from "node:crypto";
import {
  DynamoDBClient,
  GetItemCommand
} from "@aws-sdk/client-dynamodb";

const dynamodb = new DynamoDBClient({
  region: "us-east-2"
});

const CREDIT_TABLE = "estudioso-credits";
const ISSUER =
  "https://cognito-idp.us-east-2.amazonaws.com/us-east-2_cdV52773x";

const CLIENT_ID = "3rnfhleib6217ns4gdoit1edb1";

let cachedKeys = new Map();
let keysExpireAt = 0;
let nextMissRefresh = 0;

class InvalidSession extends Error {}

async function signingKey(kid) {
  const expired = Date.now() >= keysExpireAt;
  const miss = !cachedKeys.has(kid);
  // Refresh once on rotation, but limit forced fetches for unknown key IDs.
  if (expired || (miss && Date.now() >= nextMissRefresh)) {
    const response = await fetch(
      `${ISSUER}/.well-known/jwks.json`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!response.ok) throw new Error("Signing keys unavailable");
    const { keys } = await response.json();
    const updated = new Map();
    for (const key of keys) {
      if (key.kty === "RSA" && key.alg === "RS256" && key.use === "sig" &&
          typeof key.kid === "string") {
        updated.set(key.kid, createPublicKey({ key, format: "jwk" }));
      }
    }
    if (!updated.size) throw new Error("No usable signing keys");
    cachedKeys = updated;
    keysExpireAt = Date.now() + 300000;
    if (!cachedKeys.has(kid)) nextMissRefresh = Date.now() + 10000;
  }
  if (!cachedKeys.has(kid)) throw new InvalidSession("unknown_key");
  return cachedKeys.get(kid);
}

function decodePart(value) {
  try {
    const part = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (part && typeof part === "object" && !Array.isArray(part)) return part;
  } catch {
    // Parser errors can include parts of the token. Never propagate them.
  }
  throw new InvalidSession("malformed_token");
}

async function verifyIdentity(token) {
  if (!token) throw new InvalidSession("missing_id_token");
  if (typeof token !== "string" || token.length > 16000) throw new InvalidSession("malformed_token");

  const parts = token.split(".");

  if (parts.length !== 3 || parts.some(part => !/^[a-zA-Z0-9_-]+$/.test(part))) {
    throw new InvalidSession("malformed_token");
  }

  const [headerPart, payloadPart, signaturePart] = parts;

  const header = decodePart(headerPart);

  if (header.alg !== "RS256" ||
      typeof header.kid !== "string") {
    throw new InvalidSession("invalid_header");
  }

  const publicKey = await signingKey(header.kid);

  const valid = verify(
    "RSA-SHA256",
    Buffer.from(`${headerPart}.${payloadPart}`),
    publicKey,
    Buffer.from(signaturePart, "base64url")
  );

  if (!valid) {
    throw new InvalidSession("invalid_signature");
  }

  const claims = decodePart(payloadPart);
  const now = Math.floor(Date.now() / 1000);

  if (claims.iss !== ISSUER) throw new InvalidSession("wrong_issuer");
  if (claims.token_use !== "id") throw new InvalidSession("wrong_token_type");
  if (claims.aud !== CLIENT_ID) throw new InvalidSession("wrong_client");
  if (!Number.isFinite(claims.exp) || claims.exp <= now) throw new InvalidSession("expired");
  if (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now)) {
    throw new InvalidSession("not_yet_valid");
  }
  if (typeof claims.sub !== "string" || !claims.sub) {
    throw new InvalidSession("missing_subject");
  }

  return claims.sub;
}
export const handler = async (event) => {
  const respond = (statusCode, data) => ({
    statusCode,
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(data)
  });

  try {
    const method = event.requestContext?.http?.method;

    if (method && method !== "POST") {
      return respond(405, { error: "Method not allowed" });
    }

    let body = event.body === undefined ? event : event.body;
    if (typeof body === "string") {
      try {
        if (event.isBase64Encoded === true) body = Buffer.from(body, "base64").toString("utf8");
        body = JSON.parse(body);
      } catch {
        return respond(400, { error: "Invalid JSON body" });
      }
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond(400, { error: "Invalid request body" });
    }

    let userId;
    try {
      userId = await verifyIdentity(body.idToken);
    } catch (error) {
      if (!(error instanceof InvalidSession)) {
        console.error("quiz_auth", "verification_unavailable");
        return respond(503, { error: "Sign-in verification temporarily unavailable. Try again shortly." });
      }
      console.warn("quiz_auth", error.message);
      return respond(401, { error: "Invalid or expired session. Sign in again." });
    }

    await dynamodb.send(new GetItemCommand({
      TableName: CREDIT_TABLE,
      Key: {
        userId: { S: userId },
        recordType: { S: "ACCOUNT" }
      },
      ConsistentRead: true
    }));
    const prompt = body.messages?.[0]?.content;

    if (typeof prompt !== "string" ||
        prompt.length < 20 ||
        prompt.length > 30000) {
      return respond(400, { error: "Invalid quiz request" });
    }

    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      return respond(500, {
        error: "API key is not configured"
      });
    }

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "openai/gpt-oss-120b",
          messages: [
            { role: "user", content: prompt }
          ],
          temperature: 0.25,
          max_completion_tokens: 4096,
          reasoning_format: "hidden",
          response_format: { type: "json_object" }
        }),
        signal: AbortSignal.timeout(25000)
      }
    );

    if (!response.ok) {
      console.error("Groq status:", response.status);
      return respond(502, {
        error: "AI generation failed"
      });
    }

    return respond(200, await response.json());

  } catch {
    console.error("quiz_request_failed");

    return respond(500, {
      error: "Unable to generate quiz"
    });
  }
};
