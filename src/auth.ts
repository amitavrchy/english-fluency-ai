import { jwtVerify, SignJWT } from "jose";

export interface Entitlement {
  userId: string;
  plan: "pro";
}

const ISSUER = "english-fluency-backend";
const AUDIENCE = "english-fluency-ai";

const key = (secret: string) => new TextEncoder().encode(secret);

/**
 * Verifies a Pro entitlement token (HS256). The backend issues it after payment with
 * `sub` = user id, `plan` = "pro" and a short expiry. Returns null when the token is
 * missing, invalid, expired or not Pro.
 */
export async function verifyEntitlement(token: string | undefined, secret: string): Promise<Entitlement | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(secret), { issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"] });
    if (payload.plan !== "pro" || typeof payload.sub !== "string" || !payload.sub) return null;
    return { userId: payload.sub, plan: "pro" };
  } catch {
    return null;
  }
}

/** Used by the backend (and the dev `npm run token` script) to issue tokens. */
export function signEntitlement(userId: string, secret: string, expiresIn = "1h"): Promise<string> {
  return new SignJWT({ plan: "pro" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key(secret));
}
