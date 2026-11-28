/**
 * 胶囊宽度的换算（PRD §7.4：140–320 之间随摘要内容自适应）。
 *
 * 上下限必须与 Rust 侧 `platform/geometry.rs` 的常量一致：那边负责最终钳制，
 * 这里钳制只是为了「先按目标宽度画出来」，两边不一致会让窗口与内容差一截。
 */

export const CAPSULE_MIN_WIDTH = 140;
export const CAPSULE_MAX_WIDTH = 320;

/** 左右内边距之和（每侧 14px）。 */
export const CAPSULE_PADDING_X = 28;

/** 图标 / 摘要 / 时钟之间的间距。 */
export const CAPSULE_GAP = 14;

/**
 * 由实测的内容宽度算出胶囊内容宽度。
 *
 * 传入的是 `.capsule__content` 的宽度——它已经是 `max-content`，包含图标、摘要、
 * 时钟与彼此之间的间距，这里只需补内边距再钳到区间内。
 *
 * 量到 0（布局未就绪、字体未加载）时不在这里兜底，由调用方跳过下发：
 * 0 会被钳成最小宽度，直接把胶囊缩成一条缝比晚几十毫秒生效更糟。
 */
export function capsuleContentWidth(measured: number): number {
  if (!Number.isFinite(measured) || measured <= 0) {
    return CAPSULE_MIN_WIDTH;
  }
  const width = Math.round(measured + CAPSULE_PADDING_X);
  return Math.min(CAPSULE_MAX_WIDTH, Math.max(CAPSULE_MIN_WIDTH, width));
}
