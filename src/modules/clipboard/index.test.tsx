import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "../../locales/i18n";
import type { ClipItem } from "../../lib/clipboardStore";
import type { ClipboardAccess } from "../context";

const mocks = vi.hoisted(() => ({
  clipboard: {
    state: { items: [] as ClipItem[], ready: true },
    copy: vi.fn<(id: number) => Promise<boolean>>(),
    clear: vi.fn(),
  } satisfies ClipboardAccess,
}));

vi.mock("../context", () => ({
  useAtollClipboard: () => mocks.clipboard,
  useAtollModule: () => ({
    id: "clipboard",
    capabilities: ["clipboard.read", "clipboard.write"],
    can: () => true,
    resize: () => {},
  }),
}));

import { clipboardModule } from "./index";

const Panel = clipboardModule.component;
const Summary = clipboardModule.compactSummary;

const now = Date.now();

const threeItems: ClipItem[] = [
  { id: 3, text: "第三条：刚刚复制的", created_at: now - 1_000 },
  { id: 2, text: "第二条：三分钟前复制的", created_at: now - 3 * 60_000 },
  { id: 1, text: "第一条：两小时前复制的", created_at: now - 2 * 3_600_000 },
];

function setItems(items: ClipItem[]) {
  mocks.clipboard.state = { items, ready: true };
}

beforeEach(() => {
  mocks.clipboard.copy.mockReset();
  mocks.clipboard.copy.mockResolvedValue(true);
  mocks.clipboard.clear.mockClear();
  setItems([]);
});

describe("剪贴板面板", () => {
  it("没有记录时显示空状态", () => {
    render(<Panel />);

    expect(screen.getByText("No clipboard history")).toBeInTheDocument();
  });

  it("按给定顺序渲染每一条记录", () => {
    setItems(threeItems);

    render(<Panel />);

    const texts = screen
      .getAllByRole("button")
      .map((button) => button.querySelector(".clipboard__text")?.textContent);
    expect(texts).toEqual([
      "第三条：刚刚复制的",
      "第二条：三分钟前复制的",
      "第一条：两小时前复制的",
    ]);
  });

  it("相对时间按记录时刻分档显示", () => {
    setItems(threeItems);

    render(<Panel />);

    expect(screen.getByText("just now")).toBeInTheDocument();
    expect(screen.getByText("3 min ago")).toBeInTheDocument();
    expect(screen.getByText("2 h ago")).toBeInTheDocument();
  });

  it("点击记录把它复制回剪贴板", () => {
    setItems(threeItems);
    render(<Panel />);

    fireEvent.click(screen.getByText("第二条：三分钟前复制的"));

    expect(mocks.clipboard.copy).toHaveBeenCalledWith(2);
  });

  it("复制成功的那一行闪烁一次并在 300ms 后复原", async () => {
    setItems(threeItems);
    const { container } = render(<Panel />);

    fireEvent.click(screen.getByText("第二条：三分钟前复制的"));

    await waitFor(() =>
      expect(container.querySelector(".clipboard__item--flash")).not.toBeNull(),
    );
    // 只闪被点的那一行
    expect(container.querySelectorAll(".clipboard__item--flash")).toHaveLength(1);

    await waitFor(
      () => expect(container.querySelector(".clipboard__item--flash")).toBeNull(),
      { timeout: 1500 },
    );
  });

  it("复制失败时不给反馈", async () => {
    mocks.clipboard.copy.mockResolvedValue(false);
    setItems(threeItems);
    const { container } = render(<Panel />);

    fireEvent.click(screen.getByText("第三条：刚刚复制的"));
    await waitFor(() => expect(mocks.clipboard.copy).toHaveBeenCalled());

    expect(container.querySelector(".clipboard__item--flash")).toBeNull();
  });

  it("多行内容压成单行显示", () => {
    setItems([{ id: 1, text: "第一行\n第二行", created_at: now }]);

    render(<Panel />);

    expect(screen.getByText("第一行 第二行")).toBeInTheDocument();
  });
});

describe("剪贴板紧凑摘要", () => {
  it("没有记录时不渲染", () => {
    const { container } = render(<Summary />);

    expect(container.textContent).toBe("");
  });

  it("显示最新一条的前 30 个字符", () => {
    setItems([{ id: 1, text: "最".repeat(40), created_at: now }]);

    const { container } = render(<Summary />);

    expect(Array.from(container.textContent ?? "")).toHaveLength(31);
    expect(container.textContent?.endsWith("…")).toBe(true);
  });

  it("只取最新一条，不拼历史", () => {
    setItems(threeItems);

    const { container } = render(<Summary />);

    expect(container.textContent).toBe("第三条：刚刚复制的");
  });
});
