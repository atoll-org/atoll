//! 按需命令：由前端主动触发的动作。
//!
//! 实时数据（媒体、剪贴板）一律走事件推送，不用 invoke 轮询（PRD §4.3）。

use tauri::{AppHandle, Emitter, State as TauriState, WebviewWindow};

use crate::clipboard::{ClipItem, ClipboardHandle};
use crate::media::{ControlAction, MediaHandle, MediaSnapshot};
use crate::platform::focus::FocusLease;
use crate::platform::{apply_state, geometry};
use crate::state::State;
use crate::state::runtime::StateHandle;
use crate::todo::{TodoHandle, TodoItem};

/// 设置面板的命令单独成文件。
///
/// 必须 `pub`：`generate_handler!` 要解析到命令宏生成的隐藏项，走重新导出拿不到。
pub mod settings;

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
pub fn commit_collapse(
    window: WebviewWindow,
    handle: TauriState<'_, StateHandle>,
) -> Result<(), String> {
    let width = handle.compact_width();
    apply_state(&window, State::Collapsed, 0.0, width).map_err(|err| err.to_string())
}

/// 点击胶囊：立即展开，不等 400ms 悬停。
#[tauri::command]
pub fn expand_now(handle: TauriState<'_, StateHandle>) {
    handle.expand_now();
}

/// 当前窗口状态。
///
/// 前端挂载时先问一次，不能假设「刚启动一定是收起」：WebView 重新加载
/// （开发时每次热更新都会）时机器可能正处在展开态，只订阅事件的前端会永远
/// 停在收起——窗口是面板尺寸，面板却不渲染，胶囊被拉得和面板一样宽。
#[tauri::command]
pub fn window_state(handle: TauriState<'_, StateHandle>) -> State {
    handle.current()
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
    let width = handle.compact_width();
    apply_state(&window, State::Expanded, height, width).map_err(|err| err.to_string())
}

/// 调整胶囊宽度：前端测量摘要文本后下发（PRD §7.4 的 140–320 自适应）。
///
/// 与 `set_panel_height` 同一套策略：先记录再按需应用。展开态下窗口是面板尺寸，
/// 此时改宽度会把面板挤窄，所以只存不应用；收起/悬停态才真正改窗口。
#[tauri::command]
pub fn set_compact_width(
    window: WebviewWindow,
    handle: TauriState<'_, StateHandle>,
    width: f64,
) -> Result<(), String> {
    let width = geometry::clamp_content_width(width);
    // 钳制后都是整数，差值小于半像素即可认定没变。宽度没变就不动窗口：
    // 每次 set_size 都会重新居中，频繁调用会让胶囊抖。
    if (handle.compact_width() - width).abs() < 0.5 {
        return Ok(());
    }
    handle.store_compact_width(width);

    match handle.current() {
        State::Collapsed | State::Near => {
            apply_state(&window, State::Collapsed, 0.0, width).map_err(|err| err.to_string())
        }
        // 展开态：只记录，收起时由 commit_collapse 用上
        State::Expanded => Ok(()),
    }
}

/// 首帧媒体快照：前端挂载时读一次，之后靠 `atoll://media` 事件增量更新。
#[tauri::command]
pub fn media_snapshot(handle: TauriState<'_, MediaHandle>) -> Option<MediaSnapshot> {
    handle.snapshot()
}

/// 播放控制。网易云降级态由宿主改走模拟媒体键（PRD §6.2）。
#[tauri::command]
pub fn media_control(handle: TauriState<'_, MediaHandle>, action: ControlAction) {
    handle.control(action);
}

/// 首帧剪贴板历史：前端挂载时读一次，之后靠 `atoll://clipboard` 事件增量更新。
#[tauri::command]
pub fn clipboard_items(handle: TauriState<'_, ClipboardHandle>) -> Vec<ClipItem> {
    handle.items()
}

/// 把某条记录复制回剪贴板（PRD §6.3）。返回是否成功，前端据此给一次性反馈。
#[tauri::command]
pub fn clipboard_copy(handle: TauriState<'_, ClipboardHandle>, id: u64) -> bool {
    handle.copy(id)
}

/// 清空全部历史（隐私硬性要求，设置页与后续入口共用）。
#[tauri::command]
pub fn clipboard_clear(app: AppHandle, handle: TauriState<'_, ClipboardHandle>) {
    handle.clear();
    let _ = app.emit(crate::clipboard::CLIPBOARD_EVENT, handle.items());
}

/// 首帧待办列表：前端挂载时读一次，之后靠 `atoll://todo` 事件增量更新。
#[tauri::command]
pub fn todo_items(handle: TauriState<'_, TodoHandle>) -> Vec<TodoItem> {
    handle.items()
}

/// 新增待办。空白与超长文本由模型层拒绝，这里不做二次校验。
#[tauri::command]
pub fn todo_add(handle: TauriState<'_, TodoHandle>, text: String) {
    handle.add(&text);
}

#[tauri::command]
pub fn todo_toggle(handle: TauriState<'_, TodoHandle>, id: u64) {
    handle.toggle(id);
}

#[tauri::command]
pub fn todo_remove(handle: TauriState<'_, TodoHandle>, id: u64) {
    handle.remove(id);
}
