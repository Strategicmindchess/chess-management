import { afterEach, expect, it, vi } from "vitest";
import { sessionPay } from "@/lib/session-rules";

const demo = {
  kind: "DEMO",
  fee: 125,
  connection: "CONNECTED",
  conversion: "CONVERTED",
  completedAt: new Date("2026-01-01T06:00:00Z"),
};

afterEach(() => vi.unstubAllEnvs());

it("keeps unheld and incomplete conversions out of payout", () => {
  for (const state of [
    { ...demo, connection: "DEMO_NOT_HELD" },
    { ...demo, completedAt: null },
  ]) {
    expect(sessionPay(state).payoutAmount).toBe(0);
  }
});

it("recomputes a reviewed payout from the applicable rate on every retry", () => {
  vi.stubEnv("DEMO_CONVERTED_FEE", "420");
  const expected = { payoutAmount: 420, payoutStatus: "Earned" };
  expect(sessionPay(demo)).toEqual(expected);
  expect(sessionPay(demo)).toEqual(expected);
  expect(sessionPay({ ...demo, conversion: "NOT_CONVERTED" })).toEqual({
    payoutAmount: 125,
    payoutStatus: "Earned",
  });
});

it("defaults blank converted-fee configuration to the standard fee", () => {
  vi.stubEnv("DEMO_CONVERTED_FEE", "");
  expect(sessionPay(demo)).toEqual({ payoutAmount: 400, payoutStatus: "Earned" });
});
