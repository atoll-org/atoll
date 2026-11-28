//! 平台层：窗口几何、Win32 扩展样式与焦点让渡。
//!
//! Atoll 只面向 Windows（PRD §0），但几何与状态逻辑刻意保持与 Win32 无关，
//! 让 `cargo test --lib` 能在不启动窗口的情况下覆盖边界值。

pub mod geometry;
mod window;

#[cfg(windows)]
mod win32;

use tauri::WebviewWindow;

/// 主窗口启动时的完整形态：先摆位置，再叠 Win32 扩展样式。
///
/// 顺序不能反：样式里的 `WS_EX_TOOLWINDOW` 会让窗口在 Alt-Tab 列表里消失，
/// 而窗口还没定位时用户看到的就是「一个从默认位置闪过的空窗」。
pub fn setup_overlay(window: &WebviewWindow) -> tauri::Result<()> {
    window::place_compact(window)?;

    #[cfg(windows)]
    win32::apply_overlay_styles(window)?;

    Ok(())
}
