//! 输入焦点的临时让渡。
//!
//! 窗口常态带 `WS_EX_NOACTIVATE`：点击不会激活窗口，这是「不打断当前应用」的前提。
//! 但待办输入框需要键盘焦点，所以进入输入态时必须显式撤销该样式并接管前台，
//! 退出时恢复样式并把焦点交还给进入之前的那个窗口（PRD §4.2）。
//!
//! 这个切换刻意做成显式的、带状态的：重复进入不覆盖首次记录的原窗口，
//! 否则焦点会还到一个中间态窗口上，用户感觉「切走后再也回不去原来的应用」。

use std::ffi::c_void;
use std::sync::Mutex;

use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowLongPtrW, GWL_EXSTYLE, SetForegroundWindow, SetWindowLongPtrW,
    WS_EX_NOACTIVATE,
};

/// 按位加上或去掉 `WS_EX_NOACTIVATE`，其余扩展样式位保持不变。
///
/// 直接赋值会丢掉 Tauri 为透明窗口设置的 `WS_EX_LAYERED`，窗口会瞬间变成不透明黑块。
fn with_noactivate(style: u32, enabled: bool) -> u32 {
    if enabled {
        style | WS_EX_NOACTIVATE.0
    } else {
        style & !WS_EX_NOACTIVATE.0
    }
}

fn apply_noactivate(hwnd: HWND, enabled: bool) {
    // 扩展样式是 32 位；用 u32 中转避免 isize 高位符号扩展把样式位带歪。
    let current = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32 };
    unsafe {
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, with_noactivate(current, enabled) as isize);
    }
}

/// 租约的纯状态部分，与 Win32 解耦以便单测。
#[derive(Default)]
struct LeaseState {
    /// 进入输入态时的前台窗口；`None` 表示当前不持有租约。
    previous: Option<isize>,
}

impl LeaseState {
    /// 返回 `true` 表示本次是真正进入输入态。
    fn begin(&mut self, foreground: isize) -> bool {
        if self.previous.is_some() {
            return false;
        }
        self.previous = Some(foreground);
        true
    }

    fn end(&mut self) -> Option<isize> {
        self.previous.take()
    }
}

/// 焦点租约。作为 Tauri 的托管状态存活于整个进程。
#[derive(Default)]
pub struct FocusLease {
    state: Mutex<LeaseState>,
}

impl FocusLease {
    /// 进入输入态：撤销不可激活位，并记下当前前台窗口。
    pub fn acquire(&self, hwnd: HWND) {
        let foreground = unsafe { GetForegroundWindow().0 as isize };
        let fresh = {
            let mut state = self.state.lock().unwrap_or_else(|err| err.into_inner());
            state.begin(foreground)
        };
        if !fresh {
            return;
        }
        apply_noactivate(hwnd, false);
    }

    /// 退出输入态：恢复不可激活位，把焦点还给进入前的窗口。
    pub fn release(&self, hwnd: HWND) {
        let previous = {
            let mut state = self.state.lock().unwrap_or_else(|err| err.into_inner());
            state.end()
        };

        apply_noactivate(hwnd, true);

        // 0 表示进入时没有前台窗口（例如从桌面点击），此时不该把焦点塞给任何窗口。
        if let Some(previous) = previous.filter(|handle| *handle != 0) {
            unsafe {
                let _ = SetForegroundWindow(HWND(previous as *mut c_void));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::UI::WindowsAndMessaging::{WS_EX_TOOLWINDOW, WS_EX_TOPMOST};

    #[test]
    fn 撤销不可激活位时保留工具窗口与置顶位() {
        let style = WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0 | WS_EX_TOPMOST.0;

        let actual = with_noactivate(style, false);

        assert_eq!(actual & WS_EX_NOACTIVATE.0, 0, "撤销后不应残留不可激活位");
        assert_eq!(actual & WS_EX_TOOLWINDOW.0, WS_EX_TOOLWINDOW.0, "工具窗口位丢失会让窗口重新出现在 Alt-Tab");
        assert_eq!(actual & WS_EX_TOPMOST.0, WS_EX_TOPMOST.0, "置顶位丢失会让胶囊被其他窗口盖住");
    }

    #[test]
    fn 恢复不可激活位不影响其他位() {
        let style = WS_EX_TOOLWINDOW.0;

        let actual = with_noactivate(style, true);

        assert_eq!(actual, WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0);
    }

    #[test]
    fn 重复进入输入态不覆盖最初记录的前台窗口() {
        let mut state = LeaseState::default();

        assert!(state.begin(100), "首次进入应真正接管");
        assert!(!state.begin(200), "已在输入态时第二次进入应被忽略");
        assert_eq!(state.end(), Some(100), "焦点要还给最初那个应用，而不是中间的某个窗口");
    }

    #[test]
    fn 未进入输入态时释放是空操作() {
        let mut state = LeaseState::default();

        assert_eq!(state.end(), None);
        assert_eq!(state.end(), None, "连续释放不应产生可归还的句柄");
    }
}
