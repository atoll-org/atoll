import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (event: { payload: unknown }) => void>(),
  invoke: vi.fn(
    (_name: string, _args?: unknown): Promise<unknown> => Promise.resolve(null),
  ),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: (name: string, handler: (event: { payload: unknown }) => void) => {
    mocks.handlers.set(name, handler);
    return Promise.resolve(() => {});
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));

import "../locales/i18n";
import {
  DEFAULT_SETTINGS,
  getSettings,
  resetSettingsStoreForTests,
  SETTINGS_EVENT,
  setShowClock,
  subscribeSettings,
} from "./settingsStore";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 订阅一次并等监听注册与首帧查询都出发，之后才能安全地改 mock、派广播。 */
async function subscribe() {
  const unsubscribe = subscribeSettings(() => {});
  await vi.waitFor(() => expect(mocks.handlers.has(SETTINGS_EVENT)).toBe(true));
  await flush();
  return unsubscribe;
}

function broadcast(payload: unknown) {
  mocks.handlers.get(SETTINGS_EVENT)?.({ payload });
}

describe("设置存储", () => {
  beforeEach(() => {
    resetSettingsStoreForTests();
    mocks.handlers.clear();
    mocks.invoke.mockClear();
    mocks.invoke.mockImplementation(() => Promise.resolve(null));
  });

  it("默认值与 Rust 侧 Settings::default 一致", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      language: null,
      autoUpdate: true,
      showClock: true,
      animations: true,
    });
    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("首帧查询回填状态并通知订阅者", async () => {
    mocks.invoke.mockImplementation((name) =>
      name === "settings_get"
        ? Promise.resolve({
            language: "zh-CN",
            autoUpdate: false,
            showClock: false,
            animations: false,
          })
        : Promise.resolve(null),
    );
    const listener = vi.fn();

    subscribeSettings(listener);
    await vi.waitFor(() => expect(getSettings().animations).toBe(false));

    expect(getSettings().language).toBe("zh-CN");
    expect(listener).toHaveBeenCalled();
  });

  it("晚到的首帧查询不覆盖先到的广播", async () => {
    // 广播可能是另一个窗口刚改完的值，比启动时发出的查询新
    let resolveGet: (value: unknown) => void = () => {};
    mocks.invoke.mockImplementation((name) =>
      name === "settings_get"
        ? new Promise((resolve) => {
            resolveGet = resolve;
          })
        : Promise.resolve(null),
    );

    await subscribe();
    broadcast({ language: null, autoUpdate: false, showClock: false, animations: false });
    expect(getSettings().autoUpdate).toBe(false);

    resolveGet({ language: null, autoUpdate: true, showClock: true, animations: true });
    await flush();

    expect(getSettings().autoUpdate).toBe(false);
    expect(getSettings().animations).toBe(false);
  });

  it("缺字段的广播按默认值补齐，不会把状态覆盖成 undefined", async () => {
    await subscribe();

    broadcast({ autoUpdate: false });

    expect(getSettings()).toEqual({ ...DEFAULT_SETTINGS, autoUpdate: false });
  });

  it("空广播被忽略，保持现有状态", async () => {
    await subscribe();
    broadcast({ autoUpdate: false });

    broadcast(null);

    expect(getSettings().autoUpdate).toBe(false);
  });

  it("设置命令成功后用返回值刷新状态", async () => {
    await subscribe();
    mocks.invoke.mockImplementationOnce(() =>
      Promise.resolve({
        language: null,
        autoUpdate: true,
        showClock: false,
        animations: true,
      }),
    );

    const ok = await setShowClock(false);

    expect(ok).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith("settings_set_show_clock", {
      enabled: false,
    });
    expect(getSettings().showClock).toBe(false);
  });

  it("命令失败时返回 false 并保留原值", async () => {
    await subscribe();
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.invoke.mockImplementationOnce(() =>
      Promise.reject(new Error("ipc 挂了")),
    );

    const ok = await setShowClock(false);

    expect(ok).toBe(false);
    expect(getSettings().showClock).toBe(true);
    silence.mockRestore();
  });

  it("多个订阅者只订阅一次后端事件", async () => {
    const first = await subscribe();
    const second = subscribeSettings(() => {});
    await flush();

    expect(
      mocks.invoke.mock.calls.filter(([name]) => name === "settings_get"),
    ).toHaveLength(1);

    first();
    second();
  });

  it("读不到设置时退回默认值，界面不会卡在空状态", async () => {
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.invoke.mockImplementation(() => Promise.reject(new Error("没有运行时")));

    subscribeSettings(() => {});
    await flush();

    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
    silence.mockRestore();
  });
});
