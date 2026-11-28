//! 按需命令：由前端主动触发的动作。
//!
//! 实时数据（媒体、剪贴板）一律走事件推送，不用 invoke 轮询（PRD §4.3）。

use tauri::{State as TauriState, WebviewWindow};

use crate::platform::apply_state;
use crate::platform::focus::FocusLease;
use crate::state::State;
use crate::state::runtime::StateHandle;

/// 进入文本输入态：允许窗口被激活，并接管前台以接收键盘输入。
#[tauri::command]
pub fn begin_text_input(
    window: WebviewWindow,
    lease: TauriState<'_, FocusLease>,
) -> Result<(), String> {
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
pub fn end_text_input(
    window: WebviewWindow,
    lease: TauriState<'_, FocusLease>,
) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|err| err.to_string())?;
    lease.release(hwnd);
    Ok(())
}

/// 收起动画播完后把窗口缩回胶囊尺寸。
///
/// 收起由前端主导：窗口先保持面板大小，等 180ms 动画结束再缩，
/// 否则窗口先变小会把还没播完的收起动画直接裁掉。
#[tauri::command]
pub fn commit_collapse(window: WebviewWindow) -> Result<(), String> {
    apply_state(&window, State::Collapsed, 0.0).map_err(|err| err.to_string())
}

/// 点击胶囊：立即展开，不等 400ms 悬停。
#[tauri::command]
pub fn expand_now(handle: TauriState<'_, StateHandle>) {
    handle.expand_now();
}

/// 全局快捷键 Ctrl+Shift+M：展开与收起切换。
#[tauri::command]
pub fn toggle_expanded(handle: TauriState<'_, StateHandle>) {
    handle.toggle();
}

/// 调整展开面板的内容高度（tab 切换或模块请求）。
///
/// 高度先记在句柄里再按需应用：收起状态下只更新记录，等下次展开直接用，
/// 否则收起时改高度会把窗口撑成面板大小，而状态机还以为自己收着。
#[tauri::command]
pub fn set_panel_height(
    window: WebviewWindow,
    handle: TauriState<'_, StateHandle>,
    height: f64,
) -> Result<(), String> {
    // 防御性上限：模块声明的值再离谱也不该把面板撑到屏幕外
    let height = height.clamp(0.0, 1200.0);
    handle.store_panel_height(height);

    if handle.current() != State::Expanded {
        return Ok(());
    }
    apply_state(&window, State::Expanded, height).map_err(|err| err.to_string())
}
