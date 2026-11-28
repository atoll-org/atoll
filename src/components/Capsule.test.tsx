import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(() => Promise.resolve()),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));

import { Capsule } from "./Capsule";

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
    const { container } = render(<Capsule />);

    expect(screen.getByText("20:13")).toBeInTheDocument();
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("走到下一分钟后时间跟着更新", () => {
    render(<Capsule />);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(screen.getByText("20:14")).toBeInTheDocument();
  });

  it("点击胶囊请求立即展开", () => {
    const { container } = render(<Capsule />);

    fireEvent.click(container.querySelector(".capsule") as Element);

    expect(mocks.invoke).toHaveBeenCalledWith("expand_now");
  });
});
