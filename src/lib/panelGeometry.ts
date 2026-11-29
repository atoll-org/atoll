/**
 * 面板几何常量，必须与 `src-tauri/src/platform/geometry.rs` 保持一致。
 *
 * Rust 决定窗口尺寸，前端决定内容布局，两边用的是同一组数字。复制一份而不是
 * 从后端读：这些值参与渲染首帧，等一次 IPC 才排版会闪一下。改动时两边一起改，
 * Rust 侧的单元测试把数字钉死，漏改会在那里红。
 */

/** 展开面板宽度。 */
export const PANEL_WIDTH = 456;

/** 顶部信息栏高度（日期、时间、设置入口）。 */
export const HEADER_HEIGHT = 34;

/** 底部圆点指示器区域高度。 */
export const FOOTER_HEIGHT = 24;

/** 紧凑态胶囊高度。 */
export const CAPSULE_HEIGHT = 36;

/** 面板总高度 = 信息栏 + 模块内容 + 圆点区。 */
export function panelTotalHeight(contentHeight: number): number {
  return HEADER_HEIGHT + contentHeight + FOOTER_HEIGHT;
}
