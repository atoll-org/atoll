//! 按需命令：由前端主动触发的动作。
//!
//! 实时数据（媒体、剪贴板）一律走事件推送，不用 invoke 轮询（PRD §4.3）。

use tauri::{State, WebviewWindow};

use crate::platform::focus::FocusLease;

/// 进入文本输入态：允许窗口被激活，并接管前台以接收键盘输入。
#[tauri::command]
pub fn begin_text_input(window: WebviewWindow, lease: State<'_, FocusLease>) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|err| err.to_string())?;
    lease.acquire(hwnd);

    // SetFocus 只对同线程窗口有效，必须在主线程上执行；在命令线程直接调会静默失败，
    // 表现为「输入框有光标但敲键盘没反应」。
    let handle = window.clone();
    window
        .run_on_main_thread(move || {
            if let Err(err) = handle.set_focus() {
                eprintln!("聚焦主窗口失败：{err}");
            }
        })
        .map_err(|err| err.to_string())
}

/// 退出文本输入态：恢复不可激活，并把焦点还给进入前的窗口。
#[tauri::command]
pub fn end_text_input(window: WebviewWindow, lease: State<'_, FocusLease>) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|err| err.to_string())?;
    lease.release(hwnd);
    Ok(())
}
