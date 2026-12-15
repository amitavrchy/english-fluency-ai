/**
 * Development helper: prints a Pro entitlement token for testing.
 *   npm run token -- some-user-id
 * In production the backend issues these after payment.
 */
import { signEntitlement } from "../src/auth.js";

const secret = process.env.ENTITLEMENT_SECRET;
if (!secret || secret.length < 32) {
  console.error("Set ENTITLEMENT_SECRET (32+ characters) first, e.g. via `node --env-file=.env`.");
  process.exit(1);
}
const userId = process.argv[2] ?? "dev-user";
console.log(await signEntitlement(userId, secret, "30d"));
