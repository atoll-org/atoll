//! 剪贴板模块的宿主侧：监听、去重上限、持久化、复制回写（PRD §6.3）。

mod history;
mod win;

pub use history::ClipItem;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Emitter, Manager};

use history::{History, PushOutcome};

/// 历史变化事件。载荷是完整的列表（最多 50 条，整体推送比增量简单且不会错序）。
pub const CLIPBOARD_EVENT: &str = "atoll://clipboard";

/// 回写后的回声窗口。
///
/// 我们写回剪贴板同样会触发 `WM_CLIPBOARDUPDATE`，不识别出来就会把刚点的旧记录
/// 又当成新内容插到最前面。只在这个窗口内、且文本完全一致时才认定是回声：
/// 超过窗口就当作真实的复制，避免把用户后来的操作误吞。
pub const ECHO_WINDOW: Duration = Duration::from_millis(500);

/// 一次自己造成的剪贴板变化。
#[derive(Debug)]
pub struct PendingEcho {
    text: String,
    at: Instant,
}

/// 判断这次变化是不是自己回写造成的。命中（或过期）都会清掉挂起状态。
pub fn is_self_echo(pending: &mut Option<PendingEcho>, text: &str, now: Instant) -> bool {
    let Some(echo) = pending.as_ref() else {
        return false;
    };

    if now.saturating_duration_since(echo.at) > ECHO_WINDOW {
        *pending = None;
        return false;
    }
    if echo.text == text {
        *pending = None;
        return true;
    }
    false
}

/// 监听线程与命令共用的状态。
struct Shared {
    history: History,
    path: PathBuf,
    pending_echo: Option<PendingEcho>,
}

/// 剪贴板模块的宿主句柄。
#[derive(Clone)]
pub struct ClipboardHandle {
    shared: Arc<Mutex<Shared>>,
}

impl ClipboardHandle {
    /// 启动监听：先读盘恢复历史，再挂系统监听。
    pub fn spawn(app: &AppHandle) -> Self {
        let path = app
            .path()
            .app_data_dir()
            .map(|dir| history::store_path(&dir))
            .unwrap_or_else(|_| PathBuf::from("clipboard.json"));
        let history = History::from_items(history::load(&path));

        let handle = Self {
            shared: Arc::new(Mutex::new(Shared {
                history,
                path,
                pending_echo: None,
            })),
        };

        let shared = handle.shared.clone();
        let app = app.clone();
        win::spawn_listener(move |text| record(&shared, &app, text));

        handle
    }

    pub fn items(&self) -> Vec<ClipItem> {
        self.lock().history.to_vec()
    }

    /// 复制回剪贴板。返回是否成功，前端据此决定要不要给「已复制」反馈。
    pub fn copy(&self, id: u64) -> bool {
        let text = {
            let guard = self.lock();
            match guard.history.get(id) {
                Some(item) => item.text.clone(),
                None => return false,
            }
        };

        {
            let mut guard = self.lock();
            guard.pending_echo = Some(PendingEcho {
                text: text.clone(),
                at: Instant::now(),
            });
        }

        win::write_text(&text)
    }

    pub fn clear(&self) {
        let (items, path) = {
            let mut guard = self.lock();
            guard.history.clear();
            (guard.history.to_vec(), guard.path.clone())
        };
        // 清空后立刻落盘：这是隐私操作（PRD §6.3 硬性），不能等到下次变更才写
        if let Err(err) = history::save(&path, &items) {
            eprintln!("清空剪贴板历史后写盘失败：{err}");
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Shared> {
        self.shared.lock().unwrap_or_else(|err| err.into_inner())
    }
}

/// 收到一条新复制的文本：去重、入库、落盘、推送。
fn record(shared: &Arc<Mutex<Shared>>, app: &AppHandle, text: String) {
    let mut guard = shared.lock().unwrap_or_else(|err| err.into_inner());

    if is_self_echo(&mut guard.pending_echo, &text, Instant::now()) {
        return;
    }

    match guard.history.push(text, now_ms()) {
        PushOutcome::Added => {}
        PushOutcome::Duplicate | PushOutcome::Ignored => return,
    }

    let items = guard.history.to_vec();
    if let Err(err) = history::save(&guard.path, &items) {
        eprintln!("剪贴板历史写盘失败：{err}");
    }
    drop(guard);

    let _ = app.emit(CLIPBOARD_EVENT, &items);
}

/// 当前时刻（Unix 毫秒）。相对时间由前端算，这里只给基准。
fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn echo(text: &str, at: Instant) -> Option<PendingEcho> {
        Some(PendingEcho {
            text: text.into(),
            at,
        })
    }

    #[test]
    fn 没有回写时正常入库() {
        let mut pending = None;
        assert!(!is_self_echo(&mut pending, "外部复制", Instant::now()));
    }

    #[test]
    fn 窗口内文本一致认定为回声() {
        let start = Instant::now();
        let mut pending = echo("回写的文本", start);

        assert!(is_self_echo(&mut pending, "回写的文本", start + Duration::from_millis(50)));
        // 命中后清空，不会连续吞掉两次
        assert!(!is_self_echo(&mut pending, "回写的文本", start + Duration::from_millis(60)));
    }

    #[test]
    fn 文本不一致不算回声() {
        let start = Instant::now();
        let mut pending = echo("回写的文本", start);

        // 用户在这期间复制了别的内容，必须照常入库
        assert!(!is_self_echo(&mut pending, "别的内容", start + Duration::from_millis(10)));
    }

    #[test]
    fn 超出窗口的回声作废() {
        let start = Instant::now();
        let mut pending = echo("回写的文本", start);

        assert!(!is_self_echo(
            &mut pending,
            "回写的文本",
            start + ECHO_WINDOW + Duration::from_millis(1)
        ));
        assert!(pending.is_none());
    }

    #[test]
    fn 时间基准倒退时按窗口内处理且不panic() {
        let start = Instant::now();
        let mut pending = echo("文本", start + Duration::from_millis(100));

        // Instant 单调，正常不会倒退；真倒退了也不能炸，按「仍在窗口内」处理
        assert!(is_self_echo(&mut pending, "文本", start));
    }
}
