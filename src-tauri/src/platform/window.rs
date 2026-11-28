//! 主窗口的形态：透明、无边框、置顶，贴主显示器顶部居中。

use tauri::{LogicalPosition, LogicalSize, WebviewWindow};

use super::geometry;

/// 按紧凑态几何摆放窗口：先定尺寸，再贴主显示器顶边居中。
///
/// 用逻辑像素计算坐标，缩放交给系统处理，保证 100%/125%/150% 三档下胶囊高度
/// 都是 32 逻辑像素（PRD §8）。
pub fn place_compact(window: &WebviewWindow) -> tauri::Result<()> {
    let (width, height) = geometry::compact_window_size(geometry::DEFAULT_CONTENT_WIDTH);
    window.set_size(LogicalSize::new(width, height))?;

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
    window.set_position(LogicalPosition::new(x, origin_y))?;
    Ok(())
}
