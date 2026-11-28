import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(() => Promise.resolve()),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));

import { useCompactWidth } from "./useCompactWidth";

/** jsdom 没有 ResizeObserver，用它记录回调并手动触发一次变更。 */
class FakeResizeObserver {
  static last: FakeResizeObserver | undefined;
  private readonly callback: () => void;

  constructor(callback: () => void) {
    this.callback = callback;
    FakeResizeObserver.last = this;
  }

  observe() {}
  unobserve() {}
  disconnect() {}

  trigger() {
    this.callback();
  }
}

/** 把一个宽度固定的节点接到 hook 上，模拟真实布局结果。 */
function Probe({ measured }: { measured: number }) {
  const ref = useCompactWidth<HTMLDivElement>();
  return (
    <div
      ref={(node) => {
        if (node) {
          node.getBoundingClientRect = () => ({ width: measured }) as DOMRect;
        }
        ref.current = node;
      }}
    />
  );
}

describe("useCompactWidth", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    mocks.invoke.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("量到内容宽度后下发加了内边距的胶囊宽度", () => {
    render(<Probe measured={180} />);

    vi.advanceTimersByTime(200);

    expect(mocks.invoke).toHaveBeenCalledWith("set_compact_width", {
      width: 208,
    });
  });

  it("布局未就绪量到 0 时不下发，免得把胶囊缩成一条缝", () => {
    render(<Probe measured={0} />);

    vi.advanceTimersByTime(200);

    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("宽度没变时重复测量不重复下发", () => {
    render(<Probe measured={180} />);
    vi.advanceTimersByTime(200);
    mocks.invoke.mockClear();

    FakeResizeObserver.last?.trigger();
    vi.advanceTimersByTime(200);

    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("摘要变化导致宽度变化时会再下发一次", () => {
    const view = render(<Probe measured={180} />);
    vi.advanceTimersByTime(200);
    mocks.invoke.mockClear();

    view.rerender(<Probe measured={260} />);
    // 真实环境里尺寸变化由观察器通知，测试里手动触发同一条路径
    FakeResizeObserver.last?.trigger();
    vi.advanceTimersByTime(200);

    expect(mocks.invoke).toHaveBeenCalledWith("set_compact_width", {
      width: 288,
    });
  });
});
