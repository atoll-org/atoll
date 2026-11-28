/**
 * 媒体状态的前端存储（PRD §4.3）。
 *
 * 存成模块级单例而不是 context：胶囊摘要与展开面板同时需要这份数据，
 * 二者位于组件树的不同分支，用 context 会把订阅生命周期绑到某个子树的挂载上。
 * 事件只订阅一次，两处 UI 各自用 `useSyncExternalStore` 取用。
 */

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import type { MediaSnapshot } from "./media";

export type MediaState = {
  /** `null` 表示没有会话（也没有降级对象）。 */
  snapshot: MediaSnapshot | null;
  /** 封面 data URL，由独立事件推送。 */
  cover: string | null;
  /** 收到快照的时刻，用于前端外推播放进度。 */
  receivedAt: number;
  /** 首帧是否已确定：区分「还没有媒体」与「还没问到」。 */
  ready: boolean;
};

const initialState: MediaState = {
  snapshot: null,
  cover: null,
  receivedAt: 0,
  ready: false,
};

let state: MediaState = initialState;
const listeners = new Set<() => void>();
let started = false;

function update(patch: Partial<MediaState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) {
    listener();
  }
}

export function getMediaState(): MediaState {
  return state;
}

export function subscribeMedia(listener: () => void): () => void {
  listeners.add(listener);
  startSync();
  return () => {
    listeners.delete(listener);
  };
}

/**
 * 只在第一次订阅时启动同步。
 *
 * 先挂监听再查首帧：反过来的话，两次调用之间发生的换曲会丢，
 * 界面会停在一首根本没在放的歌上。
 */
function startSync() {
  if (started) {
    return;
  }
  started = true;

  void (async () => {
    await listen<MediaSnapshot | null>("atoll://media", (event) => {
      update({
        snapshot: event.payload ?? null,
        receivedAt: performance.now(),
        ready: true,
      });
    });

    await listen<string>("atoll://media-cover", (event) => {
      update({ cover: event.payload });
    });

    const snapshot = await invoke<MediaSnapshot | null>("media_snapshot");
    // 事件可能比首帧查询先到：已经拿到实时值就不要用迟到的旧值盖掉
    if (!state.ready) {
      update({
        snapshot: snapshot ?? null,
        receivedAt: performance.now(),
        ready: true,
      });
    }
  })().catch((error: unknown) => {
    // 订阅失败不能把界面卡在加载中：退化成无媒体态，其余模块照常工作
    console.error("媒体事件订阅失败", error);
    update({ ready: true });
  });
}

/** 下发播放控制。是否允许由能力代理判断，这里只做转发。 */
export function sendMediaControl(action: "toggle" | "next" | "previous") {
  void invoke("media_control", { action });
}

/** 仅供测试重置模块级状态。 */
export function resetMediaStoreForTests() {
  state = initialState;
  listeners.clear();
  started = false;
}
