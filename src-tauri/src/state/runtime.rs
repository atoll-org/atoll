//! 光标轮询：状态机的真实输入来源。
//!
//! 只能轮询不能监听：Windows 不给「光标进入/离开任意窗口」的事件，鼠标钩子又需要
//! 全局注入且影响其他进程。50ms 一次的 `GetCursorPos` 是本机开销可忽略的做法。

use std::ffi::c_void;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetWindowRect};

use super::{Frame, Machine, State};
use crate::geom::{Point, Rect};
use crate::platform::apply_state;
use crate::platform::geometry::SHADOW_OVERFLOW;

/// 轮询间隔。50ms 足够让 400ms 的悬停阈值误差不超过一个周期，
/// 又不至于让常驻进程产生可测量的 CPU 占用。
pub const POLL_INTERVAL: Duration = Duration::from_millis(50);

/// 状态事件的名称。前端按这个通道渲染胶囊或面板。
pub const STATE_EVENT: &str = "atoll://state";

/// 共享的状态机句柄。轮询线程与命令（点击、快捷键）都要改它。
#[derive(Clone)]
pub struct StateHandle {
    machine: Arc<Mutex<Machine>>,
}

impl StateHandle {
    /// 启动轮询线程并返回句柄。
    pub fn spawn(app: &AppHandle) -> Self {
        let machine = Arc::new(Mutex::new(Machine::new()));

        let window = app
            .get_webview_window("main")
            .expect("轮询线程启动前主窗口必须已创建");
        // HWND 不实现 Send，把裸指针转成整数带进线程，再在那边还原。
        let hwnd = window.hwnd().expect("读取窗口句柄失败").0 as isize;
        let scale = window.scale_factor().unwrap_or(1.0);

        let shared = machine.clone();
        let app = app.clone();
        thread::Builder::new()
            .name("atoll-cursor".into())
            .spawn(move || poll_loop(app, shared, hwnd, scale))
            .expect("无法创建光标轮询线程");

        Self { machine }
    }

    /// 点击胶囊：立即展开。
    pub fn expand_now(&self) -> Option<State> {
        self.machine
            .lock()
            .unwrap_or_else(|err| err.into_inner())
            .expand_now()
    }

    /// 全局快捷键：展开与收起切换。
    pub fn toggle(&self) -> State {
        self.machine
            .lock()
            .unwrap_or_else(|err| err.into_inner())
            .toggle()
    }

    pub fn current(&self) -> State {
        self.machine
            .lock()
            .unwrap_or_else(|err| err.into_inner())
            .state()
    }
}

fn poll_loop(app: AppHandle, machine: Arc<Mutex<Machine>>, hwnd: isize, scale: f64) {
    let hwnd = HWND(hwnd as *mut c_void);

    loop {
        thread::sleep(POLL_INTERVAL);

        let (Some(cursor), Some(content)) = (cursor_logical(scale), content_rect(hwnd, scale))
        else {
            // 窗口正在销毁时读不到矩形，跳过这一帧即可
            continue;
        };

        // 取旧状态与推进状态必须在一把锁里完成，否则两次加锁之间
        // 可能被命令线程插进来 toggle，previous 与实际迁移对不上。
        let (previous, changed) = {
            let mut guard = machine.lock().unwrap_or_else(|err| err.into_inner());
            let previous = guard.state();
            let changed = guard.on_frame(Frame {
                now: Instant::now(),
                cursor,
                content,
            });
            (previous, changed)
        };

        if let Some(next) = changed {
            react(&app, previous, next);
        }
    }
}

/// 状态变化后的动作：窗口尺寸与前端事件。
fn react(app: &AppHandle, previous: State, next: State) {
    match next {
        State::Expanded => {
            // 先让窗口变大，再通知前端播内容动画；顺序反了动画会被窗口裁掉
            resize_on_main(app);
            let _ = app.emit(STATE_EVENT, next);
        }
        State::Collapsed => {
            if previous == State::Expanded {
                // 收起要播 180ms 动画（PRD §3.5），窗口保持原尺寸等前端回调 commit_collapse
                let _ = app.emit(STATE_EVENT, next);
            }
            // 从 Near 退回时窗口尺寸本来就没变，不需要任何动作
        }
        State::Near => {}
    }
}

fn resize_on_main(app: &AppHandle) {
    let app = app.clone();
    let _ = app.clone().run_on_main_thread(move || {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        if let Err(err) = apply_state(&window, State::Expanded, super::PLACEHOLDER_PANEL_HEIGHT) {
            eprintln!("展开窗口失败：{err}");
        }
    });
}

fn cursor_logical(scale: f64) -> Option<Point> {
    let mut point = POINT::default();
    unsafe { GetCursorPos(&mut point) }.ok()?;
    Some(Point::new(
        point.x as f64 / scale,
        point.y as f64 / scale,
    ))
}

/// 窗口当前的可见内容矩形：整窗内缩掉透明阴影溢出。
fn content_rect(hwnd: HWND, scale: f64) -> Option<Rect> {
    let mut rect = RECT::default();
    unsafe { GetWindowRect(hwnd, &mut rect) }.ok()?;

    let full = Rect::new(
        rect.left as f64 / scale,
        rect.top as f64 / scale,
        (rect.right - rect.left) as f64 / scale,
        (rect.bottom - rect.top) as f64 / scale,
    );
    Some(full.shrink(SHADOW_OVERFLOW))
}
