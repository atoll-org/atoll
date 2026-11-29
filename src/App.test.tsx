import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
import { SETTINGS_PANEL_HEIGHT } from "./components/SettingsPanel";
import { REGISTRY } from "./modules/registry";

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

  /** 切到待办 tab 并拿到输入框；焦点相关的断言都以它为中心。 */
  async function focusTodoInput() {
    const view = await mountAndExpand();
    fireEvent.click(screen.getByText("To-do"));

    const input = await waitFor(() => screen.getByRole("textbox"));
    act(() => input.focus());
    return { ...view, input };
  }

  it("焦点落在输入框上时让窗口接管键盘", async () => {
    await focusTodoInput();

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("begin_text_input"),
    );
  });

  it("输入框失焦后退还键盘焦点", async () => {
    const { input } = await focusTodoInput();
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("begin_text_input"),
    );

    act(() => input.blur());

    await waitFor(
      () => expect(mocks.invoke).toHaveBeenCalledWith("end_text_input"),
      { timeout: 2000 },
    );
  });

  it("切走模块时释放，不指望元素卸载会触发 blur", async () => {
    await focusTodoInput();
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("begin_text_input"),
    );

    fireEvent.click(screen.getByText("Clipboard"));

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("end_text_input"),
    );
  });

  it("面板收起时释放键盘焦点", async () => {
    await focusTodoInput();
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("begin_text_input"),
    );

    act(() => {
      mocks.handler?.({ payload: "collapsed" });
    });

    await waitFor(
      () => expect(mocks.invoke).toHaveBeenCalledWith("end_text_input"),
      { timeout: 2000 },
    );
  });

  it("重复的 focusin 不重复下发接管命令", async () => {
    const { input } = await focusTodoInput();
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("begin_text_input"),
    );

    act(() => {
      // 在同一输入框内再点一次也会触发 focusin
      input.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });

    expect(
      mocks.invoke.mock.calls.filter(([name]) => name === "begin_text_input"),
    ).toHaveLength(1);
  });

  it("失焦后马上又聚焦回输入框不触发释放，避免窗口来回抢焦点", async () => {
    const { input } = await focusTodoInput();
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("begin_text_input"),
    );

    act(() => {
      input.blur();
      input.focus();
    });

    // 撤销被推迟了 150ms，等足够久再断言它确实没发生
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(mocks.invoke).not.toHaveBeenCalledWith("end_text_input");
  });

  it("进入设置页把窗口高度切到 320", async () => {
    await mountAndExpand();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("set_panel_height", {
        height: SETTINGS_PANEL_HEIGHT,
      }),
    );
  });

  it("退出设置页恢复模块声明的高度", async () => {
    await mountAndExpand();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    const media = REGISTRY.find((module) => module.id === "media");
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("set_panel_height", {
        height: media?.expandedHeight,
      }),
    );
    expect(screen.getByText("No media playing")).toBeInTheDocument();
  });

  it("收起面板会退出设置页，下次展开回到模块视图", async () => {
    const { container } = await mountAndExpand();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    await waitFor(() => expect(screen.getByText("Settings")).toHaveClass("panel__title"));

    act(() => {
      mocks.handler?.({ payload: "collapsed" });
    });
    await waitFor(() => expect(container.querySelector(".panel")).toBeNull(), {
      timeout: 2000,
    });

    act(() => {
      mocks.handler?.({ payload: "expanded" });
    });

    await waitFor(() =>
      expect(screen.getByText("No media playing")).toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  });
});
