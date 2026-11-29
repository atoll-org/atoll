use tauri::Manager;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

pub mod clipboard;
mod commands;
pub mod geom;
pub mod media;
pub mod persist;
mod platform;
pub mod settings;
pub mod state;
pub mod time;
pub mod todo;

use platform::focus::FocusLease;

/// 全局快捷键：展开与收起切换（PRD §3.2）。
const TOGGLE_SHORTCUT: (Modifiers, Code) = (Modifiers::CONTROL.union(Modifiers::SHIFT), Code::KeyM);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // 开机自启交给插件：Windows 下它写的是 HKCU\...\Run，不需要管理员权限，
        // 也不用自己维护注册表读写的错误分支（PRD §8「不要求管理员权限」）。
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        app.state::<state::runtime::StateHandle>().toggle();
                    }
                })
                .build(),
        )
        .manage(FocusLease::default())
        .invoke_handler(tauri::generate_handler![
            commands::begin_text_input,
            commands::end_text_input,
            commands::commit_collapse,
            commands::expand_now,
            commands::window_state,
            commands::toggle_expanded,
            commands::set_panel_height,
            commands::set_compact_width,
            commands::media_snapshot,
            commands::media_control,
            commands::clipboard_items,
            commands::clipboard_copy,
            commands::clipboard_clear,
            commands::todo_items,
            commands::todo_add,
            commands::todo_toggle,
            commands::todo_remove,
            commands::settings::settings_get,
            commands::settings::settings_set_language,
            commands::settings::settings_set_auto_update,
            commands::settings::settings_set_show_clock,
            commands::settings::settings_set_animations,
            commands::settings::open_settings,
            commands::settings::close_settings,
            commands::settings::autostart_enabled,
            commands::settings::set_autostart,
            commands::settings::app_version,
            commands::settings::open_external
        ])
        .setup(|app| {
            let window = app
                .get_webview_window("main")
                .expect("tauri.conf.json 必须定义 label 为 main 的主窗口");
            platform::setup_overlay(&window)?;

            // 轮询线程要在窗口定位完成之后再起，否则第一帧读到的是系统默认位置
            app.manage(state::runtime::StateHandle::spawn(app.handle()));
            app.manage(media::MediaHandle::spawn(app.handle()));
            app.manage(clipboard::ClipboardHandle::spawn(app.handle()));
            app.manage(todo::TodoHandle::spawn(app.handle()));
            app.manage(settings::SettingsHandle::spawn(app.handle()));

            let (modifiers, code) = TOGGLE_SHORTCUT;
            // 快捷键注册失败不能让整个外壳起不来：另一个实例占着组合键、
            // 或被其他软件抢注都是常见情况，此时悬停与点击仍然可用。
            if let Err(err) = app.global_shortcut().register(Shortcut::new(Some(modifiers), code)) {
                eprintln!("全局快捷键注册失败，将以无快捷键模式运行：{err}");
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
