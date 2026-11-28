/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";

import { REGISTRY } from "./registry";

/**
 * 模块契约的源码兜底检查（PRD §5.3）。
 *
 * 「模块不得直连 Tauri」这条约束光靠自觉迟早会被绕过：一次顺手 import 就能
 * 让模块绕过能力代理拿到任意系统权限，而且代码看起来完全正常。
 * 这里把模块目录的源码读进来做静态检查，破了就红。
 */

/** 宿主层文件：模块系统的实现本身，不受「模块不得直连系统」的约束。 */
const HOST_FILES = new Set(["context.tsx", "types.ts", "registry.ts"]);

const sources = import.meta.glob("./**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

/** 模块目录下的非宿主、非测试源码。 */
function moduleSources(): [path: string, source: string][] {
  return Object.entries(sources).filter(([path]) => {
    const relative = path.replace(/^\.\//, "");
    const parts = relative.split("/");
    const file = parts[parts.length - 1] ?? "";
    if (HOST_FILES.has(file) || file.includes(".test.")) {
      return false;
    }
    return true;
  });
}

/** 模块目录名（`./media/index.tsx` → `media`），即模块 id 的来源。 */
function moduleDirectories(): string[] {
  const directories = new Set<string>();
  for (const [path] of moduleSources()) {
    const parts = path.replace(/^\.\//, "").split("/");
    if (parts.length > 1) {
      directories.add(parts[0]);
    }
  }
  return [...directories];
}

describe("模块契约", () => {
  it("扫描到了模块源码，避免 glob 失效后整组检查空转", () => {
    expect(moduleSources().length).toBeGreaterThan(0);
    expect(moduleDirectories().length).toBeGreaterThan(0);
  });

  it("模块不直接接触 Tauri API，系统能力一律走宿主代理", () => {
    const offenders = moduleSources()
      .filter(([, source]) => source.includes("@tauri-apps/"))
      .map(([path]) => path);

    expect(offenders).toEqual([]);
  });

  it("模块不自己开事件监听，实时数据由宿主推送", () => {
    // listen/emit 与 invoke 同理：绕过代理就绕过了能力校验
    const offenders = moduleSources()
      .filter(([, source]) => /\b(?:listen|emit)\s*[<(]/.test(source))
      .map(([path]) => path);

    expect(offenders).toEqual([]);
  });

  it("每个模块目录都注册进了注册表", () => {
    const registered = new Set(REGISTRY.map((module) => module.id));
    const unregistered = moduleDirectories().filter(
      (directory) => !registered.has(directory),
    );

    // 目录名即模块 id：写了组件却忘了注册，界面上永远看不到它
    expect(unregistered).toEqual([]);
  });

  it("注册表里的每个模块都有对应目录", () => {
    const directories = new Set(moduleDirectories());
    const dangling = REGISTRY.map((module) => module.id).filter(
      (id) => !directories.has(id),
    );

    expect(dangling).toEqual([]);
  });
});
