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

import type { MediaSnapshot } from "./media";
import {
  getMediaState,
  resetMediaStoreForTests,
  sendMediaControl,
  subscribeMedia,
} from "./mediaStore";

const track: MediaSnapshot = {
  title: "歌名",
  artist: "歌手",
  album: "专辑",
  duration_ms: 200_000,
  position_ms: 1_000,
  status: "playing",
  controls: { play: true, pause: true, next: true, previous: true },
  degraded: false,
};

/** 等到两个 listen 都注册完成（store 里是串行 await）。 */
async function waitForHandlers() {
  await vi.waitFor(() => {
    expect(mocks.handlers.has("atoll://media")).toBe(true);
    expect(mocks.handlers.has("atoll://media-cover")).toBe(true);
  });
}

describe("mediaStore", () => {
  beforeEach(() => {
    mocks.handlers.clear();
    mocks.invoke.mockReset();
    mocks.invoke.mockResolvedValue(null);
    resetMediaStoreForTests();
  });

  it("收到快照事件后更新状态并通知订阅者", async () => {
    const listener = vi.fn();
    subscribeMedia(listener);
    await waitForHandlers();

    mocks.handlers.get("atoll://media")?.({ payload: track });

    expect(getMediaState().snapshot).toEqual(track);
    expect(getMediaState().ready).toBe(true);
    expect(listener).toHaveBeenCalled();
  });

  it("没有会话时快照为 null 而不是空对象", async () => {
    subscribeMedia(() => {});
    await waitForHandlers();

    mocks.handlers.get("atoll://media")?.({ payload: null });

    expect(getMediaState().snapshot).toBeNull();
    expect(getMediaState().ready).toBe(true);
  });

  it("封面走独立通道，不影响快照", async () => {
    subscribeMedia(() => {});
    await waitForHandlers();

    mocks.handlers.get("atoll://media")?.({ payload: track });
    mocks.handlers.get("atoll://media-cover")?.({
      payload: "data:image/png;base64,AAAA",
    });

    expect(getMediaState().cover).toBe("data:image/png;base64,AAAA");
    expect(getMediaState().snapshot).toEqual(track);
  });

  it("事件先到时不被子后来居上的首帧查询覆盖", async () => {
    let resolveSnapshot: (value: unknown) => void = () => {};
    mocks.invoke.mockReturnValue(
      new Promise((resolve) => {
        resolveSnapshot = resolve;
      }),
    );

    subscribeMedia(() => {});
    await waitForHandlers();

    // 实时事件先到
    mocks.handlers.get("atoll://media")?.({ payload: track });
    // 首帧查询随后才返回一条过期的「无会话」
    resolveSnapshot(null);
    await Promise.resolve();

    expect(getMediaState().snapshot).toEqual(track);
  });

  it("订阅只启动一次，多个组件共用同一份状态", async () => {
    subscribeMedia(() => {});
    subscribeMedia(() => {});
    await waitForHandlers();

    // 两条 listen 各注册一次，首帧查询也只发一次
    expect(mocks.invoke.mock.calls.filter(([name]) => name === "media_snapshot")).toHaveLength(1);
  });

  it("订阅失败时退化成无媒体态而不是卡在加载中", async () => {
    mocks.invoke.mockRejectedValue(new Error("ipc down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    subscribeMedia(() => {});
    await waitForHandlers();

    await vi.waitFor(() => expect(getMediaState().ready).toBe(true));
    expect(getMediaState().snapshot).toBeNull();
    spy.mockRestore();
  });

  it("播放控制走 invoke 的按需命令", () => {
    sendMediaControl("next");

    expect(mocks.invoke).toHaveBeenCalledWith("media_control", { action: "next" });
  });
});
