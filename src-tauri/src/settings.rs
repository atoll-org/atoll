//! 应用设置：跨窗口共享、落盘、变更广播。
//!
//! 设置有两个消费者：常驻的胶囊窗口与独立的设置窗口。它们是两个独立的 WebView，
//! 各自的 JS 上下文互不可见，localStorage 改动也不会自动同步过去，所以设置必须
//! 放在 Rust 侧做单一真相：谁改了都落盘，然后广播给所有窗口（PRD §9.2 的同一思路）。
//!
//! 数据与日志 locale 无关（PRD §6.5）：`language` 存的是 `zh-CN` / `en` 这类稳定
//! 标识，不是显示文案。

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::persist;

/// 设置变化事件。载荷是完整的设置对象，窗口整体替换，不做增量合并。
pub const SETTINGS_EVENT: &str = "atoll://settings";

pub const LANGUAGE_ZH: &str = "zh-CN";
pub const LANGUAGE_EN: &str = "en";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// `None` 表示跟随系统语言（PRD §6.5）。
    pub language: Option<String>,
    /// 自动检查更新。默认开启：默认关掉等于让用户永远收不到安全更新。
    pub auto_update: bool,
    /// 紧凑态是否显示时钟。
    pub show_clock: bool,
    /// 是否启用界面动画。
    pub animations: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            language: None,
            auto_update: true,
            show_clock: true,
            animations: true,
        }
    }
}

/// 只认两套语言包之一，其余值（含大小写变形、旧版本遗留）一律回落「跟随系统」。
///
/// 手改过配置文件不该让界面变成一堆 key。
pub fn normalize_language(language: Option<String>) -> Option<String> {
    match language.as_deref() {
        Some(LANGUAGE_ZH) => Some(LANGUAGE_ZH.to_string()),
        Some(LANGUAGE_EN) => Some(LANGUAGE_EN.to_string()),
        _ => None,
    }
}

/// 设置的宿主句柄，与剪贴板、待办同一套结构。
#[derive(Clone)]
pub struct SettingsHandle {
    shared: Arc<Mutex<Settings>>,
    path: PathBuf,
    app: AppHandle,
}

impl SettingsHandle {
    pub fn spawn(app: &AppHandle) -> Self {
        let path = app
            .path()
            .app_data_dir()
            .map(|dir| dir.join("settings.json"))
            .unwrap_or_else(|_| PathBuf::from("settings.json"));
        // 缺字段由 `#[serde(default)]` 补齐，多出来的未知字段直接忽略（PRD §9.4）
        let settings = persist::load(&path);

        Self {
            shared: Arc::new(Mutex::new(settings)),
            path,
            app: app.clone(),
        }
    }

    pub fn get(&self) -> Settings {
        self.lock().clone()
    }

    /// 改一项：先规范化，再落盘，最后广播。返回生效后的完整设置。
    pub fn update(&self, mutate: impl FnOnce(&mut Settings)) -> Settings {
        let next = {
            let mut guard = self.lock();
            mutate(&mut guard);
            guard.language = normalize_language(guard.language.clone());
            guard.clone()
        };

        if let Err(err) = persist::save(&self.path, &next) {
            eprintln!("设置写盘失败：{err}");
        }
        let _ = self.app.emit(SETTINGS_EVENT, &next);
        next
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Settings> {
        self.shared.lock().unwrap_or_else(|err| err.into_inner())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 默认设置是跟随系统语言且全部开关打开() {
        let settings = Settings::default();

        assert_eq!(settings.language, None);
        assert!(settings.auto_update);
        assert!(settings.show_clock);
        assert!(settings.animations);
    }

    #[test]
    fn 只认识两套语言包() {
        assert_eq!(normalize_language(Some("zh-CN".into())), Some("zh-CN".into()));
        assert_eq!(normalize_language(Some("en".into())), Some("en".into()));
        assert_eq!(normalize_language(Some("zh-TW".into())), None);
        assert_eq!(normalize_language(Some("EN".into())), None);
        assert_eq!(normalize_language(Some("".into())), None);
        assert_eq!(normalize_language(None), None);
    }

    #[test]
    fn 旧版本的文件缺字段时按默认值补齐() {
        // 只有 autoUpdate 的旧文件，其余字段必须补上而不是反序列化失败
        let settings: Settings = serde_json::from_str(r#"{"autoUpdate": false}"#).unwrap();

        assert!(!settings.auto_update);
        assert_eq!(settings.language, None);
        assert!(settings.show_clock);
        assert!(settings.animations);
    }

    #[test]
    fn 未知字段被忽略而不是报错() {
        let settings: Settings =
            serde_json::from_str(r#"{"language":"en","future":1}"#).unwrap();

        assert_eq!(settings.language, Some("en".into()));
    }

    #[test]
    fn 序列化字段名用驼峰并与前端对齐() {
        let json = serde_json::to_string(&Settings::default()).unwrap();

        assert!(json.contains("\"autoUpdate\":true"), "实际序列化：{json}");
        assert!(json.contains("\"showClock\":true"));
        assert!(json.contains("\"animations\":true"));
        assert!(json.contains("\"language\":null"));
    }
}
