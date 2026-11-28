/** 界面语言的解析与存储约定（PRD §6.5）。 */

export type Language = "zh-CN" | "en";

/** 语言偏好的存储键。设置页切换后写入，跨会话生效。 */
export const LANGUAGE_STORAGE_KEY = "atoll.language";

/**
 * 语言解析：已保存的偏好优先，否则跟随系统——中文系统用 `zh-CN`，其余用 `en`。
 *
 * 持久化的值可能被外部改坏（用户手改、旧版本遗留），非法值一律回落系统语言，
 * 不要让界面因为一个坏字符串变成 key 原文。
 */
export function resolveLanguage(
  systemLanguage: string | undefined,
  stored: string | null,
): Language {
  if (stored === "zh-CN" || stored === "en") {
    return stored;
  }
  return systemLanguage?.toLowerCase().startsWith("zh") ? "zh-CN" : "en";
}
