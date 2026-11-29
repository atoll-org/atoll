import { describe, expect, it } from "vitest";

import { takesKeyboardInput } from "./textInput";

function element(tag: string, props: Record<string, unknown> = {}) {
  return Object.assign(document.createElement(tag), props);
}

describe("takesKeyboardInput", () => {
  it("文本输入框需要接管键盘", () => {
    expect(takesKeyboardInput(element("input"))).toBe(true);
    expect(takesKeyboardInput(element("input", { type: "text" }))).toBe(true);
    expect(takesKeyboardInput(element("input", { type: "search" }))).toBe(true);
    expect(takesKeyboardInput(element("textarea"))).toBe(true);
  });

  it("不接收文本的 input 不接管，免得白白抢走前台应用的焦点", () => {
    for (const type of ["checkbox", "radio", "range", "submit", "file"]) {
      expect(takesKeyboardInput(element("input", { type })), type).toBe(false);
    }
  });

  it("普通元素与按钮不接管", () => {
    expect(takesKeyboardInput(element("div"))).toBe(false);
    expect(takesKeyboardInput(element("button"))).toBe(false);
    expect(takesKeyboardInput(element("span"))).toBe(false);
  });

  it("可编辑区域按输入框对待", () => {
    expect(takesKeyboardInput({ tagName: "DIV", isContentEditable: true })).toBe(
      true,
    );
  });

  it("焦点落在非元素节点上时不接管", () => {
    // 焦点回到 body 之外时 target 可能是 null 或 window
    expect(takesKeyboardInput(null)).toBe(false);
    expect(takesKeyboardInput(undefined)).toBe(false);
    expect(takesKeyboardInput("input")).toBe(false);
    expect(takesKeyboardInput({})).toBe(false);
  });
});
