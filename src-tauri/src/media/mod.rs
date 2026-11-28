//! 媒体模块的宿主侧：SMTC 桥接、快照推送、播放控制。
//!
//! 数据流按 PRD §4.3：Rust 持有事件源，状态变化通过事件推给前端；
//! `invoke` 只用于按需操作（首帧快照、播放控制），不做轮询。

mod netease;
mod snapshot;

pub use snapshot::{ControlSet, MediaSnapshot, PlaybackStatus};

use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde::Deserialize;
use smtc_suite::{
    MediaCommand, MediaManager, MediaUpdate, NowPlayingInfo, SmtcControlCommand,
};
use tauri::{AppHandle, Emitter};

use netease::MediaKey;

/// 快照事件。载荷为 `MediaSnapshot`，没有会话时是 `null`。
pub const MEDIA_EVENT: &str = "atoll://media";

/// 封面事件。载荷是 data URL 字符串，只在封面真的换了时才发。
pub const COVER_EVENT: &str = "atoll://media-cover";

/// 接收线程的轮询周期。
///
/// tokio 的接收端只有阻塞与异步两种取法，没有「带超时的阻塞」，
/// 而网易云检测需要一个定时器，所以统一用「短周期 try_recv + sleep」。
/// 100ms 让控制指令到生效的延迟无感，唤醒开销比光标轮询还低。
const TICK: Duration = Duration::from_millis(100);

/// 无会话时每多少个周期查一次网易云进程（约 3s）。
///
/// 有会话时不查：进程快照要遍历全系统进程，没事不该每 3 秒扫一次。
const NETEASE_PROBE_TICKS: u32 = 30;

/// 前端请求的控制动作。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ControlAction {
    Toggle,
    Next,
    Previous,
}

/// 媒体模块的宿主句柄。
#[derive(Clone)]
pub struct MediaHandle {
    /// 后台服务不可用时为 `None`：媒体模块整体降级为「无会话」，不影响其余功能。
    commands: Option<tokio::sync::mpsc::Sender<MediaCommand>>,
    current: Arc<Mutex<Option<MediaSnapshot>>>,
}

impl MediaHandle {
    /// 启动 SMTC 后台服务与接收线程。
    pub fn spawn(app: &AppHandle) -> Self {
        let current = Arc::new(Mutex::new(None));

        let (controller, updates) = match MediaManager::start() {
            Ok(pair) => pair,
            Err(err) => {
                // 媒体是增强功能，起不来也不能拖垮外壳：其余模块照常工作
                eprintln!("媒体会话服务启动失败：{err}");
                return Self {
                    commands: None,
                    current,
                };
            }
        };

        // 服务启动后不会主动报当前状态，先要一次，避免开着播放器启动时要等下一首歌
        let _ = controller.command_tx.try_send(MediaCommand::RequestUpdate);
        let commands = controller.command_tx.clone();

        let handle = Self {
            commands: Some(commands),
            current: current.clone(),
        };

        let app = app.clone();
        thread::Builder::new()
            .name("atoll-media".into())
            .spawn(move || run(app, updates, current))
            .expect("无法创建媒体接收线程");

        handle
    }

    /// 首帧快照：前端挂载时读一次，之后靠事件增量。
    pub fn snapshot(&self) -> Option<MediaSnapshot> {
        self.current
            .lock()
            .unwrap_or_else(|err| err.into_inner())
            .clone()
    }

    /// 执行播放控制。
    pub fn control(&self, action: ControlAction) {
        let degraded = {
            let guard = self.current.lock().unwrap_or_else(|err| err.into_inner());
            match guard.as_ref() {
                // 完全没有会话时什么都不做：没东西可控制
                None => return,
                Some(snapshot) => snapshot.degraded,
            }
        };

        if degraded {
            // 降级态拿不到会话，只能模拟媒体键（PRD §6.2）
            let key = match action {
                ControlAction::Toggle => MediaKey::PlayPause,
                ControlAction::Next => MediaKey::Next,
                ControlAction::Previous => MediaKey::Previous,
            };
            if !netease::send_media_key(key) {
                eprintln!("模拟媒体键失败：{key:?}");
            }
            return;
        }

        let command = match action {
            ControlAction::Toggle => {
                let playing = {
                    let guard = self.current.lock().unwrap_or_else(|err| err.into_inner());
                    guard
                        .as_ref()
                        .is_some_and(|snapshot| snapshot.status == PlaybackStatus::Playing)
                };
                if playing {
                    SmtcControlCommand::Pause
                } else {
                    SmtcControlCommand::Play
                }
            }
            ControlAction::Next => SmtcControlCommand::SkipNext,
            ControlAction::Previous => SmtcControlCommand::SkipPrevious,
        };

        if let Some(commands) = self.commands.as_ref() {
            // 用 try_send：命令通道满时宁可丢一次点击，也不要阻塞主线程
            if commands.try_send(MediaCommand::Control(command)).is_err() {
                eprintln!("媒体控制指令未能送达：{command:?}");
            }
        }
    }
}

fn run(
    app: AppHandle,
    mut updates: tokio::sync::mpsc::Receiver<MediaUpdate>,
    current: Arc<Mutex<Option<MediaSnapshot>>>,
) {
    let mut track: Option<Box<NowPlayingInfo>> = None;
    let mut cover_hash: Option<u64> = None;
    let mut netease_running = false;
    let mut ticks: u32 = 0;

    loop {
        let mut dirty = false;
        loop {
            match updates.try_recv() {
                Ok(update) => match update {
                    MediaUpdate::TrackChanged(info) => {
                        publish_cover(&app, &info, &mut cover_hash);
                        track = Some(info);
                        dirty = true;
                    }
                    MediaUpdate::SessionsChanged(sessions) => {
                        // 会话列表只用来判断「有没有会话」，具体监听哪个由系统当前会话决定
                        if sessions.is_empty() {
                            track = None;
                        }
                        dirty = true;
                    }
                    MediaUpdate::SelectedSessionVanished(_) => {
                        track = None;
                        dirty = true;
                    }
                    MediaUpdate::Error(message) => eprintln!("媒体会话错误：{message}"),
                    // 不启用音频采集与音量同步，其余更新与媒体面板无关
                    _ => {}
                },
                Err(tokio::sync::mpsc::error::TryRecvError::Empty) => break,
                Err(tokio::sync::mpsc::error::TryRecvError::Disconnected) => {
                    // 后台服务退出（Shutdown 或崩溃），把快照清掉免得界面停在上一首歌
                    current
                        .lock()
                        .unwrap_or_else(|err| err.into_inner())
                        .take();
                    let _ = app.emit(MEDIA_EVENT, Option::<MediaSnapshot>::None);
                    return;
                }
            }
        }

        ticks = ticks.wrapping_add(1);
        if track.is_none() && ticks % NETEASE_PROBE_TICKS == 0 {
            let running = netease::is_running();
            if running != netease_running {
                netease_running = running;
                dirty = true;
            }
        }

        if dirty {
            publish_snapshot(&app, &current, track.as_deref(), netease_running);
        }

        thread::sleep(TICK);
    }
}

/// 计算当前视图并推送。视图不变就不发，避免每 100ms 刷一次 IPC。
fn publish_snapshot(
    app: &AppHandle,
    current: &Arc<Mutex<Option<MediaSnapshot>>>,
    track: Option<&NowPlayingInfo>,
    netease_running: bool,
) {
    let next = match track {
        Some(info) => Some(MediaSnapshot::from_now_playing(info)),
        // 没有会话但网易云在跑：降级态，只表态「在运行」，不伪造元数据
        None if netease_running => Some(MediaSnapshot::degraded_netease()),
        None => None,
    };

    let previous = current
        .lock()
        .unwrap_or_else(|err| err.into_inner())
        .clone();

    let worth_emitting = match (&next, &previous) {
        (None, None) => false,
        (Some(next), Some(previous)) => next.should_emit(Some(previous)),
        _ => true,
    };
    if !worth_emitting {
        return;
    }

    *current.lock().unwrap_or_else(|err| err.into_inner()) = next.clone();
    let _ = app.emit(MEDIA_EVENT, &next);
}

/// 封面只在内容真的换了时推一次：专辑同封面的连续几首歌不会重复传几百 KB。
fn publish_cover(app: &AppHandle, info: &NowPlayingInfo, last_hash: &mut Option<u64>) {
    let Some(bytes) = info.cover_data.as_deref() else {
        return;
    };
    if info.cover_data_hash.is_some() && info.cover_data_hash == *last_hash {
        return;
    }
    let Some(url) = snapshot::cover_data_url(bytes) else {
        return;
    };

    *last_hash = info.cover_data_hash;
    let _ = app.emit(COVER_EVENT, url);
}
