/**
 * 剪贴板记录的展示辅助（PRD §6.3、§7.4）。
 *
 * 相对时间返回结构化结果而不是成品字符串：文案要跟随界面语言，
 * 纯函数不该知道 i18n 的存在。
 */

export type RelativeTime = {
  unit: "now" | "minute" | "hour" | "day";
  value: number;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * 计算相对时间：刚刚 / N 分钟前 / N 小时前 / N 天前。
 *
 * 未来时间（本机时钟被调回、或记录来自另一台机器）一律按「刚刚」处理，
 * 显示「-3 分钟前」只会让人以为程序算错了。
 */
export function relativeTime(createdAt: number, now: number): RelativeTime {
  const elapsed = now - createdAt;
  if (!Number.isFinite(elapsed) || elapsed < MINUTE) {
    return { unit: "now", value: 0 };
  }
  if (elapsed < HOUR) {
    return { unit: "minute", value: Math.floor(elapsed / MINUTE) };
  }
  if (elapsed < DAY) {
    return { unit: "hour", value: Math.floor(elapsed / HOUR) };
  }
  return { unit: "day", value: Math.floor(elapsed / DAY) };
}

/** 紧凑态摘要的字符上限（PRD §7.4：最新一条内容的前 30 个字符）。 */
export const SUMMARY_LIMIT = 30;

/**
 * 紧凑态摘要：取最新一条的前 30 个字符，换行折成空格。
 *
 * 按字符而不是字节截断：中文里一个字是 3 个字节，按字节截会切出半个字。
 */
export function summaryText(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  if (chars.length <= SUMMARY_LIMIT) {
    return flat;
  }
  return `${chars.slice(0, SUMMARY_LIMIT).join("")}…`;
}

/**
 * 列表里的一行预览：同样折行成单行，但不在末尾补省略号——
 * CSS 的 `text-overflow: ellipsis` 会按实际可用宽度处理，比先截再截准。
 */
export function previewText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
