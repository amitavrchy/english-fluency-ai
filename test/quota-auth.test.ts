import { describe, expect, it } from "vitest";
import { signEntitlement, verifyEntitlement } from "../src/auth.js";
import { DailyQuota } from "../src/rate-limit.js";

const secret = "x".repeat(40);

describe("entitlement tokens", () => {
  it("accepts a valid Pro token", async () => {
    expect(await verifyEntitlement(await signEntitlement("u1", secret), secret)).toEqual({ userId: "u1", plan: "pro" });
  });
  it("rejects a token signed with another secret or already expired", async () => {
    expect(await verifyEntitlement(await signEntitlement("u1", "y".repeat(40)), secret)).toBeNull();
    expect(await verifyEntitlement(await signEntitlement("u1", secret, "-1m"), secret)).toBeNull();
    expect(await verifyEntitlement(undefined, secret)).toBeNull();
  });
});

describe("daily quota", () => {
  it("allows the limit, then blocks, and resets the next day", () => {
    let now = new Date("2026-12-03T10:00:00Z");
    const quota = new DailyQuota(2, () => now);
    expect(quota.take("u")).toBe(true);
    expect(quota.take("u")).toBe(true);
    expect(quota.take("u")).toBe(false);
    quota.refund("u");
    expect(quota.remaining("u")).toBe(1);
    now = new Date("2026-12-04T10:00:00Z");
    expect(quota.remaining("u")).toBe(2);
  });
});
