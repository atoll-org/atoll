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
import { resetSettingsStoreForTests } from "./lib/settingsStore";
import { REGISTRY } from "./modules/registry";

function heightOf(id: string): number {
  return REGISTRY.find((module) => module.id === id)?.expandedHeight ?? 0;
}

describe("App", () => {
  beforeEach(() => {
    localStorage.clear();
    resetSettingsStoreForTests();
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

  /** 切到待办模块并拿到输入框；焦点相关的断言都以它为中心。 */
  async function focusTodoInput() {
    const view = await mountAndExpand();
    fireEvent.click(screen.getByRole("button", { name: "To-do" }));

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

    fireEvent.click(screen.getByRole("button", { name: "Next module" }));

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

  it("收起动画还没播完又展开，重新播展开而不是卡在收起", async () => {
    const { panel } = await mountAndExpand();

    act(() => {
      mocks.handler?.({ payload: "collapsed" });
    });
    await waitFor(() => expect(panel.className).toContain("panel--closing"));

    act(() => {
      mocks.handler?.({ payload: "expanded" });
    });

    // 停在 closing / closed 会让机器与界面彻底脱钩：窗口是面板尺寸，面板却不出现
    await waitFor(() => expect(panel.className).toContain("panel--opening"));
  });

  it("齿轮请求打开独立的设置窗口，而不是在面板里切页", async () => {
    await mountAndExpand();

    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("open_settings"),
    );
    // 面板保持模块视图：设置是另一个窗口的事
    expect(screen.getByText("No media playing")).toBeInTheDocument();
  });

  it("右箭头切到下一个模块，并把窗口高度切到它的声明高度", async () => {
    await mountAndExpand();

    fireEvent.click(screen.getByRole("button", { name: "Next module" }));

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("set_panel_height", {
        height: heightOf("clipboard"),
      }),
    );
    expect(screen.getByText("No clipboard history")).toBeInTheDocument();
  });

  it("从第一个模块往左走回到最后一个，首尾相接", async () => {
    await mountAndExpand();

    fireEvent.click(screen.getByRole("button", { name: "Previous module" }));

    const last = REGISTRY[REGISTRY.length - 1];
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("set_panel_height", {
        height: last.expandedHeight,
      }),
    );
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("点圆点直达指定模块", async () => {
    await mountAndExpand();

    fireEvent.click(screen.getByRole("button", { name: "Clipboard" }));

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("set_panel_height", {
        height: heightOf("clipboard"),
      }),
    );
  });

  it("收起再展开后仍停在原模块", async () => {
    const { container } = await mountAndExpand();
    fireEvent.click(screen.getByRole("button", { name: "Clipboard" }));
    await waitFor(() =>
      expect(screen.getByText("No clipboard history")).toBeInTheDocument(),
    );

    act(() => {
      mocks.handler?.({ payload: "collapsed" });
    });
    await waitFor(() => expect(container.querySelector(".panel")).toBeNull(), {
      timeout: 2000,
    });

    act(() => {
      mocks.handler?.({ payload: "expanded" });
    });

    // 激活模块在会话内记忆（PRD §5.4）
    await waitFor(() =>
      expect(screen.getByText("No clipboard history")).toBeInTheDocument(),
    );
  });
});
