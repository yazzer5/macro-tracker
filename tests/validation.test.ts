import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseDate, parseMealTime } from "../lib/validation";

describe("meal times", () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-01-02T12:00:00Z") }));
  afterEach(() => void vi.useRealTimers());

  it("accepts now and the past, whatever zone the time is written in", () => {
    expect(parseMealTime("2026-01-02T12:00:00Z")).toBe("2026-01-02T12:00:00.000Z");
    expect(parseMealTime("2026-01-02T23:00:00+11:00")).toBe("2026-01-02T12:00:00.000Z");
    expect(parseMealTime("2024-05-01T08:00:00Z")).toBe("2024-05-01T08:00:00.000Z");
  });

  it("allows for a device clock that runs a little fast", () => {
    expect(parseMealTime("2026-01-02T12:10:00Z")).toBe("2026-01-02T12:10:00.000Z");
  });

  it("refuses the future", () => {
    expect(() => parseMealTime("2026-01-02T12:16:00Z")).toThrow("future");
    expect(() => parseMealTime("2026-01-03T12:00:00Z")).toThrow("future");
    expect(() => parseMealTime("soon")).toThrow("isn't valid");
  });

  it("still lets a list run to the end of the day", () => {
    expect(parseDate("2026-01-03T00:00:00Z")).toBe("2026-01-03T00:00:00.000Z");
  });
});
