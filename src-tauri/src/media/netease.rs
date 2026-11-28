//! 网易云音乐降级适配（PRD §6.2）。
//!
//! 网易云音乐 Windows 客户端很多版本不注册 SMTC 会话，拿不到歌名歌手封面。
//! v0.1 只做两件事：**检测进程是否在运行**，以及**模拟全局媒体键**——
//! 这是唯一不会随客户端更新失效的形态。元数据不伪造。

use std::mem::size_of;

use windows::Win32::Foundation::CloseHandle;
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput, VIRTUAL_KEY,
};

/// 网易云音乐的进程名，统一小写比较。
///
/// `cloudmusic.exe` 是主进程；`cloudmusicpack.exe` 出现在部分安装形态里。
pub const NETEASE_PROCESSES: &[&str] = &["cloudmusic.exe", "cloudmusicpack.exe"];

/// 判断进程名是否属于网易云音乐。
pub fn is_netease_process(exe_name: &str) -> bool {
    let name = exe_name.trim().to_ascii_lowercase();
    NETEASE_PROCESSES.contains(&name.as_str())
}

/// 网易云音乐是否正在运行。
///
/// 遍历进程快照而不是查窗口：网易云在主窗口最小化到托盘、甚至只留后台进程时
/// 仍然能响应媒体键，按窗口判断会漏掉最常见的「挂在后台听歌」场景。
pub fn is_running() -> bool {
    enumerate_process_names()
        .map(|names| names.iter().any(|name| is_netease_process(name)))
        .unwrap_or(false)
}

fn enumerate_process_names() -> Option<Vec<String>> {
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
        let mut entry = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };

        let mut names = Vec::new();
        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                let end = entry
                    .szExeFile
                    .iter()
                    .position(|&unit| unit == 0)
                    .unwrap_or(entry.szExeFile.len());
                names.push(String::from_utf16_lossy(&entry.szExeFile[..end]));

                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }

        let _ = CloseHandle(snapshot);
        Some(names)
    }
}

/// 需要模拟的媒体键。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MediaKey {
    PlayPause,
    Next,
    Previous,
}

const VK_MEDIA_NEXT_TRACK: u16 = 0xB0;
const VK_MEDIA_PREV_TRACK: u16 = 0xB1;
const VK_MEDIA_PLAY_PAUSE: u16 = 0xB3;

impl MediaKey {
    fn virtual_key(self) -> u16 {
        match self {
            Self::PlayPause => VK_MEDIA_PLAY_PAUSE,
            Self::Next => VK_MEDIA_NEXT_TRACK,
            Self::Previous => VK_MEDIA_PREV_TRACK,
        }
    }
}

/// 模拟一次全局媒体键。
///
/// 必须按下与抬起成对发送：只发按下会让系统认为键一直按着，
/// 下一次真的按键反而被当成重复触发。
pub fn send_media_key(key: MediaKey) -> bool {
    let virtual_key = VIRTUAL_KEY(key.virtual_key());

    let press = INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: virtual_key,
                wScan: 0,
                dwFlags: Default::default(),
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    let release = INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: virtual_key,
                wScan: 0,
                dwFlags: KEYEVENTF_KEYUP,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };

    let sent = unsafe { SendInput(&[press, release], size_of::<INPUT>() as i32) };
    sent == 2
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 识别网易云进程名() {
        assert!(is_netease_process("cloudmusic.exe"));
        // 进程快照给的是系统里的原始大小写，不能假设全小写
        assert!(is_netease_process("CloudMusic.exe"));
        assert!(is_netease_process(" cloudmusic.exe "));
        assert!(is_netease_process("CloudMusicPack.exe"));
    }

    #[test]
    fn 不误伤名字相近的进程() {
        assert!(!is_netease_process("cloudmusichelper.exe"));
        assert!(!is_netease_process("spotify.exe"));
        assert!(!is_netease_process(""));
    }

    #[test]
    fn 三个媒体键映射到不同的虚拟键码() {
        let keys = [
            MediaKey::PlayPause.virtual_key(),
            MediaKey::Next.virtual_key(),
            MediaKey::Previous.virtual_key(),
        ];

        assert_eq!(keys, [0xB3, 0xB0, 0xB1]);
    }
}
