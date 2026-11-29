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
use crate::platform::geometry::{DEFAULT_CONTENT_WIDTH, SHADOW_OVERFLOW, compact_window_size};

/// 轮询间隔。50ms 足够让 400ms 的悬停阈值误差不超过一个周期，
/// 又不至于让常驻进程产生可测量的 CPU 占用。
pub const POLL_INTERVAL: Duration = Duration::from_millis(50);

/// 状态事件的名称。前端按这个通道渲染胶囊或面板。
pub const STATE_EVENT: &str = "atoll://state";

/// 共享的状态机句柄。轮询线程、点击命令、全局快捷键都要改它。
#[derive(Clone)]
pub struct StateHandle {
    machine: Arc<Mutex<Machine>>,
    /// 当前激活模块声明的展开高度。前端切换 tab 时更新，展开时直接用这个值，
    /// 避免 Rust 侧再存一份「现在该多高」而与注册表脱节。
    panel_height: Arc<Mutex<f64>>,
    /// 胶囊宽度。由前端测量摘要文本后下发（PRD §7.4 的 140–320 自适应），
    /// 展开态用不到，但要存着：收起时窗口要靠它缩回去。
    compact_width: Arc<Mutex<f64>>,
    app: AppHandle,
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
        let app_for_thread = app.clone();
        thread::Builder::new()
            .name("atoll-cursor".into())
            .spawn(move || poll_loop(app_for_thread, shared, hwnd, scale))
            .expect("无法创建光标轮询线程");

        Self {
            machine,
            panel_height: Arc::new(Mutex::new(super::PLACEHOLDER_PANEL_HEIGHT)),
            compact_width: Arc::new(Mutex::new(DEFAULT_CONTENT_WIDTH)),
            app: app.clone(),
        }
    }

    /// 记下当前模块的展开高度。是否立即应用由调用方决定。
    pub fn store_panel_height(&self, height: f64) {
        *self.panel_height.lock().unwrap_or_else(|err| err.into_inner()) = height;
    }

    pub fn panel_height(&self) -> f64 {
        *self.panel_height.lock().unwrap_or_else(|err| err.into_inner())
    }

    /// 记下胶囊宽度。是否立即应用由调用方决定。
    ///
    /// 入参必须已钳制：这里的值会被收起动作直接拿去定窗口尺寸。
    pub fn store_compact_width(&self, width: f64) {
        *self
            .compact_width
            .lock()
            .unwrap_or_else(|err| err.into_inner()) = width;
    }

    pub fn compact_width(&self) -> f64 {
        *self.compact_width.lock().unwrap_or_else(|err| err.into_inner())
    }

    /// 点击胶囊：立即展开。
    pub fn expand_now(&self) {
        self.transition(|machine| machine.expand_now());
    }

    /// 全局快捷键：展开与收起切换。
    pub fn toggle(&self) {
        self.transition(|machine| Some(machine.toggle()));
    }

    pub fn current(&self) -> State {
        self.machine
            .lock()
            .unwrap_or_else(|err| err.into_inner())
            .state()
    }

    /// 在锁内完成一次迁移并立刻应用副作用。
    ///
    /// 取旧状态与迁移必须原子：中间被轮询线程插进来时，
    /// `react` 会拿错误的 previous 去判断「是不是从展开退回收起」。
    fn transition<F>(&self, step: F)
    where
        F: FnOnce(&mut Machine) -> Option<State>,
    {
        let (previous, next) = {
            let mut guard = self.machine.lock().unwrap_or_else(|err| err.into_inner());
            let previous = guard.state();
            (previous, step(&mut guard))
        };

        if let Some(next) = next {
            react(&self.app, previous, next);
        }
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
            // 顺序是这里唯一重要的事：先把窗口改成面板尺寸，再通知前端。
            //
            // 反过来的话（先 emit 再排队改尺寸）前端会在「胶囊大小的窗口」里起动画：
            // 面板是按窗口铺满的，第一帧量到的是 200×36，缩放系数再乘一次，等窗口
            // 真正变大时布局又被重排一次——看起来就是旧的横向展开和新动画叠在一起。
            resize_expanded(app);
            let _ = app.emit(STATE_EVENT, next);
        }
        State::Collapsed => {
            if previous == State::Expanded {
                // 收起要播 180ms 动画（PRD §3.5），窗口保持原尺寸等前端回调 commit_collapse
                let _ = app.emit(STATE_EVENT, next);
                // 兜底：那条回调是「窗口缩回胶囊」的唯一信号，丢了（动画事件丢失、
                // 面板重挂载、IPC 卡住）窗口就会停在面板尺寸上——胶囊被拉成面板一样宽。
                // 过了动画时长再核对一次状态，还收着就直接收回去。
                schedule_collapse_settle(app.clone());
            }
            // 从 Near 退回时窗口尺寸本来就没变，不需要任何动作
        }
        State::Near => {}
    }
}

/// 把窗口直接改成展开尺寸。
///
/// 同步调用而不是 `run_on_main_thread` 排队：`set_panel_height` 也是从 IPC 线程
/// 直接调 `apply_state` 的，同一条路径已经在用；排队会让「窗口变大」晚于「通知
/// 前端」，而这两个动作的先后正是展开动画不撕裂的前提。
fn resize_expanded(app: &AppHandle) {
    let handle = app.state::<StateHandle>();
    let height = handle.panel_height();
    let width = handle.compact_width();
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if let Err(err) = apply_state(&window, State::Expanded, height, width) {
        eprintln!("展开窗口失败：{err}");
    }
}

/// 收起动画播完后多久核对窗口尺寸。
///
/// 前端收起动画是 180ms，正常路径在 `animationend` 时就会回调 `commit_collapse`；
/// 这里只是兜底，所以留足余量，晚一点收也比永远收不回去好。
const COLLAPSE_SETTLE: Duration = Duration::from_millis(400);

/// 迟到的兜底核对：仍然收着、且窗口还比胶囊大，就自己缩回去。
fn schedule_collapse_settle(app: AppHandle) {
    thread::spawn(move || {
        thread::sleep(COLLAPSE_SETTLE);

        let handle = app.state::<StateHandle>();
        // 这期间又展开了：展开路径自己会定尺寸，这里不要插手
        if handle.current() != State::Collapsed {
            return;
        }
        let width = handle.compact_width();
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        if is_compact_size(&window, width) {
            // 正常路径已经收好，什么都不用做
            return;
        }
        if let Err(err) = apply_state(&window, State::Collapsed, 0.0, width) {
            eprintln!("兜底收起窗口失败：{err}");
        }
    });
}

/// 窗口当前是否已经是该内容宽度对应的胶囊尺寸。
fn is_compact_size(window: &tauri::WebviewWindow, content_width: f64) -> bool {
    let (target_w, target_h) = compact_window_size(content_width);
    let Ok(size) = window.inner_size() else {
        return false;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    // 半像素容差：高 DPI 下逻辑尺寸换算回物理像素会有取整误差
    (size.width as f64 / scale - target_w).abs() < 1.0
        && (size.height as f64 / scale - target_h).abs() < 1.0
}

fn cursor_logical(scale: f64) -> Option<Point> {
    let mut point = POINT::default();
    unsafe { GetCursorPos(&mut point) }.ok()?;
    Some(Point::new(point.x as f64 / scale, point.y as f64 / scale))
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
