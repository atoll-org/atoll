use tauri::Manager;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

pub mod clipboard;
mod commands;
pub mod geom;
pub mod media;
mod platform;
pub mod state;

use platform::focus::FocusLease;

/// 全局快捷键：展开与收起切换（PRD §3.2）。
const TOGGLE_SHORTCUT: (Modifiers, Code) = (Modifiers::CONTROL.union(Modifiers::SHIFT), Code::KeyM);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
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
            commands::toggle_expanded,
            commands::set_panel_height,
            commands::set_compact_width,
            commands::media_snapshot,
            commands::media_control,
            commands::clipboard_items,
            commands::clipboard_copy,
            commands::clipboard_clear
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
