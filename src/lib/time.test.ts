import { describe, expect, it } from "vitest";

import { formatClock, msUntilNextMinute } from "./time";

describe("formatClock", () => {
  it("补零到两位", () => {
    expect(formatClock(new Date(2026, 10, 28, 9, 5))).toBe("09:05");
  });

  it("零点整仍然是 00:00，不是 24:00", () => {
    expect(formatClock(new Date(2026, 10, 28, 0, 0))).toBe("00:00");
  });
});

describe("msUntilNextMinute", () => {
  it("正好整分时等满一分钟才刷新", () => {
    expect(msUntilNextMinute(new Date(2026, 10, 28, 20, 13, 0, 0))).toBe(60_000);
  });

  it("分钟过半时只等剩余部分", () => {
    expect(msUntilNextMinute(new Date(2026, 10, 28, 20, 13, 30, 500))).toBe(29_500);
  });

  it("临近整分时不会退化成 0 导致死循环", () => {
    expect(msUntilNextMinute(new Date(2026, 10, 28, 20, 13, 59, 999))).toBe(1);
  });
});
