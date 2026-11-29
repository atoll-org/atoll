//! 胶囊与窗口的几何计算。
//!
//! 全部以**逻辑像素**为单位，不触碰 Tauri 与 Win32，纯函数便于按边界值单测
//! （PRD §3.3、§7.4）。

/// 紧凑态胶囊高度。
///
/// 比 PRD 初稿的 32 高 4px：参考图的胶囊里是 13px 粗体摘要 + 12px 时钟，
/// 32 高会显得拥挤，提到 36 后上下留白与参考图一致。
pub const CAPSULE_HEIGHT: f64 = 36.0;

/// 紧凑态内容宽度的初始值。
///
/// PRD §7.4 要求宽度随摘要内容自适应，最终由前端测量文本后下发。
pub const DEFAULT_CONTENT_WIDTH: f64 = MIN_CONTENT_WIDTH;

/// 内容宽度下限。
pub const MIN_CONTENT_WIDTH: f64 = 150.0;

/// 内容宽度上限。
pub const MAX_CONTENT_WIDTH: f64 = 340.0;

/// 左右与底部的透明溢出：反圆角的 8px 外扩与阴影都画在这块区域里（PRD §3.3）。
///
/// 顶部**不留**溢出：窗口顶边与胶囊顶边都贴屏幕顶（`y = 0`），上方没有可见区域。
/// 留了只会让胶囊整体下移，与参考图「胶囊被屏幕边缘裁切」的形态不符。
///
/// 10px 是两件事的共同下限：反圆角要 8px 水平外扩，阴影要几像素淡出。
/// 只有 6px 时阴影被窗口边界切出一条硬边（实测过的显示异常）。
pub const SHADOW_OVERFLOW: f64 = 10.0;

/// 展开面板宽度。
///
/// 参考图的面板宽度是胶囊的 2.4 倍左右，380 宽放下「封面 + 标题 + 进度 +
/// 控制 + 圆点」会挤成一列，因此加宽到 456。
pub const PANEL_WIDTH: f64 = 456.0;

/// 面板顶部信息栏高度（日期、时间、设置入口）。
pub const HEADER_HEIGHT: f64 = 34.0;

/// 面板底部圆点指示器区域高度。
pub const FOOTER_HEIGHT: f64 = 24.0;

/// 收起反圆角的外扩尺寸（见 `App.css` 的 `.fillet`）。
pub const CORNER_FILLET: f64 = 8.0;

/// 把前端测量出的内容宽度钳到允许区间。
///
/// 前端按 DOM 实测宽度下发，测量值可能是 0（首次渲染、字体未就绪）或小数（亚像素），
/// 这里统一收口：非有限值按默认宽度处理，钳制后再取整，避免窗口宽度出现小数。
pub fn clamp_content_width(content_width: f64) -> f64 {
    if !content_width.is_finite() || content_width <= 0.0 {
        return DEFAULT_CONTENT_WIDTH;
    }
    content_width.clamp(MIN_CONTENT_WIDTH, MAX_CONTENT_WIDTH).round()
}

/// 紧凑态窗口尺寸 = 胶囊几何 + 左右溢出 + 底部溢出。
pub fn compact_window_size(content_width: f64) -> (f64, f64) {
    let width = clamp_content_width(content_width);
    (
        width + SHADOW_OVERFLOW * 2.0,
        CAPSULE_HEIGHT + SHADOW_OVERFLOW,
    )
}

/// 展开态窗口尺寸 = 面板宽 × (信息栏 + 模块声明高度 + 圆点区) + 左右与底部溢出。
pub fn panel_window_size(expanded_height: f64) -> (f64, f64) {
    (
        PANEL_WIDTH + SHADOW_OVERFLOW * 2.0,
        HEADER_HEIGHT + expanded_height + FOOTER_HEIGHT + SHADOW_OVERFLOW,
    )
}

/// 面板总高度（不含窗口溢出），前端算缩放起始比例时要用同一个数。
pub fn panel_total_height(expanded_height: f64) -> f64 {
    HEADER_HEIGHT + expanded_height + FOOTER_HEIGHT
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
    fn 默认内容宽度取最小值并换算成窗口尺寸() {
        assert_eq!(DEFAULT_CONTENT_WIDTH, MIN_CONTENT_WIDTH);

        let (width, height) = compact_window_size(DEFAULT_CONTENT_WIDTH);

        assert_eq!(width, 150.0 + 20.0);
        assert_eq!(height, 36.0 + 10.0);
    }

    #[test]
    fn 内容宽度被钳到上下限() {
        assert_eq!(compact_window_size(10.0).0, 150.0 + 20.0);
        assert_eq!(compact_window_size(9999.0).0, 340.0 + 20.0);
    }

    #[test]
    fn 内容宽度取整且异常值回落到默认() {
        assert_eq!(clamp_content_width(187.4), 187.0);
        assert_eq!(clamp_content_width(187.6), 188.0);
        // 首次渲染时 DOM 还没排版，量到 0 不能把窗口缩成一条缝
        assert_eq!(clamp_content_width(0.0), MIN_CONTENT_WIDTH);
        assert_eq!(clamp_content_width(-5.0), MIN_CONTENT_WIDTH);
        assert_eq!(clamp_content_width(f64::NAN), MIN_CONTENT_WIDTH);
        assert_eq!(clamp_content_width(f64::INFINITY), MIN_CONTENT_WIDTH);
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

    #[test]
    fn 展开态高度等于信息栏加模块高度加圆点区加底部溢出() {
        let (width, height) = panel_window_size(116.0);

        assert_eq!(width, 456.0 + 20.0);
        assert_eq!(height, 34.0 + 116.0 + 24.0 + 10.0);
    }

    #[test]
    fn 展开态宽度与模块高度无关() {
        assert_eq!(panel_window_size(0.0).0, panel_window_size(500.0).0);
    }

    #[test]
    fn 总高度与窗口高度只差底部溢出() {
        assert_eq!(
            panel_window_size(116.0).1,
            panel_total_height(116.0) + SHADOW_OVERFLOW
        );
    }

    #[test]
    fn 溢出区容得下反圆角() {
        // 反圆角向左右各外扩 8px，窗口只有 6px 时会被裁掉一角
        assert!(SHADOW_OVERFLOW >= CORNER_FILLET);
    }
}
