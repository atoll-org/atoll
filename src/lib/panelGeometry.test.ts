import { describe, expect, it } from "vitest";

import geometrySource from "../../src-tauri/src/platform/geometry.rs?raw";
import {
  CAPSULE_HEIGHT,
  FOOTER_HEIGHT,
  HEADER_HEIGHT,
  PANEL_WIDTH,
  panelTotalHeight,
} from "./panelGeometry";

/**
 * 前缀常量必须与 Rust 侧一致。
 *
 * 两边各存一份是刻意的（渲染首帧不该等一次 IPC），代价是可能改一边忘另一边。
 * 这里直接读 `geometry.rs` 把数字对齐，漏改会在这里红，而不是在真机上错位。
 */
function rustConstant(name: string): number {
  const match = geometrySource.match(
    new RegExp(`pub const ${name}: f64 = ([0-9.]+);`),
  );
  if (!match) {
    throw new Error(`geometry.rs 里找不到 ${name}`);
  }
  return Number(match[1]);
}

describe("面板几何", () => {
  it("前端常量与 Rust 侧逐个相等", () => {
    expect(PANEL_WIDTH).toBe(rustConstant("PANEL_WIDTH"));
    expect(HEADER_HEIGHT).toBe(rustConstant("HEADER_HEIGHT"));
    expect(FOOTER_HEIGHT).toBe(rustConstant("FOOTER_HEIGHT"));
    expect(CAPSULE_HEIGHT).toBe(rustConstant("CAPSULE_HEIGHT"));
  });

  it("总高度等于信息栏、内容与圆点三段之和", () => {
    expect(panelTotalHeight(148)).toBe(HEADER_HEIGHT + 148 + FOOTER_HEIGHT);
  });

  it("胶囊高度远小于面板，变形才有可见的纵向跨度", () => {
    expect(CAPSULE_HEIGHT).toBeLessThan(panelTotalHeight(148) / 2);
  });
});
