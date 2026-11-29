import { createContext, useContext, useSyncExternalStore } from "react";
import type { ReactNode } from "react";

import {
  clearClipboard,
  copyClipItem,
  getClipboardState,
  subscribeClipboard,
  type ClipboardState,
} from "../lib/clipboardStore";
import {
  getMediaState,
  sendMediaControl,
  subscribeMedia,
  type MediaState,
} from "../lib/mediaStore";
import {
  addTodo,
  getTodoState,
  removeTodo,
  subscribeTodo,
  toggleTodo,
  type TodoState,
} from "../lib/todoStore";
import type { Capability, ModuleDefinition } from "./types";

/**
 * 模块能看到的宿主接口。
 *
 * 模块**不得**直接 import `@tauri-apps/api` 里的 invoke / listen：所有系统能力
 * 都从这里走，宿主统一代理（PRD §5.3）。这条约束由 `modules/contract.test.ts`
 * 扫源码兜底，光靠自觉迟早会被绕过。
 */
export type ModuleApi = {
  readonly id: string;
  readonly capabilities: readonly Capability[];
  /** 该模块是否被授予某项能力。 */
  can(capability: Capability): boolean;
  /**
   * 请求宿主调整面板内容高度。
   *
   * 超出模块声明的 `expandedHeight` 会被钳住——模块不能借 resize 把面板撑到
   * 别的模块的高度，否则 tab 切换时窗口会跳。
   */
  resize(height: number): void;
};

type ResizeHook = (height: number) => void;

export function createModuleApi(
  module: ModuleDefinition,
  onResize: ResizeHook,
): ModuleApi {
  const granted = new Set(module.capabilities);

  return {
    id: module.id,
    capabilities: module.capabilities,
    can: (capability) => granted.has(capability),
    resize: (height) => {
      if (!granted.has("window.resize")) {
        // 静默失败会让人以为是布局 bug，这里留一条线索
        console.warn(`模块 ${module.id} 未声明 window.resize，忽略高度请求`);
        return;
      }
      const clamped = Math.min(Math.max(height, 0), module.expandedHeight);
      onResize(clamped);
    },
  };
}

const ModuleContext = createContext<ModuleApi | null>(null);

export function ModuleProvider({
  value,
  children,
}: {
  value: ModuleApi;
  children: ReactNode;
}) {
  return (
    <ModuleContext.Provider value={value}>{children}</ModuleContext.Provider>
  );
}

/** 在模块组件内取宿主接口。 */
export function useAtollModule(): ModuleApi {
  const api = useContext(ModuleContext);
  if (!api) {
    throw new Error("useAtollModule 只能在模块组件内调用");
  }
  return api;
}

/** 模块能看到的媒体数据与控制入口。 */
export type MediaAccess = {
  state: MediaState;
  playPause(): void;
  next(): void;
  previous(): void;
};

/** 没有 media.read 权限时返回的固定空状态，避免每次渲染新建对象。 */
const NO_MEDIA: MediaState = {
  snapshot: null,
  cover: null,
  receivedAt: 0,
  ready: true,
};
const noopSubscribe = () => () => {};
const noMediaState = () => NO_MEDIA;

/**
 * 媒体快照 + 播放控制（PRD §5.3）。
 *
 * 模块拿到的是宿主转发的数据，不是 Tauri 事件的原始载荷：权限判断、
 * 订阅生命周期、事件去重都在宿主侧完成。未声明 `media.read` 的模块
 * 拿到的是空状态，也不会触发订阅——订阅本身就会去问系统有没有媒体会话。
 */
export function useAtollMedia(): MediaAccess {
  const api = useAtollModule();
  const canRead = api.can("media.read");
  const canControl = api.can("media.control");

  const state = useSyncExternalStore(
    canRead ? subscribeMedia : noopSubscribe,
    canRead ? getMediaState : noMediaState,
  );

  const guard = (action: "toggle" | "next" | "previous") => {
    if (!canControl) {
      console.warn(`模块 ${api.id} 未声明 media.control，忽略 ${action} 请求`);
      return;
    }
    sendMediaControl(action);
  };

  return {
    state,
    playPause: () => guard("toggle"),
    next: () => guard("next"),
    previous: () => guard("previous"),
  };
}

/** 模块能看到的剪贴板历史与操作入口。 */
export type ClipboardAccess = {
  state: ClipboardState;
  /** 复制回剪贴板，返回是否成功（成功才该给一次性反馈）。 */
  copy(id: number): Promise<boolean>;
  /** 清空历史，返回是否成功。 */
  clear(): Promise<boolean>;
};

/** 没有 clipboard.read 权限时返回的固定空状态。 */
const NO_CLIPBOARD: ClipboardState = { items: [], ready: true };
const noClipboardState = () => NO_CLIPBOARD;

/**
 * 剪贴板历史（PRD §5.3）。
 *
 * 读与写分开授权：只声明 `clipboard.read` 的模块能看到列表，但复制请求会被拒绝。
 * 历史本身是敏感数据，这一层不能靠模块自觉。
 */
export function useAtollClipboard(): ClipboardAccess {
  const api = useAtollModule();
  const canRead = api.can("clipboard.read");
  const canWrite = api.can("clipboard.write");

  const state = useSyncExternalStore(
    canRead ? subscribeClipboard : noopSubscribe,
    canRead ? getClipboardState : noClipboardState,
  );

  const deny = (action: string) => {
    console.warn(`模块 ${api.id} 未声明 clipboard.write，忽略 ${action} 请求`);
  };

  return {
    state,
    copy: async (id) => {
      if (!canWrite) {
        deny("复制");
        return false;
      }
      return copyClipItem(id);
    },
    clear: () => {
      if (!canWrite) {
        deny("清空");
        return Promise.resolve(false);
      }
      return clearClipboard();
    },
  };
}

/** 模块能看到的待办列表与操作入口。 */
export type TodoAccess = {
  state: TodoState;
  /** 新增，返回后端是否接受：输入框据此决定要不要清空。 */
  add(text: string): Promise<boolean>;
  toggle(id: number): Promise<boolean>;
  remove(id: number): Promise<boolean>;
};

/** 没有 todo.read 权限时返回的固定空状态。 */
const NO_TODOS: TodoState = { items: [], ready: true };
const noTodoState = () => NO_TODOS;

/**
 * 待办列表（PRD §5.3）。
 *
 * 读与写分开授权：只声明 `todo.read` 的模块能看，但改不动。
 */
export function useAtollTodo(): TodoAccess {
  const api = useAtollModule();
  const canRead = api.can("todo.read");
  const canWrite = api.can("todo.write");

  const state = useSyncExternalStore(
    canRead ? subscribeTodo : noopSubscribe,
    canRead ? getTodoState : noTodoState,
  );

  const guard = (
    action: string,
    run: () => Promise<boolean>,
  ): Promise<boolean> => {
    if (!canWrite) {
      console.warn(`模块 ${api.id} 未声明 todo.write，忽略 ${action} 请求`);
      return Promise.resolve(false);
    }
    return run();
  };

  return {
    state,
    add: (text) => guard("新增", () => addTodo(text)),
    toggle: (id) => guard("勾选", () => toggleTodo(id)),
    remove: (id) => guard("删除", () => removeTodo(id)),
  };
}
