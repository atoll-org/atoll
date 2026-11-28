import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(() => Promise.resolve()),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));

// 媒体摘要会订阅媒体事件通道；jsdom 里没有 Tauri 运行时，给一个静默的监听
vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => {}),
}));

import { Capsule } from "./Capsule";
import { mediaModule } from "../modules/media";
import type { ModuleDefinition } from "../modules/types";

describe("Capsule", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 28, 20, 13, 0, 0));
    mocks.invoke.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("紧凑态显示当前时间与媒体图标", () => {
    const { container } = render(<Capsule module={mediaModule} />);

    expect(screen.getByText("20:13")).toBeInTheDocument();
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("走到下一分钟后时间跟着更新", () => {
    render(<Capsule module={mediaModule} />);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(screen.getByText("20:14")).toBeInTheDocument();
  });

  it("点击胶囊请求立即展开", () => {
    const { container } = render(<Capsule module={mediaModule} />);

    fireEvent.click(container.querySelector(".capsule") as Element);

    expect(mocks.invoke).toHaveBeenCalledWith("expand_now");
  });

  it("模块摘要为空时不渲染摘要段", () => {
    const { container } = render(<Capsule module={mediaModule} />);

    // 媒体模块第四批才接数据，现在只留图标与时钟
    expect(container.querySelector(".capsule__content")?.children).toHaveLength(
      2,
    );
  });

  it("有摘要的模块会把它渲染在图标与时钟之间", () => {
    const withSummary: ModuleDefinition = {
      ...mediaModule,
      id: "demo",
      compactSummary: () => <span>歌名 · 歌手</span>,
    };

    const { container } = render(<Capsule module={withSummary} />);

    const content = container.querySelector(".capsule__content");
    expect(screen.getByText("歌名 · 歌手")).toBeInTheDocument();
    // 顺序：图标、摘要、时钟 —— 摘要必须在时钟之前
    expect(content?.children[1]).toHaveTextContent("歌名 · 歌手");
    expect(content?.children[2]).toHaveTextContent("20:13");
  });
});
