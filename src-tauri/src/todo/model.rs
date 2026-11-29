//! 待办的数据模型（PRD §6.4）。
//!
//! 纯数据结构，不碰文件与 Tauri：新增、勾选、删除的语义都在这里，可以单独单测。

use serde::{Deserialize, Serialize};

/// 单条文本上限。
///
/// 待办只做「今天还剩几件事」的量级（PRD §6.4），一条几百字的需求不是它要解决的问题；
/// 拦在这里比让列表变成一堵墙更合理。
pub const MAX_TEXT_CHARS: usize = 500;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TodoItem {
    /// 单调递增序号，作为前端列表的稳定 key。
    pub id: u64,
    pub text: String,
    pub done: bool,
    /// 创建时刻（Unix 毫秒）。v0.1 不展示，留着给后续的排序/分组用。
    pub created_at: i64,
}

#[derive(Debug, Default)]
pub struct TodoStore {
    items: Vec<TodoItem>,
    next_id: u64,
}

impl TodoStore {
    pub fn new() -> Self {
        Self {
            items: Vec::new(),
            next_id: 1,
        }
    }

    /// 从磁盘内容恢复，并重新分配 id。
    ///
    /// 不信任文件里的 id：可能被手改、也可能是旧版本遗留，重编号保证唯一且连续。
    pub fn from_items(items: Vec<TodoItem>) -> Self {
        let mut store = Self::new();
        for item in items {
            let id = store.take_id();
            store.items.push(TodoItem { id, ..item });
        }
        store
    }

    fn take_id(&mut self) -> u64 {
        let id = self.next_id;
        self.next_id += 1;
        id
    }

    /// 新增一条。返回是否真的加入。
    ///
    /// 插到最前而不是追加：输入框在列表上方，新条目紧跟着出现在它下面，
    /// 用户回车后不用往下找（列表可视区只有 6 行）。
    pub fn add(&mut self, text: &str, now: i64) -> bool {
        let text = text.trim();
        if text.is_empty() || text.chars().count() > MAX_TEXT_CHARS {
            return false;
        }

        let id = self.take_id();
        self.items.insert(
            0,
            TodoItem {
                id,
                text: text.to_string(),
                done: false,
                created_at: now,
            },
        );
        true
    }

    /// 切换完成状态。返回是否找到目标项。
    pub fn toggle(&mut self, id: u64) -> bool {
        match self.items.iter_mut().find(|item| item.id == id) {
            Some(item) => {
                item.done = !item.done;
                true
            }
            None => false,
        }
    }

    pub fn remove(&mut self, id: u64) -> bool {
        let before = self.items.len();
        self.items.retain(|item| item.id != id);
        self.items.len() != before
    }

    /// 未完成数量，紧凑态摘要用它（PRD §7.4）。
    pub fn unfinished(&self) -> usize {
        self.items.iter().filter(|item| !item.done).count()
    }

    pub fn items(&self) -> Vec<TodoItem> {
        self.items.clone()
    }

    pub fn is_empty(&self) -> bool {
        self.items.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: u64, text: &str, done: bool) -> TodoItem {
        TodoItem {
            id,
            text: text.into(),
            done,
            created_at: 0,
        }
    }

    #[test]
    fn 新增的待办排在最前() {
        let mut store = TodoStore::new();
        assert!(store.add("第一件", 1));
        assert!(store.add("第二件", 2));

        let texts: Vec<_> = store.items().into_iter().map(|item| item.text).collect();
        assert_eq!(texts, ["第二件", "第一件"]);
    }

    #[test]
    fn 新增时修剪首尾空白() {
        let mut store = TodoStore::new();
        store.add("  写点东西  ", 1);

        assert_eq!(store.items()[0].text, "写点东西");
    }

    #[test]
    fn 空白与超长文本不予新增() {
        let mut store = TodoStore::new();

        assert!(!store.add("   ", 1));
        assert!(!store.add("", 1));
        assert!(!store.add(&"字".repeat(MAX_TEXT_CHARS + 1), 1));
        assert!(store.is_empty());

        assert!(store.add(&"字".repeat(MAX_TEXT_CHARS), 1));
    }

    #[test]
    fn 新条目默认未完成() {
        let mut store = TodoStore::new();
        store.add("买牛奶", 1);

        assert!(!store.items()[0].done);
    }

    #[test]
    fn 勾选只影响目标项() {
        let mut store = TodoStore::new();
        store.add("A", 1);
        store.add("B", 2);
        let id_a = store.items()[1].id;

        assert!(store.toggle(id_a));

        let items = store.items();
        assert!(items[1].done, "被点的那条应变成已完成");
        assert!(!items[0].done, "其他条目不应被牵连");
    }

    #[test]
    fn 勾选可以来回切换() {
        let mut store = TodoStore::new();
        store.add("A", 1);
        let id = store.items()[0].id;

        store.toggle(id);
        store.toggle(id);

        assert!(!store.items()[0].done);
    }

    #[test]
    fn 勾选或删除不存在的id返回false() {
        let mut store = TodoStore::new();
        store.add("A", 1);

        assert!(!store.toggle(9999));
        assert!(!store.remove(9999));
        assert_eq!(store.items().len(), 1);
    }

    #[test]
    fn 删除移除目标项() {
        let mut store = TodoStore::new();
        store.add("A", 1);
        store.add("B", 2);
        let id_b = store.items()[0].id;

        assert!(store.remove(id_b));

        let texts: Vec<_> = store.items().into_iter().map(|item| item.text).collect();
        assert_eq!(texts, ["A"]);
    }

    #[test]
    fn 未完成计数忽略已完成项() {
        let mut store = TodoStore::new();
        store.add("A", 1);
        store.add("B", 2);
        store.add("C", 3);
        let id = store.items()[0].id;
        store.toggle(id);

        assert_eq!(store.unfinished(), 2);
    }

    #[test]
    fn 恢复时重新编号并保持顺序() {
        let store = TodoStore::from_items(vec![
            item(77, "旧编号", false),
            item(12, "另一个", true),
        ]);

        let items = store.items();
        assert_eq!(items[0].id, 1);
        assert_eq!(items[1].id, 2);
        assert_eq!(items[0].text, "旧编号");
        assert!(items[1].done, "恢复时不能丢完成状态");
    }

    #[test]
    fn id单调递增且不重复() {
        let mut store = TodoStore::new();
        for index in 0..5 {
            store.add(&format!("第 {index} 件"), index);
        }

        let mut ids: Vec<u64> = store.items().into_iter().map(|item| item.id).collect();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), 5);
    }

    #[test]
    fn 删除后再新增不会复用旧id() {
        let mut store = TodoStore::new();
        store.add("A", 1);
        let removed = store.items()[0].id;
        store.remove(removed);

        store.add("B", 2);

        // id 复用会让前端把新条目当成刚被删的那条，列表出现幽灵行
        assert_ne!(store.items()[0].id, removed);
    }
}
