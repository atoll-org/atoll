//! 窗口状态机：Collapsed / Near / Expanded。
//!
//! 判定放在 Rust 侧不是架构偏好，是能力限制：窗口收不到「窗外」的鼠标事件，
//! 前端无法知道自己是否已经离开面板，因此展开与收起只能由原生层按光标位置判定
//! （PRD §3.4）。
//!
//! Detail 不是这里的第四个状态：它只是面板内的栈式导航，窗口尺寸不变，
//! 由前端自行管理（PRD §3.2）。

use std::time::{Duration, Instant};

use serde::Serialize;

use crate::geom::{Point, Rect};

/// 光标进入这个距离以内算「靠近」（PRD §3.4）。
pub const NEAR_MARGIN: f64 = 16.0;

/// 在胶囊内停留多久自动展开（PRD §3.4）。
pub const HOVER_DELAY: Duration = Duration::from_millis(400);

/// 光标离开后保持展开的缓冲时间（PRD §3.4）。
pub const COLLAPSE_GRACE: Duration = Duration::from_millis(300);

/// 面板内容区高度的占位值。
///
/// 模块系统接入后，展开高度由各模块在元信息里声明的 `expandedHeight` 决定
/// （PRD §3.3、§5.1）。在此之前先按媒体模块的声明值占位，避免窗口高度凭感觉定。
pub const PLACEHOLDER_PANEL_HEIGHT: f64 = 148.0;

pub mod runtime;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Collapsed,
    Near,
    Expanded,
}

/// 一次轮询观测到的输入。
#[derive(Debug, Clone, Copy)]
pub struct Frame {
    pub now: Instant,
    pub cursor: Point,
    /// 当前可见内容的矩形（胶囊或面板），已扣掉阴影溢出。
    pub content: Rect,
}

/// 状态机。持有停留计时与收起宽限计时，两个计时都按 `Frame::now` 推进，
/// 因此测试可以任意构造时间，不需要真的等 400ms。
pub struct Machine {
    state: State,
    /// 光标开始停在胶囊内的时刻；离开胶囊立刻清空。
    hover_since: Option<Instant>,
    /// 光标离开外扩区的时刻，用于收起宽限。
    left_at: Option<Instant>,
}

impl Default for Machine {
    fn default() -> Self {
        Self::new()
    }
}

impl Machine {
    pub fn new() -> Self {
        Self {
            state: State::Collapsed,
            hover_since: None,
            left_at: None,
        }
    }

    pub fn state(&self) -> State {
        self.state
    }

    /// 喂入一次观测。返回 `Some` 表示状态发生了变化。
    pub fn on_frame(&mut self, frame: Frame) -> Option<State> {
        let inside_near = frame.content.expand(NEAR_MARGIN).contains(frame.cursor);

        if !inside_near {
            self.hover_since = None;

            return match self.state {
                State::Expanded => {
                    let left_at = match self.left_at {
                        Some(at) => at,
                        None => {
                            self.left_at = Some(frame.now);
                            frame.now
                        }
                    };
                    if frame.now.duration_since(left_at) >= COLLAPSE_GRACE {
                        self.left_at = None;
                        Some(self.set(State::Collapsed))
                    } else {
                        None
                    }
                }
                // Near 只是「预备展开」，光标移出就退回，不需要宽限
                State::Near => Some(self.set(State::Collapsed)),
                State::Collapsed => None,
            };
        }

        // 光标回来了，取消待收起
        self.left_at = None;

        match self.state {
            State::Collapsed => {
                // 光标已经在胶囊内时，停留计时必须从这一帧就起步。
                // 否则要等下一个轮询周期才开始计时，400ms 阈值会实际变成 400+轮询间隔。
                if frame.content.contains(frame.cursor) {
                    self.hover_since = Some(frame.now);
                }
                Some(self.set(State::Near))
            }
            State::Near => {
                // 只有停在胶囊本体上才计时；飘在外扩区（比如鼠标路过）不该展开
                if !frame.content.contains(frame.cursor) {
                    self.hover_since = None;
                    return None;
                }

                let since = match self.hover_since {
                    Some(at) => at,
                    None => {
                        self.hover_since = Some(frame.now);
                        frame.now
                    }
                };
                if frame.now.duration_since(since) >= HOVER_DELAY {
                    self.hover_since = None;
                    Some(self.set(State::Expanded))
                } else {
                    None
                }
            }
            State::Expanded => None,
        }
    }

    /// 点击胶囊：立刻展开。
    pub fn expand_now(&mut self) -> Option<State> {
        if self.state == State::Expanded {
            return None;
        }
        self.hover_since = None;
        self.left_at = None;
        Some(self.set(State::Expanded))
    }

    /// 全局快捷键：展开与收起之间切换。
    pub fn toggle(&mut self) -> State {
        self.hover_since = None;
        self.left_at = None;
        let next = if self.state == State::Expanded {
            State::Collapsed
        } else {
            State::Expanded
        };
        self.set(next)
    }

    fn set(&mut self, state: State) -> State {
        self.state = state;
        state
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CAPSULE: Rect = Rect { x: 0.0, y: 0.0, width: 140.0, height: 32.0 };
    const INSIDE: Point = Point { x: 70.0, y: 16.0 };
    /// 在外扩区内、但在胶囊本体外（胶囊底边 32，外扩区到 48）。
    const NEAR_ONLY: Point = Point { x: 70.0, y: 40.0 };
    /// 外扩区外（48 之外）。
    const OUTSIDE: Point = Point { x: 70.0, y: 60.0 };

    fn frame(base: Instant, ms: u64, cursor: Point) -> Frame {
        Frame {
            now: base + Duration::from_millis(ms),
            cursor,
            content: CAPSULE,
        }
    }

    #[test]
    fn 光标进入外扩区进入靠近态() {
        let base = Instant::now();
        let mut machine = Machine::new();

        assert_eq!(machine.on_frame(frame(base, 0, NEAR_ONLY)), Some(State::Near));
    }

    #[test]
    fn 光标在外扩区外保持收起() {
        let base = Instant::now();
        let mut machine = Machine::new();

        assert_eq!(machine.on_frame(frame(base, 0, OUTSIDE)), None);
        assert_eq!(machine.state(), State::Collapsed);
    }

    #[test]
    fn 停留在胶囊内满四百毫秒才展开() {
        let base = Instant::now();
        let mut machine = Machine::new();

        machine.on_frame(frame(base, 0, INSIDE));
        assert_eq!(machine.on_frame(frame(base, 399, INSIDE)), None, "399ms 还不该展开");

        assert_eq!(machine.on_frame(frame(base, 400, INSIDE)), Some(State::Expanded));
    }

    #[test]
    fn 只飘在外扩区不会自动展开() {
        let base = Instant::now();
        let mut machine = Machine::new();

        machine.on_frame(frame(base, 0, NEAR_ONLY));
        assert_eq!(machine.on_frame(frame(base, 5000, NEAR_ONLY)), None);
        assert_eq!(machine.state(), State::Near, "鼠标路过不该把面板弹开");
    }

    #[test]
    fn 展开后离开需等满三百毫秒才收起() {
        let base = Instant::now();
        let mut machine = Machine::new();
        machine.expand_now();

        assert_eq!(machine.on_frame(frame(base, 0, OUTSIDE)), None);
        assert_eq!(machine.on_frame(frame(base, 299, OUTSIDE)), None, "宽限内还要保持展开");
        assert_eq!(machine.on_frame(frame(base, 300, OUTSIDE)), Some(State::Collapsed));
    }

    #[test]
    fn 宽限期内光标回来则取消收起() {
        let base = Instant::now();
        let mut machine = Machine::new();
        machine.expand_now();

        machine.on_frame(frame(base, 0, OUTSIDE));
        assert_eq!(machine.on_frame(frame(base, 200, INSIDE)), None);
        assert_eq!(machine.state(), State::Expanded);

        // 计时被重置：再离开要重新等满 300ms
        assert_eq!(machine.on_frame(frame(base, 300, OUTSIDE)), None);
        assert_eq!(machine.on_frame(frame(base, 599, OUTSIDE)), None);
        assert_eq!(machine.on_frame(frame(base, 600, OUTSIDE)), Some(State::Collapsed));
    }

    #[test]
    fn 靠近态移出立即退回收起() {
        let base = Instant::now();
        let mut machine = Machine::new();

        machine.on_frame(frame(base, 0, INSIDE));
        assert_eq!(machine.on_frame(frame(base, 10, OUTSIDE)), Some(State::Collapsed));
    }

    #[test]
    fn 点击胶囊立即展开() {
        let mut machine = Machine::new();

        assert_eq!(machine.expand_now(), Some(State::Expanded));
        assert_eq!(machine.expand_now(), None, "已展开时重复点击不该再发状态变更");
    }

    #[test]
    fn 快捷键在展开与收起之间往返() {
        let mut machine = Machine::new();

        assert_eq!(machine.toggle(), State::Expanded);
        assert_eq!(machine.toggle(), State::Collapsed);
    }
}
