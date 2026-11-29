/**
 * 设置页的偏好读写（PRD §6.5、§10.3）。
 *
 * 只放「不需要 Rust 参与」的偏好：语言与自动检查更新。开机自启的真实状态由系统
 * 决定，必须走命令去问，不能在这里存一份可能过时的副本。
 *
 * 所有 localStorage 访问都包了 try/catch：企业策略或隐私模式会直接抛异常，
 * 一个读不到的偏好不该让整个设置页白屏。
 */

import { LANGUAGE_STORAGE_KEY, type Language } from "./language";

/** 自动检查更新偏好的存储键。 */
export const AUTO_UPDATE_STORAGE_KEY = "atoll.autoUpdate";

/**
 * 默认开启。
 *
 * 默认关掉等于让绝大多数用户永远收不到安全更新；关掉的权利交给开关，
 * 而不是把「不打扰」当成默认值替用户做决定。
 */
export const AUTO_UPDATE_DEFAULT = true;

/** 解析已存的自动检查更新偏好，非法值一律回落到默认值。 */
export function readAutoUpdate(stored: string | null): boolean {
  if (stored === "0" || stored === "false") {
    return false;
  }
  return AUTO_UPDATE_DEFAULT;
}

export function loadAutoUpdate(): boolean {
  try {
    return readAutoUpdate(window.localStorage.getItem(AUTO_UPDATE_STORAGE_KEY));
  } catch {
    return AUTO_UPDATE_DEFAULT;
  }
}

export function saveAutoUpdate(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTO_UPDATE_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // 存不下就只在本次会话生效，不值得为此打断用户
  }
}

export function saveLanguage(language: Language): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // 同上
  }
}
