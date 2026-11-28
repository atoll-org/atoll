//! 媒体快照：前端只需要这一份结构。
//!
//! 快照是**降级过的视图**，不是 SMTC 原始信息：不同播放器给出的字段完整度差别很大，
//! 前端不该为每个客户端写一遍兜底。所有「这个字段可能没有」的判断都收在这一层。

use base64::Engine;
use serde::Serialize;
use smtc_suite::{Controls, NowPlayingInfo};

/// 播放状态。`Unknown` 只用于网易云降级态：进程在跑但拿不到会话，状态未知。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PlaybackStatus {
    Playing,
    Paused,
    Stopped,
    Unknown,
}

/// 当前会话支持哪些控制操作（PRD §6.2 只要求播放/暂停与切歌）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct ControlSet {
    pub play: bool,
    pub pause: bool,
    pub next: bool,
    pub previous: bool,
}

impl ControlSet {
    /// 降级态拿不到会话能力，三个按钮一律可用——禁用会比不响应更让人困惑。
    pub const ALL: Self = Self {
        play: true,
        pause: true,
        next: true,
        previous: true,
    };

    pub fn from_smtc(controls: Option<Controls>) -> Self {
        let Some(controls) = controls else {
            return Self::ALL;
        };
        Self {
            play: controls.contains(Controls::CAN_PLAY),
            pause: controls.contains(Controls::CAN_PAUSE),
            next: controls.contains(Controls::CAN_SKIP_NEXT),
            previous: controls.contains(Controls::CAN_SKIP_PREVIOUS),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MediaSnapshot {
    pub title: String,
    pub artist: String,
    pub album: String,
    /// 总时长（毫秒），0 表示未知。
    pub duration_ms: u64,
    /// 事件发出时的播放位置（毫秒）。前端按这个基准自己走，不由后端高频推送。
    pub position_ms: u64,
    pub status: PlaybackStatus,
    pub controls: ControlSet,
    /// 网易云降级态：进程在跑但 SMTC 没有会话（PRD §6.2）。
    pub degraded: bool,
}

/// 播放位置变化超过这个值才通知前端。
///
/// 静止时位置不变、播放中由前端自己外推，只有 seek 或换曲才会让基准跳动。
/// 阈值取 250ms：比它小的抖动推给前端只会让进度条来回擦一下。
pub const POSITION_EMIT_THRESHOLD_MS: u64 = 250;

impl MediaSnapshot {
    /// 从 SMTC 会话信息构造正常态快照。
    pub fn from_now_playing(info: &NowPlayingInfo) -> Self {
        Self {
            title: info.title.clone().unwrap_or_default(),
            artist: info.artist.clone().unwrap_or_default(),
            album: info.album_title.clone().unwrap_or_default(),
            duration_ms: info.duration_ms.unwrap_or(0),
            position_ms: info.position_ms.unwrap_or(0),
            status: match info.playback_status {
                Some(smtc_suite::PlaybackStatus::Playing) => PlaybackStatus::Playing,
                Some(smtc_suite::PlaybackStatus::Paused) => PlaybackStatus::Paused,
                _ => PlaybackStatus::Stopped,
            },
            controls: ControlSet::from_smtc(info.controls),
            degraded: false,
        }
    }

    /// 网易云降级态：不伪造歌名歌手封面（PRD §6.2 硬性要求）。
    pub fn degraded_netease() -> Self {
        Self {
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            duration_ms: 0,
            position_ms: 0,
            status: PlaybackStatus::Unknown,
            controls: ControlSet::ALL,
            degraded: true,
        }
    }

    /// 这份快照是否值得推给前端。
    ///
    /// 逐字段比较而不是整体比较：位置每帧都在变，整体比较会退化成「一直推」。
    pub fn should_emit(&self, previous: Option<&Self>) -> bool {
        let Some(previous) = previous else {
            return true;
        };
        if self.status != previous.status
            || self.degraded != previous.degraded
            || self.controls != previous.controls
            || self.title != previous.title
            || self.artist != previous.artist
            || self.album != previous.album
            || self.duration_ms != previous.duration_ms
        {
            return true;
        }
        self.position_ms.abs_diff(previous.position_ms) >= POSITION_EMIT_THRESHOLD_MS
    }
}

/// 从封面原始字节生成 data URL。
///
/// SMTC 的缩略图流给的是**原始图片文件字节**，不带 MIME。前端 `img` 需要类型，
/// 所以按魔数嗅探——嗅不出来就返回 `None`，宁可不显示也不给浏览器一个坏 URL。
pub fn cover_data_url(bytes: &[u8]) -> Option<String> {
    let mime = sniff_image_mime(bytes)?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Some(format!("data:{mime};base64,{encoded}"))
}

/// 按文件头判断图片类型。
pub fn sniff_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg");
    }
    if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Some("image/png");
    }
    if bytes.starts_with(b"GIF8") {
        return Some("image/gif");
    }
    if bytes.len() > 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.starts_with(b"BM") {
        return Some("image/bmp");
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot(title: &str, position_ms: u64) -> MediaSnapshot {
        MediaSnapshot {
            title: title.into(),
            artist: "歌手".into(),
            album: String::new(),
            duration_ms: 200_000,
            position_ms,
            status: PlaybackStatus::Playing,
            controls: ControlSet::ALL,
            degraded: false,
        }
    }

    #[test]
    fn 首次快照一定推送() {
        assert!(snapshot("歌", 0).should_emit(None));
    }

    #[test]
    fn 位置小幅抖动不推送() {
        let previous = snapshot("歌", 1000);
        assert!(!snapshot("歌", 1000 + POSITION_EMIT_THRESHOLD_MS - 1).should_emit(Some(&previous)));
    }

    #[test]
    fn 跳动达到阈值说明发生了seek需要推送() {
        let previous = snapshot("歌", 1000);
        assert!(snapshot("歌", 1000 + POSITION_EMIT_THRESHOLD_MS).should_emit(Some(&previous)));
    }

    #[test]
    fn 换曲暂停与降级切换都推送() {
        let previous = snapshot("歌", 5000);

        let mut next = snapshot("另一首", 0);
        assert!(next.should_emit(Some(&previous)));

        next = snapshot("歌", 5000);
        next.status = PlaybackStatus::Paused;
        assert!(next.should_emit(Some(&previous)));

        next = MediaSnapshot::degraded_netease();
        assert!(next.should_emit(Some(&previous)));
    }

    #[test]
    fn 只改专辑也要推送() {
        let previous = snapshot("歌", 0);
        let mut next = previous.clone();
        next.album = "专辑".into();
        assert!(next.should_emit(Some(&previous)));
    }

    #[test]
    fn 能力集变化要推送() {
        let previous = snapshot("歌", 0);
        let mut next = previous.clone();
        next.controls = ControlSet {
            play: true,
            pause: false,
            next: false,
            previous: false,
        };
        assert!(next.should_emit(Some(&previous)));
    }

    #[test]
    fn 降级态不伪造元数据() {
        let degraded = MediaSnapshot::degraded_netease();

        assert!(degraded.degraded);
        assert!(degraded.title.is_empty());
        assert!(degraded.artist.is_empty());
        assert_eq!(degraded.status, PlaybackStatus::Unknown);
        // 状态未知时三个按钮仍可用，否则界面上会出现点了没反应的情况
        assert_eq!(degraded.controls, ControlSet::ALL);
    }

    #[test]
    fn 嗅探常见封面格式() {
        assert_eq!(sniff_image_mime(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("image/jpeg"));
        assert_eq!(
            sniff_image_mime(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0]),
            Some("image/png")
        );
        assert_eq!(sniff_image_mime(b"GIF89a...."), Some("image/gif"));
        assert_eq!(
            sniff_image_mime(b"RIFF\x24\x00\x00\x00WEBPVP8 "),
            Some("image/webp")
        );
        assert_eq!(sniff_image_mime(b"BM\x36\x00\x00\x00"), Some("image/bmp"));
    }

    #[test]
    fn 认不出的格式不生成dataurl() {
        assert_eq!(sniff_image_mime(b"not an image"), None);
        assert_eq!(sniff_image_mime(&[]), None);
        assert_eq!(cover_data_url(b"not an image"), None);
        // RIFF 但不是 WEBP（比如 wav）
        assert_eq!(sniff_image_mime(b"RIFF\x24\x00\x00\x00WAVEfmt "), None);
    }

    #[test]
    fn 生成带mime的dataurl() {
        let url = cover_data_url(&[0xFF, 0xD8, 0xFF, 0xE0, 0x00]).expect("应能识别 jpeg");

        assert!(url.starts_with("data:image/jpeg;base64,"));
        // 5 字节 → base64 长度 8
        assert_eq!(url.len(), "data:image/jpeg;base64,".len() + 8);
    }
}
