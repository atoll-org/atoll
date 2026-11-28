import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "../locales/i18n";
import {
  ANIMATION_FALLBACK_MARGIN_MS,
  COLLAPSE_MS,
  EXPAND_MS,
} from "../lib/motion";
import { Panel } from "./Panel";

describe("Panel", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("渲染模块 tab 与空状态", () => {
    render(<Panel phase="open" onAnimationEnd={() => {}} />);

    expect(screen.getByText("Media")).toBeInTheDocument();
    expect(screen.getByText("No media playing")).toBeInTheDocument();
  });

  it("设置按钮带无障碍名称", () => {
    render(<Panel phase="open" onAnimationEnd={() => {}} />);

    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
  });

  it("动画事件丢失时由超时兜底完成展开", () => {
    vi.useFakeTimers();
    const onEnd = vi.fn();
    render(<Panel phase="opening" onAnimationEnd={onEnd} />);

    vi.advanceTimersByTime(EXPAND_MS + ANIMATION_FALLBACK_MARGIN_MS - 1);
    expect(onEnd).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("收起走同一套兜底且只上报一次", () => {
    vi.useFakeTimers();
    const onEnd = vi.fn();
    const { rerender } = render(<Panel phase="opening" onAnimationEnd={onEnd} />);

    rerender(<Panel phase="closing" onAnimationEnd={onEnd} />);
    vi.advanceTimersByTime(COLLAPSE_MS + ANIMATION_FALLBACK_MARGIN_MS - 1);
    expect(onEnd).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
