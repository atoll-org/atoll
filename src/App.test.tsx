import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handler: undefined as ((event: { payload: string }) => void) | undefined,
  invoke: vi.fn((_command: string, _args?: unknown) => Promise.resolve()),
}));

// 只接管窗口状态通道：媒体通道的监听由各自的 store 处理，混在一起会互相覆盖
vi.mock("@tauri-apps/api/event", () => ({
  listen: (name: string, handler: (event: { payload: string }) => void) => {
    if (name === "atoll://state") {
      mocks.handler = handler;
    }
    return Promise.resolve(() => {});
  },
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));

import App from "./App";
import "./locales/i18n";

describe("App", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.invoke.mockClear();
  });

  async function mountAndExpand() {
    const view = render(<App />);
    await waitFor(() => expect(mocks.handler).toBeDefined());

    act(() => {
      mocks.handler?.({ payload: "expanded" });
    });

    const panel = await waitFor(() => {
      const element = view.container.querySelector(".panel");
      expect(element).not.toBeNull();
      return element as HTMLElement;
    });

    return { ...view, panel };
  }

  it("收到展开事件后渲染面板", async () => {
    await mountAndExpand();

    expect(screen.getByText("No media playing")).toBeInTheDocument();
  });

  it("展开阶段不通知窗口缩回", async () => {
    await mountAndExpand();

    expect(mocks.invoke).not.toHaveBeenCalledWith("commit_collapse");
  });

  it("收起动画播完才通知窗口缩回胶囊", async () => {
    const { panel } = await mountAndExpand();

    act(() => {
      mocks.handler?.({ payload: "collapsed" });
    });

    await waitFor(() => expect(panel.className).toContain("closing"), {
      timeout: 2000,
    });
    expect(mocks.invoke).not.toHaveBeenCalledWith("commit_collapse");

    await waitFor(
      () => expect(mocks.invoke).toHaveBeenCalledWith("commit_collapse"),
      { timeout: 2000 },
    );
  });

  it("收起完成后面板卸载，只剩胶囊", async () => {
    const { panel, container } = await mountAndExpand();

    act(() => {
      mocks.handler?.({ payload: "collapsed" });
    });
    await waitFor(() => expect(panel.className).toContain("closing"), {
      timeout: 2000,
    });

    await waitFor(() => expect(container.querySelector(".panel")).toBeNull(), {
      timeout: 2000,
    });
    expect(container.querySelector(".capsule")).not.toBeNull();
  });
});
