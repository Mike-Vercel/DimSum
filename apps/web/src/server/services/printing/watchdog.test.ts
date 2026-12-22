import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../../db", () => ({ db: {} }));
vi.mock("../../email", () => ({}));
vi.mock("../../env", () => ({}));
vi.mock("../../logger", () => ({ logger: {} }));
vi.mock("../push", () => ({}));
vi.mock("./agent", () => ({}));

const { watchdogAction, WATCHDOG_SILENCE_MS } = await import("./watchdog");

describe("print watchdog", () => {
  const silent = WATCHDOG_SILENCE_MS + 1;

  it("alerts once when the print computer is silent during service", () => {
    expect(watchdogAction({ silenceMs: silent, alerted: false, live: true })).toBe("alert");
    expect(watchdogAction({ silenceMs: silent, alerted: true, live: true })).toBeNull();
  });

  it("stays quiet while closed (the service sleeps up to 15 minutes)", () => {
    expect(watchdogAction({ silenceMs: 14 * 60_000, alerted: false, live: false })).toBeNull();
  });

  it("does not alert for a short silence", () => {
    expect(watchdogAction({ silenceMs: 60_000, alerted: false, live: true })).toBeNull();
  });

  it("says when it is back, only after an alert", () => {
    expect(watchdogAction({ silenceMs: 20_000, alerted: true, live: true })).toBe("recover");
    expect(watchdogAction({ silenceMs: 20_000, alerted: false, live: true })).toBeNull();
  });
});
