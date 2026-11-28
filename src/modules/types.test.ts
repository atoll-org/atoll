import { describe, expect, it } from "vitest";

import { validateModules, type ModuleDefinition } from "./types";

const Empty = () => null;

function module(overrides: Partial<ModuleDefinition> = {}): ModuleDefinition {
  return {
    id: "demo",
    name: { zh: "示例", en: "Demo" },
    icon: Empty,
    accent: "--accent-media",
    compactSummary: Empty,
    component: Empty,
    capabilities: ["window.resize"],
    expandedHeight: 100,
    ...overrides,
  };
}

describe("validateModules", () => {
  it("合法注册表没有问题", () => {
    expect(validateModules([module()])).toEqual([]);
  });

  it("id 重复会被报出来", () => {
    const problems = validateModules([module(), module()]);

    expect(problems).toContain("模块 id 重复：demo");
  });

  it("声明宿主没有的能力会失败", () => {
    const problems = validateModules([
      module({ capabilities: ["media.read", "root.everything" as never] }),
    ]);

    expect(problems.some((p) => p.includes("root.everything"))).toBe(true);
  });

  it("expandedHeight 必须为正数", () => {
    expect(
      validateModules([module({ expandedHeight: 0 })]).some((p) =>
        p.includes("expandedHeight"),
      ),
    ).toBe(true);
    expect(
      validateModules([module({ expandedHeight: Number.NaN })]).some((p) =>
        p.includes("expandedHeight"),
      ),
    ).toBe(true);
  });

  it("双语名称缺一半也算不完整", () => {
    const problems = validateModules([module({ name: { zh: "示例", en: " " } })]);

    expect(problems).toContain("demo 的双语名称不完整");
  });

  it("多个问题一次报全，不用改一条跑一次", () => {
    const problems = validateModules([
      module({ id: "a", expandedHeight: -1 }),
      module({ id: "b", name: { zh: "", en: "" } }),
    ]);

    expect(problems).toHaveLength(2);
  });
});
