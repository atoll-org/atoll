//! 主窗口的形态：透明、无边框、置顶，贴主显示器顶部居中。

use tauri::{LogicalPosition, LogicalSize, WebviewWindow};

use super::geometry;
use crate::state::State;

/// 按状态摆放窗口：先定尺寸，再贴主显示器顶边居中。
///
/// 尺寸变化后必须重新居中：紧凑态与展开态宽度差 228px，只改尺寸不改位置会让面板
/// 偏到屏幕右侧。坐标用逻辑像素计算，缩放交给系统，保证 100%/125%/150% 三档下
/// 胶囊高度都是 32 逻辑像素（PRD §8）。
///
/// `compact_width` 是胶囊宽度（已含左右内边距），由前端按摘要内容测量后下发。
pub fn apply_state(
    window: &WebviewWindow,
    state: State,
    expanded_height: f64,
    compact_width: f64,
) -> tauri::Result<()> {
    let (width, height) = match state {
        State::Collapsed | State::Near => geometry::compact_window_size(compact_width),
        State::Expanded => geometry::panel_window_size(expanded_height),
    };

    window.set_size(LogicalSize::new(width, height))?;
    center_on_primary(window, width)
}

/// 启动时的形态：收起态，宽度取最小值。
pub fn place_compact(window: &WebviewWindow) -> tauri::Result<()> {
    apply_state(
        window,
        State::Collapsed,
        0.0,
        geometry::DEFAULT_CONTENT_WIDTH,
    )
}

fn center_on_primary(window: &WebviewWindow, width: f64) -> tauri::Result<()> {
    // 多显示器场景固定主显示器（PRD §3.1）；主显示器查询失败时才退回窗口所在显示器。
    let monitor = match window.primary_monitor()? {
        Some(monitor) => Some(monitor),
        None => window.current_monitor()?,
    };
    let Some(monitor) = monitor else {
        // 拿不到显示器信息时保留系统给的默认位置：宁可位置不理想，也不要算出一个意外坐标。
        return Ok(());
    };

    let scale = monitor.scale_factor();
    let origin_x = monitor.position().x as f64 / scale;
    let origin_y = monitor.position().y as f64 / scale;
    let screen_width = monitor.size().width as f64 / scale;

    let x = origin_x + geometry::top_centered_x(screen_width, width);
    window.set_position(LogicalPosition::new(x, origin_y))
}
