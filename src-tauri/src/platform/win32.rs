//! Win32 扩展样式：把窗口移出 Alt-Tab，并禁止点击时窃取焦点。
//!
//! 这两件事 Tauri 的窗口配置覆盖不到：`skipTaskbar` 只管任务栏，Alt-Tab 列表由
//! `WS_EX_TOOLWINDOW` 决定；`focus: false` 只管创建时不聚焦，之后的点击仍会激活窗口。

use tauri::WebviewWindow;
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowLongPtrW, GWL_EXSTYLE, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
    SWP_NOZORDER, SetWindowLongPtrW, SetWindowPos, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
};

/// 给主窗口叠加 `WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE`。
///
/// 设置扩展样式后必须再发一次 `SWP_FRAMECHANGED`，否则从 Alt-Tab 列表移除不会生效——
/// 样式位已经写进去了，但窗口管理器没有重新读取它，表现为「进程重启后仍然出现在 Alt-Tab」。
pub fn apply_overlay_styles(window: &WebviewWindow) -> tauri::Result<()> {
    let hwnd = window.hwnd()?;
    unsafe {
        set_ex_styles(hwnd, WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0);
    }
    Ok(())
}

/// 按位叠加扩展样式，保留 Tauri 已经设置的位（如 `WS_EX_LAYERED` 用于透明）。
unsafe fn set_ex_styles(hwnd: HWND, styles: u32) {
    unsafe {
        let current = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, (current | styles) as isize);
        // 返回值 0 既可能是「原值为 0」也可能是失败，Win32 这条 API 本身不区分；
        // 后续的 SetWindowPos 会让样式真正生效，失败时窗口行为会立刻暴露。
        let _ = SetWindowPos(
            hwnd,
            Option::<HWND>::None,
            0,
            0,
            0,
            0,
            SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
}
