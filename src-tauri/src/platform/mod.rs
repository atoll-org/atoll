//! 平台层：窗口几何、Win32 扩展样式与焦点让渡。
//!
//! 几何计算刻意保持与 Win32 无关，让 `cargo test --lib` 能在不启动窗口的情况下
//! 覆盖边界值；样式与焦点是 Win32 的薄封装，真实行为需要真机验证。

pub mod focus;
pub mod geometry;
mod win32;
mod window;

pub use window::{apply_state, place_compact};

use tauri::WebviewWindow;

/// 主窗口启动时的完整形态：先摆位置，再叠 Win32 扩展样式。
///
/// 顺序不能反：`WS_EX_TOOLWINDOW` 会让窗口从 Alt-Tab 列表消失，而窗口还没定位时
/// 用户看到的就是「一个从默认位置闪过再跳走」的空窗。
pub fn setup_overlay(window: &WebviewWindow) -> tauri::Result<()> {
    place_compact(window)?;
    win32::apply_overlay_styles(window)?;
    Ok(())
}
