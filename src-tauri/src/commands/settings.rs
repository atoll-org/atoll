//! 设置相关的命令：偏好读写、开机自启、版本号、外链，以及设置窗口的开合。
//!
//! 这些命令都由宿主自己的界面调用，不经过模块能力代理——代理约束的是模块，
//! 宿主对自己再做一层鉴权只是自欺。

use tauri::{AppHandle, Manager, State as TauriState, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::OpenerExt;

use crate::settings::{Settings, SettingsHandle};

/// 设置窗口的标识。
pub const SETTINGS_WINDOW: &str = "settings";

/// 设置窗口加载的页面。
///
/// 与主窗口的 `index.html` 是两个独立入口：窗口形态由「加载了哪个页面」决定，
/// 不靠 URL 上的查询参数。早先共用一个入口 + `?window=settings` 分流，参数一旦
/// 在路径归一化或开发代理那里被丢掉，窗口就会静默渲染成主界面——一个透明窗口里
/// 只有一颗胶囊，看起来就是「设置窗口打不开」。
///
/// 这里只允许纯路径：带 `?` 或 `#` 的相对地址经过 `Url::join` 会被解释成查询串，
/// 又回到那个不可靠的分流方式。
pub const SETTINGS_PAGE: &str = "settings.html";

/// 设置窗口的逻辑尺寸。
const SETTINGS_SIZE: (f64, f64) = (560.0, 620.0);

// ---------- 偏好 ----------

#[tauri::command]
pub fn settings_get(handle: TauriState<'_, SettingsHandle>) -> Settings {
    handle.get()
}

#[tauri::command]
pub fn settings_set_language(
    handle: TauriState<'_, SettingsHandle>,
    language: Option<String>,
) -> Settings {
    handle.update(|settings| settings.language = language)
}

#[tauri::command]
pub fn settings_set_auto_update(
    handle: TauriState<'_, SettingsHandle>,
    enabled: bool,
) -> Settings {
    handle.update(|settings| settings.auto_update = enabled)
}

#[tauri::command]
pub fn settings_set_show_clock(
    handle: TauriState<'_, SettingsHandle>,
    enabled: bool,
) -> Settings {
    handle.update(|settings| settings.show_clock = enabled)
}

#[tauri::command]
pub fn settings_set_animations(
    handle: TauriState<'_, SettingsHandle>,
    enabled: bool,
) -> Settings {
    handle.update(|settings| settings.animations = enabled)
}

// ---------- 设置窗口 ----------

/// 打开设置窗口。已经开着就前置，不重复创建。
///
/// 单例而不是多开：设置里改的是同一份偏好，多开会互相覆盖。
///
/// **必须是 async**：同步命令在当前 WebView 的 IPC 回调（消息循环）里执行，
/// 在里面再创建一个 WebView2 会把消息循环卡住——不报错，只是窗口永远不出现，
/// 表现就是「点了设置没反应」。`async` 让命令跑在异步运行时的工作线程上。
#[tauri::command]
pub async fn open_settings(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(SETTINGS_WINDOW) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        return Ok(());
    }

    // 透明 + 无边框：圆角与描边由 CSS 画，和胶囊保持同一套视觉语言。
    //
    // always_on_top 不是审美问题：胶囊窗口是置顶的不可激活窗口，本进程通常不是
    // 前台进程，Windows 会拒绝 SetForegroundWindow。落在别人窗口后面的设置页
    // 用户根本看不见，置顶是这里唯一能保证「点了就出现在眼前」的手段。
    let (width, height) = SETTINGS_SIZE;
    let window = WebviewWindowBuilder::new(
        &app,
        SETTINGS_WINDOW,
        WebviewUrl::App(SETTINGS_PAGE.into()),
    )
    .title("Atoll")
    .inner_size(width, height)
    .min_inner_size(width, height)
    .resizable(false)
    .maximizable(false)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(true)
    .visible(true)
    .focused(true)
    .center()
    .build()
    .map_err(|err| {
        // 建窗失败一定要留痕：前端把错误吞掉时，日志是唯一能看出「为什么没弹窗」的地方
        eprintln!("创建设置窗口失败：{err}");
        err.to_string()
    })?;

    // 建完再确认一次：`build` 成功但窗口被立刻回收的极端情况不该静默
    if app.get_webview_window(SETTINGS_WINDOW).is_none() {
        return Err("设置窗口创建后立即消失".into());
    }

    // 显式 show + focus：某些合成器下透明窗口建好后不会自己抢焦点，
    // 用户会觉得「点了设置但什么都没发生」
    let _ = window.show();
    let _ = window.set_focus();
    Ok(())
}

/// 关闭设置窗口。窗口自己按 Esc 或点关闭时也走这里，宿主只留一个出口。
#[tauri::command]
pub fn close_settings(window: WebviewWindow) {
    let _ = window.close();
}

// ---------- 开机自启 ----------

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

// ---------- 关于 ----------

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
    fn 设置窗口用独立入口而不是主页面() {
        assert_ne!(
            SETTINGS_PAGE, "index.html",
            "两个窗口共用一个入口就又要靠查询参数分流，参数丢了会静默渲染成主界面"
        );
        assert!(SETTINGS_PAGE.ends_with(".html"));
    }

    #[test]
    fn 设置页面是纯路径不带查询串() {
        // 带 ? 或 # 会被 Url::join 解释成查询/片段，等于回到不可靠的分流方式
        assert!(SETTINGS_PAGE.is_ascii());
        assert!(
            !SETTINGS_PAGE.contains(['?', '#']),
            "设置页面路径不能带查询串或片段"
        );
        assert!(!SETTINGS_PAGE.starts_with('/'), "相对路径才会拼到应用根上");
    }

    #[test]
    fn 能力清单覆盖两个窗口与拖拽() {
        let raw = include_str!("../../capabilities/default.json");
        let value: serde_json::Value =
            serde_json::from_str(raw).expect("能力清单必须是合法 JSON");

        let windows = value["windows"].as_array().expect("能力清单要声明 windows");
        assert!(
            windows.iter().any(|item| item.as_str() == Some(SETTINGS_WINDOW)),
            "设置窗口不在能力清单里，它的 invoke / listen 会被全部拒绝"
        );

        // 设置窗口的标题栏用 data-tauri-drag-region 拖动，没这条权限就拖不动
        let permissions = value["permissions"]
            .as_array()
            .expect("能力清单要声明 permissions");
        assert!(
            permissions
                .iter()
                .any(|item| item.as_str() == Some("core:window:allow-start-dragging")),
            "缺少拖拽权限，设置窗口拖不动"
        );
    }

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
