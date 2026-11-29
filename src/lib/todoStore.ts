/**
 * 待办的前端存储（PRD §6.4）。
 *
 * 与媒体、剪贴板同一套结构：模块级单例 + 一次订阅，胶囊摘要与面板共用。
 * 增删改只负责下发命令，真正的状态由后端事件推回来——单一真相，避免乐观更新与
 * 落盘结果不一致时界面和文件对不上。
 */

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type TodoItem = {
  id: number;
  text: string;
  done: boolean;
  created_at: number;
};

export type TodoState = {
  items: TodoItem[];
  ready: boolean;
};

const initialState: TodoState = { items: [], ready: false };

let state: TodoState = initialState;
const listeners = new Set<() => void>();
let started = false;

function update(patch: Partial<TodoState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) {
    listener();
  }
}

export function getTodoState(): TodoState {
  return state;
}

export function subscribeTodo(listener: () => void): () => void {
  listeners.add(listener);
  startSync();
  return () => {
    listeners.delete(listener);
  };
}

function startSync() {
  if (started) {
    return;
  }
  started = true;

  void (async () => {
    await listen<TodoItem[]>("atoll://todo", (event) => {
      update({ items: event.payload ?? [], ready: true });
    });

    const items = await invoke<TodoItem[]>("todo_items");
    // 事件可能比首帧查询先到，已经拿到实时值就不覆盖
    if (!state.ready) {
      update({ items: items ?? [], ready: true });
    }
  })().catch((error: unknown) => {
    console.error("待办订阅失败", error);
    update({ ready: true });
  });
}

/** 未完成数量，紧凑态摘要用它（PRD §7.4）。 */
export function unfinishedCount(items: readonly TodoItem[]): number {
  return items.filter((item) => !item.done).length;
}

/**
 * 下发一条待办命令，返回后端是否接受。
 *
 * 不用乐观更新：列表内容由后端事件推回来，前端改一次再被事件覆盖只会闪。
 * 失败时吞掉异常、留一条日志——待办丢了是小事，抛到控制台外的未捕获拒绝会
 * 让整棵 React 树进入错误边界。
 */
async function send(command: string, args: Record<string, unknown>): Promise<boolean> {
  try {
    await invoke(command, args);
    return true;
  } catch (error) {
    console.error(`待办命令 ${command} 失败`, error);
    return false;
  }
}

export function addTodo(text: string): Promise<boolean> {
  return send("todo_add", { text });
}

export function toggleTodo(id: number): Promise<boolean> {
  return send("todo_toggle", { id });
}

export function removeTodo(id: number): Promise<boolean> {
  return send("todo_remove", { id });
}

/** 仅供测试重置模块级状态。 */
export function resetTodoStoreForTests() {
  state = initialState;
  listeners.clear();
  started = false;
}
