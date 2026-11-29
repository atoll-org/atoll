import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "../../locales/i18n";
import type { TodoItem } from "../../lib/todoStore";
import type { TodoAccess } from "../context";

const mocks = vi.hoisted(() => ({
  todo: {
    state: { items: [] as TodoItem[], ready: true },
    add: vi.fn<(text: string) => Promise<boolean>>(),
    toggle: vi.fn<(id: number) => Promise<boolean>>(),
    remove: vi.fn<(id: number) => Promise<boolean>>(),
  } satisfies TodoAccess,
}));

vi.mock("../context", () => ({
  useAtollTodo: () => mocks.todo,
  useAtollModule: () => ({
    id: "todo",
    capabilities: ["todo.read", "todo.write"],
    can: () => true,
    resize: () => {},
  }),
}));

import { todoModule } from "./index";

const Panel = todoModule.component;
const Summary = todoModule.compactSummary;

const items: TodoItem[] = [
  { id: 3, text: "买牛奶", done: false, created_at: 30 },
  { id: 2, text: "读 PRD", done: true, created_at: 20 },
  { id: 1, text: "写测试", done: false, created_at: 10 },
];

function setItems(next: TodoItem[]) {
  mocks.todo.state = { items: next, ready: true };
}

function typeInto(value: string) {
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value } });
  return input;
}

beforeEach(() => {
  mocks.todo.add.mockReset();
  mocks.todo.add.mockResolvedValue(true);
  mocks.todo.toggle.mockReset();
  mocks.todo.toggle.mockResolvedValue(true);
  mocks.todo.remove.mockReset();
  mocks.todo.remove.mockResolvedValue(true);
  setItems([]);
});

describe("待办面板", () => {
  it("一条都没有时显示空状态", () => {
    render(<Panel />);

    expect(screen.getByText("No to-dos")).toBeInTheDocument();
  });

  it("回车把输入内容交给宿主", () => {
    render(<Panel />);
    const input = typeInto("买牛奶");

    fireEvent.keyDown(input, { key: "Enter" });

    expect(mocks.todo.add).toHaveBeenCalledWith("买牛奶");
  });

  it("新增成功后清空输入框，方便连着敲下一条", async () => {
    render(<Panel />);
    const input = typeInto("买牛奶");

    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(input).toHaveValue(""));
  });

  it("首尾空白被去掉再提交", () => {
    render(<Panel />);
    const input = typeInto("  买牛奶  ");

    fireEvent.keyDown(input, { key: "Enter" });

    expect(mocks.todo.add).toHaveBeenCalledWith("买牛奶");
  });

  it("纯空白不发请求", () => {
    render(<Panel />);
    const input = typeInto("   ");

    fireEvent.keyDown(input, { key: "Enter" });

    expect(mocks.todo.add).not.toHaveBeenCalled();
  });

  it("输入法选词时的回车不算提交", () => {
    render(<Panel />);
    const input = typeInto("买牛");

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    expect(mocks.todo.add).not.toHaveBeenCalled();
  });

  it("后端拒绝时保留输入内容，别把用户打的字吞掉", async () => {
    mocks.todo.add.mockResolvedValue(false);
    render(<Panel />);
    const input = typeInto("买牛奶");

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(mocks.todo.add).toHaveBeenCalled());

    expect(input).toHaveValue("买牛奶");
  });

  it("回车以外的键不提交", () => {
    render(<Panel />);
    const input = typeInto("买牛奶");

    fireEvent.keyDown(input, { key: "a" });

    expect(mocks.todo.add).not.toHaveBeenCalled();
  });

  it("按后端顺序平铺，复选框反映完成状态", () => {
    setItems(items);
    render(<Panel />);

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes.map((box) => box.getAttribute("aria-checked"))).toEqual([
      "false",
      "true",
      "false",
    ]);
    expect(screen.getByText("读 PRD")).toHaveClass("todo__text--done");
    expect(screen.getByText("买牛奶")).not.toHaveClass("todo__text--done");
  });

  it("点复选框请求切换那一条", () => {
    setItems(items);
    render(<Panel />);

    fireEvent.click(screen.getByRole("checkbox", { name: "买牛奶" }));

    expect(mocks.todo.toggle).toHaveBeenCalledWith(3);
  });

  it("点删除请求删掉那一条", () => {
    setItems(items);
    render(<Panel />);

    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[2]);

    expect(mocks.todo.remove).toHaveBeenCalledWith(1);
  });
});

describe("待办紧凑摘要", () => {
  it("没有待办时不渲染", () => {
    const { container } = render(<Summary />);

    expect(container.textContent).toBe("");
  });

  it("显示未完成数量", () => {
    setItems(items);

    const { container } = render(<Summary />);

    expect(container.textContent).toBe("2 pending");
  });

  it("全部完成时换一句文案", () => {
    setItems([{ id: 1, text: "写测试", done: true, created_at: 10 }]);

    const { container } = render(<Summary />);

    expect(container.textContent).toBe("All done");
  });
});
