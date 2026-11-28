//! Win32 剪贴板：读写文本 + 变更监听（PRD §6.3）。
//!
//! 监听只能靠消息：`AddClipboardFormatListener` 把 `WM_CLIPBOARDUPDATE` 投递到
//! **注册监听的那个窗口**所在线程的消息队列。Tauri 主窗口的过程函数不归我们管，
//! 所以这里自建一个 message-only 窗口专门收这条消息。

use std::sync::OnceLock;
use std::sync::mpsc::{self, Sender};
use std::thread;

use windows::Win32::Foundation::{HANDLE, HGLOBAL, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::DataExchange::{
    AddClipboardFormatListener, CloseClipboard, EmptyClipboard, GetClipboardData,
    IsClipboardFormatAvailable, OpenClipboard, SetClipboardData,
};
use windows::Win32::System::Memory::{GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalUnlock};
use windows::Win32::System::Ole::CF_UNICODETEXT;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, HWND_MESSAGE, MSG,
    RegisterClassW, TranslateMessage, WM_CLIPBOARDUPDATE, WNDCLASSW,
};
use windows::core::{PCWSTR, w};

/// 打开剪贴板失败后的重试次数。
///
/// 剪贴板是全局独占资源：别的程序正在写入时 `OpenClipboard` 会直接失败。
/// 这种情况通常只持续几毫秒，重试比重试外层的整条链路简单得多。
const OPEN_RETRY: u32 = 5;
const OPEN_RETRY_DELAY: std::time::Duration = std::time::Duration::from_millis(10);

/// 消息循环到应用回调的通道。
///
/// 窗口过程函数没法捕获环境，只能通过静态变量把信号送出。Atoll 单实例、
/// 单监听，一个静态槽位足够；真要多实例再说。
static CHANGED: OnceLock<Sender<()>> = OnceLock::new();

/// 读取剪贴板中的文本。非文本内容返回 `None`（PRD §6.3 只记录文本）。
///
/// 整个过程都要重试：`OpenClipboard` 与 `GetClipboardData` 都可能因为别的程序
/// 正占着剪贴板而瞬时失败。监听回调已经触发过一次，读失败就等于丢一次复制，
/// 所以宁可多试几次也不能直接放弃。
pub fn read_text() -> Option<String> {
    let mut last_error = None;

    for attempt in 0..OPEN_RETRY {
        match unsafe { OpenClipboard(None) } {
            Ok(()) => {
                let available =
                    unsafe { IsClipboardFormatAvailable(CF_UNICODETEXT.0 as u32) }.is_ok();
                if !available {
                    // 图片、文件等非文本内容：不是错误，也没有重试的必要
                    let _ = unsafe { CloseClipboard() };
                    return None;
                }

                let text = unsafe { read_unicode_text() };
                let _ = unsafe { CloseClipboard() };
                if text.is_some() {
                    return text;
                }
            }
            Err(err) => last_error = Some(err),
        }

        if attempt + 1 < OPEN_RETRY {
            std::thread::sleep(OPEN_RETRY_DELAY);
        }
    }

    if let Some(err) = last_error {
        eprintln!("读取剪贴板失败：{err}");
    }
    None
}

/// 在已打开的剪贴板上取 `CF_UNICODETEXT`。调用方负责关闭。
unsafe fn read_unicode_text() -> Option<String> {
    let handle = unsafe { GetClipboardData(CF_UNICODETEXT.0 as u32) }.ok()?;
    if handle.is_invalid() {
        return None;
    }

    let pointer = unsafe { GlobalLock(as_hglobal(handle)) } as *const u16;
    if pointer.is_null() {
        return None;
    }

    // 剪贴板文本以 NUL 结尾，长度要自己数：GlobalSize 给的是字节数，
    // 对齐后可能比实际字符串长，用它会带出一串垃圾字符。
    let mut len = 0usize;
    while unsafe { *pointer.add(len) } != 0 {
        len += 1;
    }
    let text = String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(pointer, len) });

    let _ = unsafe { GlobalUnlock(as_hglobal(handle)) };
    Some(text)
}

/// `GetClipboardData` 给的是 `HANDLE`，`Global*` 系列要 `HGLOBAL`。
/// 两者都是裸指针的包装，这里显式转换而不是把类型混着用。
fn as_hglobal(handle: HANDLE) -> HGLOBAL {
    HGLOBAL(handle.0)
}

/// 把文本写入剪贴板。
///
/// 返回是否成功：失败时前端不该给出「已复制」的反馈。
pub fn write_text(text: &str) -> bool {
    let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
    let bytes = wide.len() * std::mem::size_of::<u16>();

    unsafe {
        if OpenClipboard(None).is_err() {
            return false;
        }

        let written = (|| {
            EmptyClipboard().ok()?;
            let handle = GlobalAlloc(GMEM_MOVEABLE, bytes).ok()?;
            let pointer = GlobalLock(handle) as *mut u16;
            if pointer.is_null() {
                return None;
            }
            std::ptr::copy_nonoverlapping(wide.as_ptr(), pointer, wide.len());
            let _ = GlobalUnlock(handle);

            // SetClipboardData 成功后内存归系统所有，不能自己释放
            SetClipboardData(CF_UNICODETEXT.0 as u32, Some(HANDLE(handle.0))).ok()?;
            Some(())
        })()
        .is_some();

        let _ = CloseClipboard();
        written
    }
}

/// 启动监听线程：每次剪贴板内容变化调用一次 `on_change`。
///
/// 线程贯穿应用生命周期，进程退出时随之结束，因此不提供 stop 接口。
pub fn spawn_listener<F>(on_change: F)
where
    F: Fn(String) + Send + 'static,
{
    let (tx, rx) = mpsc::channel::<()>();
    if CHANGED.set(tx).is_err() {
        // 已经有监听在跑：重复启动是调用方的 bug，多一个窗口只会收到双份通知
        eprintln!("剪贴板监听已存在，忽略重复启动");
        return;
    }

    thread::Builder::new()
        .name("atoll-clipboard".into())
        .spawn(move || {
            if let Err(err) = message_loop(rx, on_change) {
                eprintln!("剪贴板监听线程退出：{err}");
            }
        })
        .expect("无法创建剪贴板监听线程");
}

fn message_loop(
    rx: mpsc::Receiver<()>,
    on_change: impl Fn(String),
) -> windows::core::Result<()> {
    unsafe {
        let class_name = w!("AtollClipboardListener");
        let instance = WNDCLASSW {
            lpfnWndProc: Some(wnd_proc),
            lpszClassName: class_name,
            ..Default::default()
        };
        // 类名重复注册会失败，但窗口仍能创建——多实例场景不必在这里报错
        RegisterClassW(&instance);

        let window = CreateWindowExW(
            Default::default(),
            class_name,
            PCWSTR::null(),
            Default::default(),
            0,
            0,
            0,
            0,
            Some(HWND_MESSAGE),
            None,
            None,
            None,
        )?;

        AddClipboardFormatListener(window)?;

        let mut message = MSG::default();
        while GetMessageW(&mut message, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&message);
            DispatchMessageW(&message);

            // 窗口过程只投递「变了」的信号，读取与入库放在这里，
            // 免得在窗口过程里做重活把消息循环卡住
            while rx.try_recv().is_ok() {
                if let Some(text) = read_text() {
                    on_change(text);
                }
            }
        }
    }

    Ok(())
}

unsafe extern "system" fn wnd_proc(
    window: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if message == WM_CLIPBOARDUPDATE {
        if let Some(tx) = CHANGED.get() {
            let _ = tx.send(());
        }
        return LRESULT(0);
    }
    unsafe { DefWindowProcW(window, message, wparam, lparam) }
}

/// 便于测试的辅助：把 UTF-16 字节序列还原成字符串。
#[cfg(test)]
fn from_wide(bytes: &[u16]) -> String {
    let len = bytes.iter().position(|&unit| unit == 0).unwrap_or(bytes.len());
    String::from_utf16_lossy(&bytes[..len])
}

/// 判断句柄是否为空（`HANDLE` 的 `is_invalid` 在测试里不好构造）。
#[allow(dead_code)]
fn is_null(handle: HANDLE) -> bool {
    handle.0.is_null()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 按nul截断还原文本() {
        let mut wide: Vec<u16> = "剪贴板内容".encode_utf16().collect();
        wide.push(0);
        // GlobalSize 可能按 4 字节对齐，末尾会多出垃圾
        wide.extend([0x0041, 0x0042]);

        assert_eq!(from_wide(&wide), "剪贴板内容");
    }

    #[test]
    fn 没有nul结尾时取全部() {
        let wide: Vec<u16> = "abc".encode_utf16().collect();

        assert_eq!(from_wide(&wide), "abc");
    }

    #[test]
    fn 空缓冲还原为空串() {
        assert_eq!(from_wide(&[0]), "");
        assert_eq!(from_wide(&[]), "");
    }

    /// 往返验证写回路径。
    ///
    /// 默认忽略：它会覆盖用户当前的剪贴板内容，不能混在常规测试里跑。
    /// 需要时手动执行 `cargo test --lib -- --ignored 剪贴板往返`。
    #[test]
    #[ignore = "会覆盖系统剪贴板，需手动运行"]
    fn 剪贴板往返() {
        let text = "atoll 剪贴板往返测试 · roundtrip";

        assert!(write_text(text), "写入剪贴板失败");

        // 剪贴板是全局独占资源，本机可能装着剪贴板工具会立刻抢一次所有权，
        // 所以读回允许短暂重试，而不是一次读不到就判定写入有问题
        let mut read_back = None;
        for _ in 0..20 {
            read_back = read_text();
            if read_back.as_deref() == Some(text) {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }

        eprintln!("往返读回：{read_back:?}");
        assert_eq!(read_back.as_deref(), Some(text), "读回的内容与写入不一致");
    }
}
