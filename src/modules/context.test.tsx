import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createModuleApi, ModuleProvider, useAtollModule } from "./context";
import type { ModuleDefinition } from "./types";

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
    expandedHeight: 160,
    ...overrides,
  };
}

describe("createModuleApi", () => {
  it("can 只对已声明的能力返回真", () => {
    const api = createModuleApi(module({ capabilities: ["media.read"] }), vi.fn());

    expect(api.can("media.read")).toBe(true);
    expect(api.can("clipboard.write")).toBe(false);
  });

  it("resize 被钳在声明高度以内", () => {
    const onResize = vi.fn();
    const api = createModuleApi(module({ expandedHeight: 160 }), onResize);

    api.resize(999);
    expect(onResize).toHaveBeenLastCalledWith(160);
  });

  it("负数高度被钳到零", () => {
    const onResize = vi.fn();
    const api = createModuleApi(module(), onResize);

    api.resize(-40);
    expect(onResize).toHaveBeenLastCalledWith(0);
  });

  it("未声明 window.resize 时不会真的改高度", () => {
    const onResize = vi.fn();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const api = createModuleApi(module({ capabilities: ["todo.read"] }), onResize);

    api.resize(120);

    expect(onResize).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("useAtollModule", () => {
  it("在 Provider 内返回宿主接口", () => {
    const api = createModuleApi(module(), vi.fn());

    function Probe() {
      const host = useAtollModule();
      return <span>{host.id}</span>;
    }

    render(
      <ModuleProvider value={api}>
        <Probe />
      </ModuleProvider>,
    );

    expect(screen.getByText("demo")).toBeInTheDocument();
  });

  it("在 Provider 外调用直接抛错，而不是拿到 undefined 后静默崩在别处", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    function Probe() {
      useAtollModule();
      return null;
    }

    expect(() => render(<Probe />)).toThrow(/只能在模块组件内调用/);
    error.mockRestore();
  });
});
