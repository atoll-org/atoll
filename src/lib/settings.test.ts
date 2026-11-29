import { describe, expect, it, beforeEach } from "vitest";

import { LANGUAGE_STORAGE_KEY } from "./language";
import {
  AUTO_UPDATE_STORAGE_KEY,
  loadAutoUpdate,
  readAutoUpdate,
  saveAutoUpdate,
  saveLanguage,
} from "./settings";

describe("readAutoUpdate", () => {
  it("没有存过时默认开启", () => {
    expect(readAutoUpdate(null)).toBe(true);
  });

  it("存过关闭时返回关闭", () => {
    expect(readAutoUpdate("0")).toBe(false);
    expect(readAutoUpdate("false")).toBe(false);
  });

  it("存过开启时返回开启", () => {
    expect(readAutoUpdate("1")).toBe(true);
    expect(readAutoUpdate("true")).toBe(true);
  });

  it("被改坏的值回落到默认值，而不是关掉更新", () => {
    expect(readAutoUpdate("")).toBe(true);
    expect(readAutoUpdate("null")).toBe(true);
    expect(readAutoUpdate("yes")).toBe(true);
  });
});

describe("设置的读写", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("关掉后能读回来", () => {
    saveAutoUpdate(false);

    expect(localStorage.getItem(AUTO_UPDATE_STORAGE_KEY)).toBe("0");
    expect(loadAutoUpdate()).toBe(false);
  });

  it("重新打开后能读回来", () => {
    saveAutoUpdate(false);
    saveAutoUpdate(true);

    expect(loadAutoUpdate()).toBe(true);
  });

  it("没存过时读到默认值", () => {
    expect(loadAutoUpdate()).toBe(true);
  });

  it("语言偏好写进既有的键，与启动时的解析共用一处约定", () => {
    saveLanguage("zh-CN");

    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("zh-CN");
  });
});
