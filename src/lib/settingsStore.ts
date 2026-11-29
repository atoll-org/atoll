/**
 * 设置的前端存储（PRD §6.5、§9.2）。
 *
 * 真相在 Rust 侧：胶囊窗口与设置窗口是两个独立的 WebView，各自的 JS 上下文与
 * localStorage 都看不到对方，所以设置由后端落盘并广播，两个窗口都订阅同一个事件。
 * 前端这里只是缓存 + 语言副作用（切换语言要立刻改 i18n 实例）。
 */

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useSyncExternalStore } from "react";

import i18n from "../locales/i18n";
import { resolveLanguage, type Language } from "./language";

export type Settings = {
  /** `null` 表示跟随系统语言。 */
  language: Language | null;
  autoUpdate: boolean;
  showClock: boolean;
  animations: boolean;
};

/** 与 Rust 侧 `settings::SETTINGS_EVENT` 对应。 */
export const SETTINGS_EVENT = "atoll://settings";

/** 与 Rust 侧 `Settings::default()` 一致；首帧查询回来之前先用它渲染。 */
export const DEFAULT_SETTINGS: Settings = {
  language: null,
  autoUpdate: true,
  showClock: true,
  animations: true,
};

let state: Settings = DEFAULT_SETTINGS;
const listeners = new Set<() => void>();
let started = false;
/** 是否已经拿到过权威值（首帧查询或广播），用来丢掉迟到的那次查询。 */
let synced = false;

function applyLanguage(language: Language | null) {
  const resolved = resolveLanguage(navigator.language, language);
  if (i18n.language !== resolved) {
    void i18n.changeLanguage(resolved);
  }
}

function replace(next: Settings) {
  synced = true;
  state = { ...DEFAULT_SETTINGS, ...next };
  applyLanguage(state.language);
  for (const listener of listeners) {
    listener();
  }
}

export function getSettings(): Settings {
  return state;
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  startSync();
  return () => {
    listeners.delete(listener);
  };
}

/** 订阅设置并直接拿到值。 */
export function useSettings(): Settings {
  return useSyncExternalStore(subscribeSettings, getSettings);
}

function startSync() {
  if (started) {
    return;
  }
  started = true;

  void (async () => {
    await listen<Settings>(SETTINGS_EVENT, (event) => {
      if (event.payload) {
        replace(event.payload);
      }
    });

    const value = await invoke<Settings>("settings_get");
    // 事件可能比首帧查询先到：已经收到过广播就不拿旧值覆盖
    if (!synced && value) {
      replace(value);
    }
  })().catch((error: unknown) => {
    console.error("设置订阅失败", error);
    // 读不到就用默认值，界面不该卡在空状态
    replace(DEFAULT_SETTINGS);
  });
}

/**
 * 下发一次设置修改。
 *
 * 命令返回改动后的完整设置，广播也会再送一遍；两处都走 `replace`，重复应用无害。
 */
async function command(name: string, args: Record<string, unknown>): Promise<boolean> {
  try {
    const next = await invoke<Settings>(name, args);
    if (next) {
      replace(next);
    }
    return true;
  } catch (error) {
    console.error(`设置命令 ${name} 失败`, error);
    return false;
  }
}

export function setLanguage(language: Language | null): Promise<boolean> {
  return command("settings_set_language", { language });
}

export function setAutoUpdate(enabled: boolean): Promise<boolean> {
  return command("settings_set_auto_update", { enabled });
}

export function setShowClock(enabled: boolean): Promise<boolean> {
  return command("settings_set_show_clock", { enabled });
}

export function setAnimations(enabled: boolean): Promise<boolean> {
  return command("settings_set_animations", { enabled });
}

/** 仅供测试重置模块级状态。 */
export function resetSettingsStoreForTests() {
  state = DEFAULT_SETTINGS;
  listeners.clear();
  started = false;
  synced = false;
}
