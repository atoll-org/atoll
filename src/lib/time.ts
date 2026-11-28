/** 胶囊时钟的纯逻辑：格式化与整分对齐计时。 */

/** `HH:mm`，始终补零。 */
export function formatClock(date: Date): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/**
 * 距离下一个整分的毫秒数。
 *
 * 时钟只在整分变化。按 1 秒轮询会让常驻窗口每秒唤醒一次渲染，
 * 与「空闲 CPU < 0.5%」（PRD §8）直接冲突，所以按剩余时间定一次长定时。
 */
export function msUntilNextMinute(date: Date): number {
  const elapsedInMinute = date.getSeconds() * 1000 + date.getMilliseconds();
  return 60_000 - elapsedInMinute;
}
