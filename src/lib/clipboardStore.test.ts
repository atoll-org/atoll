import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (event: { payload: unknown }) => void>(),
  invoke: vi.fn<(command: string, args?: unknown) => Promise<unknown>>(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: (name: string, handler: (event: { payload: unknown }) => void) => {
    mocks.handlers.set(name, handler);
    return Promise.resolve(() => {});
  },
}));

import type { ClipItem } from "./clipboardStore";
import {
  clearClipboard,
  copyClipItem,
  getClipboardState,
  resetClipboardStoreForTests,
  subscribeClipboard,
} from "./clipboardStore";

const items: ClipItem[] = [
  { id: 2, text: "第二条", created_at: 20 },
  { id: 1, text: "第一条", created_at: 10 },
];

async function waitForHandler() {
  await vi.waitFor(() => {
    expect(mocks.handlers.has("atoll://clipboard")).toBe(true);
  });
}

describe("clipboardStore", () => {
  beforeEach(() => {
    mocks.handlers.clear();
    mocks.invoke.mockReset();
    mocks.invoke.mockResolvedValue([]);
    resetClipboardStoreForTests();
  });

  it("收到列表事件后更新状态并通知订阅者", async () => {
    const listener = vi.fn();
    subscribeClipboard(listener);
    await waitForHandler();

    mocks.handlers.get("atoll://clipboard")?.({ payload: items });

    expect(getClipboardState().items).toEqual(items);
    expect(getClipboardState().ready).toBe(true);
    expect(listener).toHaveBeenCalled();
  });

  it("事件载荷缺失时按空列表处理", async () => {
    subscribeClipboard(() => {});
    await waitForHandler();

    mocks.handlers.get("atoll://clipboard")?.({ payload: null });

    expect(getClipboardState().items).toEqual([]);
  });

  it("事件先到时不被迟到的首帧查询覆盖", async () => {
    let resolveItems: (value: unknown) => void = () => {};
    mocks.invoke.mockReturnValue(
      new Promise((resolve) => {
        resolveItems = resolve;
      }),
    );

    subscribeClipboard(() => {});
    await waitForHandler();

    mocks.handlers.get("atoll://clipboard")?.({ payload: items });
    resolveItems([]);
    await Promise.resolve();

    expect(getClipboardState().items).toEqual(items);
  });

  it("订阅只启动一次", async () => {
    subscribeClipboard(() => {});
    subscribeClipboard(() => {});
    await waitForHandler();

    expect(
      mocks.invoke.mock.calls.filter(([name]) => name === "clipboard_items"),
    ).toHaveLength(1);
  });

  it("订阅失败时退化成空历史而不是卡在加载中", async () => {
    mocks.invoke.mockRejectedValue(new Error("ipc down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    subscribeClipboard(() => {});
    await waitForHandler();

    await vi.waitFor(() => expect(getClipboardState().ready).toBe(true));
    expect(getClipboardState().items).toEqual([]);
    spy.mockRestore();
  });

  it("复制带上记录 id 并返回结果", async () => {
    mocks.invoke.mockResolvedValue(true);

    await expect(copyClipItem(7)).resolves.toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith("clipboard_copy", { id: 7 });
  });

  it("复制失败返回 false 而不是抛出，前端据此不给反馈", async () => {
    mocks.invoke.mockRejectedValue(new Error("clipboard busy"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(copyClipItem(7)).resolves.toBe(false);
    spy.mockRestore();
  });

  it("清空走独立命令", async () => {
    await clearClipboard();

    expect(mocks.invoke).toHaveBeenCalledWith("clipboard_clear");
  });
});
