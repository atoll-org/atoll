import { describe, expect, it } from "vitest";

import { formatDuration, progressAt, progressRatio } from "./media";

const base = { position_ms: 30_000, status: "playing" as const, duration_ms: 200_000 };

describe("formatDuration", () => {
  it("按分秒格式化", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(9_000)).toBe("0:09");
    expect(formatDuration(65_000)).toBe("1:05");
    expect(formatDuration(225_000)).toBe("3:45");
  });

  it("超过一小时才补小时位", () => {
    expect(formatDuration(3_600_000)).toBe("1:00:00");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
  });

  it("异常值不产生 NaN 文案", () => {
    expect(formatDuration(-1)).toBe("0:00");
    expect(formatDuration(Number.NaN)).toBe("0:00");
  });
});

describe("progressAt", () => {
  it("播放中按经过时间外推", () => {
    expect(progressAt(base, 10_000)).toBe(40_000);
  });

  it("暂停时位置不前进", () => {
    expect(progressAt({ ...base, status: "paused" }, 10_000)).toBe(30_000);
  });

  it("外推不会超过总时长", () => {
    expect(progressAt(base, 10_000_000)).toBe(200_000);
  });

  it("时长未知时不封顶，但不会为负", () => {
    expect(progressAt({ ...base, duration_ms: 0 }, 10_000)).toBe(40_000);
    expect(progressAt({ position_ms: 0, status: "playing", duration_ms: 0 }, -5)).toBe(0);
  });
});

describe("progressRatio", () => {
  it("按时长算比例", () => {
    expect(progressRatio(base, 10_000)).toBeCloseTo(0.2);
  });

  it("时长未知时不画假进度", () => {
    expect(progressRatio({ ...base, duration_ms: 0 }, 10_000)).toBe(0);
  });

  it("比例封顶在 1", () => {
    expect(progressRatio(base, 10_000_000)).toBe(1);
  });
});
