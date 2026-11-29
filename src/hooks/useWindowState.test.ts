import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handler: undefined as ((event: { payload: string }) => void) | undefined,
  invoke: vi.fn((_name: string): Promise<unknown> => Promise.resolve(null)),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: (_name: string, handler: (event: { payload: string }) => void) => {
    mocks.handler = handler;
    return Promise.resolve(() => {});
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));

import { useWindowState } from "./useWindowState";

describe("窗口状态订阅", () => {
  beforeEach(() => {
    mocks.handler = undefined;
    mocks.invoke.mockReset();
    mocks.invoke.mockImplementation(() => Promise.resolve(null));
  });

  it("挂载时采用原生侧的当前状态，而不是默认收起", async () => {
    // WebView 重新加载时机器可能正展开着，只订阅事件会永远停在收起
    mocks.invoke.mockImplementation(() =>
      Promise.resolve("expanded"),
    );

    const { result } = renderHook(() => useWindowState());

    await waitFor(() => expect(result.current).toBe("expanded"));
    expect(mocks.invoke).toHaveBeenCalledWith("window_state");
  });

  it("事件比首帧查询先到时，不被迟到的查询覆盖", async () => {
    let resolveQuery: (value: unknown) => void = () => {};
    mocks.invoke.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveQuery = resolve;
        }),
    );

    const { result } = renderHook(() => useWindowState());
    await waitFor(() => expect(mocks.handler).toBeDefined());

    act(() => {
      mocks.handler?.({ payload: "collapsed" });
    });
    expect(result.current).toBe("collapsed");

    // 查询是挂载那一刻发出的，拿到的可能是事件之前的旧状态
    resolveQuery("expanded");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(result.current).toBe("collapsed");
  });

  it("读到状态后继续跟随事件", async () => {
    mocks.invoke.mockImplementation(() => Promise.resolve("collapsed"));
    const { result } = renderHook(() => useWindowState());
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("window_state"),
    );

    act(() => {
      mocks.handler?.({ payload: "expanded" });
    });

    expect(result.current).toBe("expanded");
  });

  it("查询失败时按收起渲染", async () => {
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.invoke.mockImplementation(() => Promise.reject(new Error("没有运行时")));

    const { result } = renderHook(() => useWindowState());
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalled());

    expect(result.current).toBe("collapsed");
    silence.mockRestore();
  });
});
