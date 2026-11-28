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
            commands::end_text_input,
            commands::commit_collapse
        ])
        .setup(|app| {
            let window = app
                .get_webview_window("main")
                .expect("tauri.conf.json 必须定义 label 为 main 的主窗口");
            platform::setup_overlay(&window)?;

            // 轮询线程要在窗口定位完成之后再起，否则第一帧读到的是系统默认位置
            let handle = state::runtime::StateHandle::spawn(app.handle());
            app.manage(handle);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
