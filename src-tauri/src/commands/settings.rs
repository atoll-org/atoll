//! 设置面板用到的命令：开机自启、版本号、外链打开。
//!
//! 这三件事都碰系统，所以放在 Rust 侧；前端只拿到布尔值与错误文本。

use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::OpenerExt;

/// 是否已注册开机自启。
///
/// 读的是系统里的真实状态，不是本地偏好：用户可能在任务管理器的「启动应用」
/// 里把 Atoll 关掉，此时界面必须如实显示「关」，否则开关会和事实对不上。
#[tauri::command]
pub fn autostart_enabled(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

/// 开关开机自启。失败把原因交给前端，界面回滚到实际状态。
#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result.map_err(|err| err.to_string())
}

/// 当前版本号。取自 Cargo 包信息，和安装包版本同源，不另存一份。
#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// 外链只允许 https。
///
/// 这个命令将来会被模块/设置页复用，所以先在入口处收口：`file://` 能打开本地
/// 文件，`javascript:` 在旧 WebView 里能执行脚本，两者都不该出现在一个
/// 只用来「去 GitHub 看看」的出口上。
pub fn is_allowed_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else {
        return false;
    };
    if rest.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return false;
    }
    let host = rest
        .split(['/', '?', '#'])
        .next()
        .unwrap_or_default()
        .trim_start_matches('@');
    !host.is_empty() && host.contains('.')
}

/// 用系统默认浏览器打开外链。
#[tauri::command]
pub fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    if !is_allowed_url(&url) {
        return Err(format!("拒绝打开非 https 链接：{url}"));
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|err| err.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 放行普通_https_外链() {
        assert!(is_allowed_url("https://github.com/atoll-org/atoll"));
        assert!(is_allowed_url("https://github.com/atoll-org/atoll?tab=readme#top"));
        assert!(is_allowed_url("https://gitee.com"));
    }

    #[test]
    fn 拦下非_https_协议() {
        assert!(!is_allowed_url("http://github.com/atoll-org/atoll"));
        assert!(!is_allowed_url("file:///C:/Windows/System32/calc.exe"));
        assert!(!is_allowed_url("javascript:alert(1)"));
        assert!(!is_allowed_url("mailto:a@b.c"));
        assert!(!is_allowed_url(""));
    }

    #[test]
    fn 拦下没有主机名或含空白的链接() {
        assert!(!is_allowed_url("https://"), "空主机名不该被当成合法外链");
        assert!(!is_allowed_url("https:///path"), "只有路径没有主机名同样拒绝");
        assert!(!is_allowed_url("https://github.com /atoll"), "主机名里混入空白说明链接被拼坏了");
        assert!(!is_allowed_url("https://github.com/atoll\n"));
        assert!(!is_allowed_url("https://localhost"), "没有点号的主机名不像是可点开的外链");
    }
}
