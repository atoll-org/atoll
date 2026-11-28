use tauri::Manager;

mod commands;
pub mod geom;
mod platform;
pub mod state;

use platform::focus::FocusLease;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(FocusLease::default())
        .invoke_handler(tauri::generate_handler![
            commands::begin_text_input,
            commands::end_text_input
        ])
        .setup(|app| {
            let window = app
                .get_webview_window("main")
                .expect("tauri.conf.json 必须定义 label 为 main 的主窗口");
            platform::setup_overlay(&window)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
