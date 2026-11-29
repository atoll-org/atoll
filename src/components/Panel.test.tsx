import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 媒体模块会订阅媒体事件与读取首帧快照；jsdom 里没有 Tauri 运行时
vi.mock("@tauri-apps/api/core", () => ({
  invoke: () => Promise.resolve(null),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => {}),
}));

import "../locales/i18n";
import {
  ANIMATION_FALLBACK_MARGIN_MS,
  COLLAPSE_MS,
  EXPAND_MS,
} from "../lib/motion";
import { REGISTRY } from "../modules/registry";
import { Panel, type PanelPhase } from "./Panel";

function renderPanel(phase: PanelPhase, overrides: Record<string, unknown> = {}) {
  return render(
    <Panel
      modules={REGISTRY}
      activeId="media"
      onSelect={() => {}}
      phase={phase}
      onAnimationEnd={() => {}}
      onResize={() => {}}
      settingsOpen={false}
      onOpenSettings={() => {}}
      onCloseSettings={() => {}}
      {...overrides}
    />,
  );
}

describe("Panel", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("按注册表渲染 tab 与激活模块内容", () => {
    renderPanel("open");

    expect(screen.getByText("Media")).toBeInTheDocument();
    expect(screen.getByText("No media playing")).toBeInTheDocument();
  });

  it("设置按钮带无障碍名称", () => {
    renderPanel("open");

    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
  });

  it("点 tab 把模块 id 交给宿主", () => {
    const onSelect = vi.fn();
    renderPanel("open", { onSelect });

    fireEvent.click(screen.getByText("Media"));

    expect(onSelect).toHaveBeenCalledWith("media");
  });

  it("点齿轮请求进入设置页", () => {
    const onOpenSettings = vi.fn();
    renderPanel("open", { onOpenSettings });

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("设置页顶掉 tab 栏，只剩返回按钮与标题", () => {
    renderPanel("open", { settingsOpen: true });

    expect(screen.queryByText("Media")).toBeNull();
    expect(screen.getByText("Settings")).toHaveClass("panel__title");
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
  });

  it("设置页里不再渲染模块内容", () => {
    renderPanel("open", { settingsOpen: true });

    expect(screen.queryByText("No media playing")).toBeNull();
    expect(screen.getByText("Launch at login")).toBeInTheDocument();
  });

  it("点返回请求退出设置页", () => {
    const onCloseSettings = vi.fn();
    renderPanel("open", { settingsOpen: true, onCloseSettings });

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(onCloseSettings).toHaveBeenCalledTimes(1);
  });

  it("动画事件丢失时由超时兜底完成展开", () => {
    vi.useFakeTimers();
    const onEnd = vi.fn();
    renderPanel("opening", { onAnimationEnd: onEnd });

    vi.advanceTimersByTime(EXPAND_MS + ANIMATION_FALLBACK_MARGIN_MS - 1);
    expect(onEnd).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("收起走同一套兜底且只上报一次", () => {
    vi.useFakeTimers();
    const onEnd = vi.fn();
    const { rerender } = renderPanel("opening", { onAnimationEnd: onEnd });

    rerender(
      <Panel
        modules={REGISTRY}
        activeId="media"
        onSelect={() => {}}
        phase="closing"
        onAnimationEnd={onEnd}
        onResize={() => {}}
        settingsOpen={false}
        onOpenSettings={() => {}}
        onCloseSettings={() => {}}
      />,
    );
    vi.advanceTimersByTime(COLLAPSE_MS + ANIMATION_FALLBACK_MARGIN_MS - 1);
    expect(onEnd).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
