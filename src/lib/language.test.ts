import { describe, expect, it } from "vitest";

import { resolveLanguage } from "./language";

describe("resolveLanguage", () => {
  it("没有偏好时跟随系统语言", () => {
    expect(resolveLanguage("zh-CN", null)).toBe("zh-CN");
    expect(resolveLanguage("en-US", null)).toBe("en");
  });

  it("中文的其它地区变体也按中文处理", () => {
    expect(resolveLanguage("zh-Hans-CN", null)).toBe("zh-CN");
    expect(resolveLanguage("zh-TW", null)).toBe("zh-CN");
  });

  it("系统语言缺失时回落英文", () => {
    expect(resolveLanguage(undefined, null)).toBe("en");
  });

  it("已保存的偏好覆盖系统语言", () => {
    expect(resolveLanguage("en-US", "zh-CN")).toBe("zh-CN");
    expect(resolveLanguage("zh-CN", "en")).toBe("en");
  });

  it("存储值非法时回落系统语言而不是显示原始 key", () => {
    expect(resolveLanguage("zh-CN", "fr")).toBe("zh-CN");
    expect(resolveLanguage("en-US", "")).toBe("en");
  });
});
