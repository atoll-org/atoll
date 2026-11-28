import { describe, expect, it } from "vitest";

import en from "./en.json";
import zhCN from "./zh-CN.json";

function flatten(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) {
    return [prefix];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    flatten(child, prefix === "" ? key : `${prefix}.${key}`),
  );
}

function valueAt(tree: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((node, key) => {
    if (typeof node !== "object" || node === null) {
      return undefined;
    }
    return (node as Record<string, unknown>)[key];
  }, tree);
}

describe("语言包", () => {
  it("中英键集完全对齐", () => {
    expect(flatten(en).sort()).toEqual(flatten(zhCN).sort());
  });

  it("没有空文案", () => {
    for (const [name, tree] of [
      ["en", en],
      ["zh-CN", zhCN],
    ] as const) {
      for (const key of flatten(tree)) {
        const value = valueAt(tree, key);
        expect(typeof value, `${name} 的 ${key} 必须是字符串`).toBe("string");
        expect(String(value).trim(), `${name} 的 ${key} 不能为空`).not.toBe("");
      }
    }
  });
});
