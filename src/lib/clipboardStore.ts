/**
 * 剪贴板历史的前端存储（PRD §6.3）。
 *
 * 结构与 mediaStore 一致：模块级单例 + 一次订阅，胶囊摘要与面板共用。
 */

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type ClipItem = {
  /** 单调递增序号，列表 key。 */
  id: number;
  text: string;
  /** 写入时刻（Unix 毫秒）。 */
  created_at: number;
};

export type ClipboardState = {
  items: ClipItem[];
  /** 首帧是否已确定：区分「还没有记录」与「还没问到」。 */
  ready: boolean;
};

const initialState: ClipboardState = { items: [], ready: false };

let state: ClipboardState = initialState;
const listeners = new Set<() => void>();
let started = false;

function update(patch: Partial<ClipboardState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) {
    listener();
  }
}

export function getClipboardState(): ClipboardState {
  return state;
}

export function subscribeClipboard(listener: () => void): () => void {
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
    await listen<ClipItem[]>("atoll://clipboard", (event) => {
      update({ items: event.payload ?? [], ready: true });
    });

    const items = await invoke<ClipItem[]>("clipboard_items");
    // 事件可能比首帧查询先到，已经拿到实时值就不覆盖
    if (!state.ready) {
      update({ items: items ?? [], ready: true });
    }
  })().catch((error: unknown) => {
    console.error("剪贴板历史订阅失败", error);
    update({ ready: true });
  });
}

/** 复制回剪贴板，返回是否成功。成功后由调用方做一次性反馈。 */
export async function copyClipItem(id: number): Promise<boolean> {
  try {
    return await invoke<boolean>("clipboard_copy", { id });
  } catch (error) {
    console.error("复制到剪贴板失败", error);
    return false;
  }
}

/** 清空全部历史（隐私入口，设置页接入后共用）。 */
export async function clearClipboard(): Promise<boolean> {
  try {
    await invoke("clipboard_clear");
    return true;
  } catch (error) {
    console.error("清空剪贴板历史失败", error);
    return false;
  }
}

/** 仅供测试重置模块级状态。 */
export function resetClipboardStoreForTests() {
  state = initialState;
  listeners.clear();
  started = false;
}
