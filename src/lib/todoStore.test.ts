import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (event: { payload: unknown }) => void>(),
  invoke: vi.fn<(command: string, args?: unknown) => Promise<unknown>>(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: (name: string, handler: (event: { payload: unknown }) => void) => {
    mocks.handlers.set(name, handler);
    return Promise.resolve(() => {});
  },
}));

import {
  addTodo,
  getTodoState,
  removeTodo,
  resetTodoStoreForTests,
  subscribeTodo,
  toggleTodo,
  unfinishedCount,
  type TodoItem,
} from "./todoStore";

const items: TodoItem[] = [
  { id: 2, text: "写完待办模块", done: false, created_at: 20 },
  { id: 1, text: "读 PRD", done: true, created_at: 10 },
];

async function waitForHandler() {
  await vi.waitFor(() => {
    expect(mocks.handlers.has("atoll://todo")).toBe(true);
  });
}

describe("todoStore", () => {
  beforeEach(() => {
    mocks.handlers.clear();
    mocks.invoke.mockReset();
    mocks.invoke.mockResolvedValue([]);
    resetTodoStoreForTests();
  });

  it("收到列表事件后更新状态并通知订阅者", async () => {
    const listener = vi.fn();
    subscribeTodo(listener);
    await waitForHandler();

    mocks.handlers.get("atoll://todo")?.({ payload: items });

    expect(getTodoState().items).toEqual(items);
    expect(getTodoState().ready).toBe(true);
    expect(listener).toHaveBeenCalled();
  });

  it("事件载荷缺失时按空列表处理", async () => {
    subscribeTodo(() => {});
    await waitForHandler();

    mocks.handlers.get("atoll://todo")?.({ payload: null });

    expect(getTodoState().items).toEqual([]);
  });

  it("事件先到时不被迟到的首帧查询覆盖", async () => {
    let resolveItems: (value: unknown) => void = () => {};
    mocks.invoke.mockReturnValue(
      new Promise((resolve) => {
        resolveItems = resolve;
      }),
    );

    subscribeTodo(() => {});
    await waitForHandler();

    mocks.handlers.get("atoll://todo")?.({ payload: items });
    resolveItems([]);
    await Promise.resolve();

    expect(getTodoState().items).toEqual(items);
  });

  it("订阅只启动一次", async () => {
    subscribeTodo(() => {});
    subscribeTodo(() => {});
    await waitForHandler();

    expect(
      mocks.invoke.mock.calls.filter(([name]) => name === "todo_items"),
    ).toHaveLength(1);
  });

  it("订阅失败时退化成空列表而不是卡在加载中", async () => {
    mocks.invoke.mockRejectedValue(new Error("ipc down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    subscribeTodo(() => {});
    await waitForHandler();

    await vi.waitFor(() => expect(getTodoState().ready).toBe(true));
    expect(getTodoState().items).toEqual([]);
    spy.mockRestore();
  });

  it("新增带上文本，成功返回 true", async () => {
    await expect(addTodo("买牛奶")).resolves.toBe(true);

    expect(mocks.invoke).toHaveBeenCalledWith("todo_add", { text: "买牛奶" });
  });

  it("勾选与删除走各自的命令", async () => {
    await toggleTodo(7);
    await removeTodo(9);

    expect(mocks.invoke).toHaveBeenCalledWith("todo_toggle", { id: 7 });
    expect(mocks.invoke).toHaveBeenCalledWith("todo_remove", { id: 9 });
  });

  it("命令失败返回 false 而不是抛出，调用方据此保留输入", async () => {
    mocks.invoke.mockRejectedValue(new Error("disk full"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(addTodo("买牛奶")).resolves.toBe(false);
    spy.mockRestore();
  });
});

describe("unfinishedCount", () => {
  it("只数未完成的", () => {
    expect(unfinishedCount(items)).toBe(1);
  });

  it("空列表是 0", () => {
    expect(unfinishedCount([])).toBe(0);
  });
});
