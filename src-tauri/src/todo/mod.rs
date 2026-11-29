//! 待办模块的宿主侧：增删改与本地持久化（PRD §6.4）。

mod model;

pub use model::TodoItem;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use tauri::{AppHandle, Emitter, Manager};

use crate::{persist, time::now_ms};
use model::TodoStore;

/// 列表变化事件。载荷是完整列表（量级只有几十条，整体推送比增量简单且不会错序）。
pub const TODO_EVENT: &str = "atoll://todo";

struct Shared {
    store: TodoStore,
    path: PathBuf,
}

/// 待办模块的宿主句柄。
#[derive(Clone)]
pub struct TodoHandle {
    shared: Arc<Mutex<Shared>>,
    app: AppHandle,
}

impl TodoHandle {
    pub fn spawn(app: &AppHandle) -> Self {
        let path = app
            .path()
            .app_data_dir()
            .map(|dir| dir.join("todo.json"))
            .unwrap_or_else(|_| PathBuf::from("todo.json"));
        let store = TodoStore::from_items(persist::load(&path));

        Self {
            shared: Arc::new(Mutex::new(Shared { store, path })),
            app: app.clone(),
        }
    }

    pub fn items(&self) -> Vec<TodoItem> {
        self.lock().store.items()
    }

    pub fn add(&self, text: &str) {
        if self.lock().store.add(text, now_ms()) {
            self.commit();
        }
    }

    pub fn toggle(&self, id: u64) {
        if self.lock().store.toggle(id) {
            self.commit();
        }
    }

    pub fn remove(&self, id: u64) {
        if self.lock().store.remove(id) {
            self.commit();
        }
    }

    /// 落盘并推送。两个动作绑在一起：只推不存会在重启后丢改动，
    /// 只存不推会让界面停在旧状态。
    fn commit(&self) {
        let (items, path) = {
            let guard = self.lock();
            (guard.store.items(), guard.path.clone())
        };

        if let Err(err) = persist::save(&path, &items) {
            eprintln!("待办写盘失败：{err}");
        }
        let _ = self.app.emit(TODO_EVENT, &items);
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Shared> {
        self.shared.lock().unwrap_or_else(|err| err.into_inner())
    }
}
