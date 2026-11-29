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
import {
  CAPSULE_HEIGHT,
  PANEL_WIDTH,
  panelTotalHeight,
} from "../lib/panelGeometry";
import { REGISTRY } from "../modules/registry";
import { Panel, type PanelPhase } from "./Panel";

const MEDIA_HEIGHT =
  REGISTRY.find((module) => module.id === "media")?.expandedHeight ?? 0;

function renderPanel(phase: PanelPhase, overrides: Record<string, unknown> = {}) {
  return render(
    <Panel
      modules={REGISTRY}
      activeId="media"
      onSelect={() => {}}
      onStep={() => {}}
      phase={phase}
      onAnimationEnd={() => {}}
      onResize={() => {}}
      onOpenSettings={() => {}}
      compactWidth={200}
      contentHeight={MEDIA_HEIGHT}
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

  it("渲染激活模块的内容", () => {
    renderPanel("open");

    expect(screen.getByText("No media playing")).toBeInTheDocument();
  });

  it("顶部信息栏显示日期与时钟", () => {
    const { container } = renderPanel("open");

    // 日期与时间都交给 Intl / formatClock，不在这里重复它们的格式
    expect(container.querySelector(".panel__date")?.textContent).not.toBe("");
    expect(container.querySelector(".panel__clock")?.textContent).toMatch(
      /^\d{2}:\d{2}$/,
    );
  });

  it("齿轮带无障碍名称并请求打开设置窗口", () => {
    const onOpenSettings = vi.fn();
    renderPanel("open", { onOpenSettings });

    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("每个模块一个圆点，当前模块被标出", () => {
    renderPanel("open");

    const dots = REGISTRY.map((module) =>
      screen.getByRole("button", { name: module.name.en }),
    );
    expect(dots).toHaveLength(REGISTRY.length);
    expect(screen.getByRole("button", { name: "Media" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("button", { name: "To-do" })).toHaveAttribute(
      "aria-current",
      "false",
    );
  });

  it("点圆点把模块 id 交给宿主", () => {
    const onSelect = vi.fn();
    renderPanel("open", { onSelect });

    fireEvent.click(screen.getByRole("button", { name: "Clipboard" }));

    expect(onSelect).toHaveBeenCalledWith("clipboard");
  });

  it("左右箭头分别请求前一个与后一个", () => {
    const onStep = vi.fn();
    renderPanel("open", { onStep });

    fireEvent.click(screen.getByRole("button", { name: "Previous module" }));
    fireEvent.click(screen.getByRole("button", { name: "Next module" }));

    expect(onStep.mock.calls).toEqual([[-1], [1]]);
  });

  it("横向变形起点取胶囊实测宽度与面板宽度之比", () => {
    const { container } = renderPanel("open", { compactWidth: 228 });

    const style = (container.querySelector(".panel") as HTMLElement).style;
    expect(
      Number(style.getPropertyValue("--morph-x")),
    ).toBeCloseTo(228 / PANEL_WIDTH, 6);
  });

  it("纵向变形起点取胶囊高度与面板总高度之比", () => {
    const { container } = renderPanel("open");

    const style = (container.querySelector(".panel") as HTMLElement).style;
    expect(Number(style.getPropertyValue("--morph-y"))).toBeCloseTo(
      CAPSULE_HEIGHT / panelTotalHeight(MEDIA_HEIGHT),
      6,
    );
  });

  it("宽度不在合理区间时比例钳在 1，不做反向缩放", () => {
    // 首帧 compactWidth 还是 0，比例退化成 0 会让面板从一条线长出来，用 1 兜底
    const unmeasured = renderPanel("open", { compactWidth: 0 });
    expect(
      Number(
        (unmeasured.container.querySelector(".panel") as HTMLElement).style.getPropertyValue(
          "--morph-x",
        ),
      ),
    ).toBe(1);
    unmeasured.unmount();

    const overwide = renderPanel("open", { compactWidth: PANEL_WIDTH * 2 });
    const style = (overwide.container.querySelector(".panel") as HTMLElement)
      .style;

    expect(Number(style.getPropertyValue("--morph-x"))).toBe(1);
  });

  it("展开与收起使用各自的时长变量", () => {
    const { container, rerender } = renderPanel("opening");
    const style = () => (container.querySelector(".panel") as HTMLElement).style;

    expect(style().getPropertyValue("--duration-panel")).toBe(`${EXPAND_MS}ms`);

    rerender(
      <Panel
        modules={REGISTRY}
        activeId="media"
        onSelect={() => {}}
        onStep={() => {}}
        phase="closing"
        onAnimationEnd={() => {}}
        onResize={() => {}}
        onOpenSettings={() => {}}
        compactWidth={200}
        contentHeight={MEDIA_HEIGHT}
      />,
    );

    expect(style().getPropertyValue("--duration-panel")).toBe(
      `${COLLAPSE_MS}ms`,
    );
  });

  it("面板盒子按自身尺寸写死，不跟窗口走", () => {
    // 窗口尺寸是异步改的；面板若按窗口铺满，动画头几帧会按胶囊尺寸排一次版，
    // 随窗口变大再排一次——那一步横向生长就是被叠加上去的「旧动画」
    const { container } = renderPanel("open");
    const style = (container.querySelector(".panel") as HTMLElement).style;

    expect(style.getPropertyValue("--panel-width")).toBe(`${PANEL_WIDTH}px`);
    expect(style.getPropertyValue("--panel-height")).toBe(
      `${panelTotalHeight(MEDIA_HEIGHT)}px`,
    );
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
        onStep={() => {}}
        phase="closing"
        onAnimationEnd={onEnd}
        onResize={() => {}}
        onOpenSettings={() => {}}
        compactWidth={200}
        contentHeight={MEDIA_HEIGHT}
      />,
    );
    vi.advanceTimersByTime(COLLAPSE_MS + ANIMATION_FALLBACK_MARGIN_MS - 1);
    expect(onEnd).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
