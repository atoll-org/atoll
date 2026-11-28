import { describe, expect, it } from "vitest";

import {
  CAPSULE_GAP,
  CAPSULE_MAX_WIDTH,
  CAPSULE_MIN_WIDTH,
  CAPSULE_PADDING_X,
  capsuleContentWidth,
} from "./compact";

describe("capsuleContentWidth", () => {
  it("内容很窄时退到最小宽度", () => {
    // 首批只有图标与时钟，约 60px，加内边距仍不足 140
    expect(capsuleContentWidth(62)).toBe(CAPSULE_MIN_WIDTH);
  });

  it("内容超出上限时钳到最大宽度", () => {
    expect(capsuleContentWidth(900)).toBe(CAPSULE_MAX_WIDTH);
  });

  it("区间内按实测宽度加左右内边距", () => {
    expect(capsuleContentWidth(180)).toBe(180 + CAPSULE_PADDING_X);
  });

  it("实测值取整，避免窗口宽度出现小数", () => {
    expect(capsuleContentWidth(180.4)).toBe(208);
  });

  it("量到 0 时退到最小宽度而不是负值", () => {
    expect(capsuleContentWidth(0)).toBe(CAPSULE_MIN_WIDTH);
    expect(capsuleContentWidth(Number.NaN)).toBe(CAPSULE_MIN_WIDTH);
  });

  it("常量与设计稿一致", () => {
    expect(CAPSULE_MIN_WIDTH).toBe(140);
    expect(CAPSULE_MAX_WIDTH).toBe(320);
    expect(CAPSULE_GAP).toBe(14);
    expect(CAPSULE_PADDING_X).toBe(CAPSULE_GAP * 2);
  });
});
