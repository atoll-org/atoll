//! 胶囊与窗口的几何计算。
//!
//! 全部以**逻辑像素**为单位，不触碰 Tauri 与 Win32，纯函数便于按边界值单测
//! （PRD §3.3、§7.4）。

/// 紧凑态胶囊高度（PRD §7.4）。
pub const CAPSULE_HEIGHT: f64 = 32.0;

/// 紧凑态内容宽度的默认值。
///
/// PRD §7.4 要求宽度随摘要内容在 140–320 之间自适应，最终由前端测量文本后下发。
/// 在接入模块摘要之前用固定值，避免窗口宽度依赖尚不存在的数据。
pub const DEFAULT_CONTENT_WIDTH: f64 = 200.0;

/// 内容宽度下限（PRD §7.4）。
pub const MIN_CONTENT_WIDTH: f64 = 140.0;

/// 内容宽度上限（PRD §7.4）。
pub const MAX_CONTENT_WIDTH: f64 = 320.0;

/// 左右与底部的透明溢出，用于绘制阴影（PRD §3.3）。
///
/// 顶部**不留**溢出：窗口顶边与胶囊顶边都贴屏幕顶（`y = 0`），上方没有可见区域。
/// 留 6px 只会让胶囊整体下移 6px，与参考图「胶囊被屏幕边缘裁切」的形态不符。
pub const SHADOW_OVERFLOW: f64 = 6.0;

/// 紧凑态窗口尺寸 = 胶囊几何 + 左右溢出 + 底部溢出。
pub fn compact_window_size(content_width: f64) -> (f64, f64) {
    let width = content_width.clamp(MIN_CONTENT_WIDTH, MAX_CONTENT_WIDTH);
    (width + SHADOW_OVERFLOW * 2.0, CAPSULE_HEIGHT + SHADOW_OVERFLOW)
}

/// 水平居中：`x = (屏幕宽 - 窗口宽) / 2`（PRD §3.1）。
///
/// 取整避免高 DPI 下亚像素边界导致胶囊发虚；屏幕比窗口还窄时钳到 0，
/// 保证窗口左边缘不会跑到屏幕外。
pub fn top_centered_x(screen_width: f64, window_width: f64) -> f64 {
    ((screen_width - window_width) / 2.0).max(0.0).round()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 默认内容宽度得到胶囊加左右与底部溢出() {
        let (width, height) = compact_window_size(DEFAULT_CONTENT_WIDTH);

        assert_eq!(width, 200.0 + 12.0);
        assert_eq!(height, 32.0 + 6.0);
    }

    #[test]
    fn 内容宽度被钳到上下限() {
        assert_eq!(compact_window_size(10.0).0, 140.0 + 12.0);
        assert_eq!(compact_window_size(9999.0).0, 320.0 + 12.0);
    }

    #[test]
    fn 窗口在主屏水平居中() {
        assert_eq!(top_centered_x(1920.0, 212.0), 854.0);
    }

    #[test]
    fn 屏幕比窗口窄时左边界不越界() {
        assert_eq!(top_centered_x(100.0, 212.0), 0.0);
    }

    #[test]
    fn 奇数差值四舍五入到整数像素() {
        // (1921 - 212) / 2 = 854.5，不取整会让胶囊比屏幕中心偏半个像素而发虚
        assert_eq!(top_centered_x(1921.0, 212.0), 855.0);
    }
}
