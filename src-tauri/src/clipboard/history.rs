//! 剪贴板历史的数据模型（PRD §6.3）。
//!
//! 纯数据结构，不碰 Win32：去重、上限、持久化格式都在这里，可以脱离子系统单测。

use std::collections::VecDeque;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// 历史上限（PRD §6.3）。
pub const CAPACITY: usize = 50;

/// 单条文本的长度上限。
///
/// 不做截断而是整条丢弃：用户点一条记录是想拿回原来的内容，
/// 存一个被裁过的版本等于静默的数据损失，比少一条记录更糟。
pub const MAX_TEXT_CHARS: usize = 100_000;

/// 一条剪贴板记录。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ClipItem {
    /// 单调递增的序号，作为前端列表的稳定 key。
    ///
    /// 不用时间戳：同一毫秒内连续复制两次会撞 key，React 列表会错位。
    pub id: u64,
    pub text: String,
    /// 写入时刻（Unix 毫秒）。相对时间由前端算，避免后端时钟与界面刷新脱节。
    pub created_at: i64,
}

/// 剪贴板历史。
#[derive(Debug, Default)]
pub struct History {
    items: VecDeque<ClipItem>,
    next_id: u64,
}

/// `push` 的结果：调用方据此决定要不要写文件、推事件。
#[derive(Debug, PartialEq, Eq)]
pub enum PushOutcome {
    Added,
    /// 与最新一条相同，按 PRD 不重复入历史。
    Duplicate,
    /// 空文本或超长文本，直接忽略。
    Ignored,
}

impl History {
    pub fn new() -> Self {
        Self {
            items: VecDeque::with_capacity(CAPACITY),
            next_id: 1,
        }
    }

    /// 从磁盘内容恢复。
    ///
    /// 恢复时重新分配 id 并裁到上限：文件可能被手改过，
    /// 不能假设里面的 id 连续、条数合法。
    pub fn from_items(items: Vec<ClipItem>) -> Self {
        let mut history = Self::new();
        for item in items.into_iter().take(CAPACITY) {
            let id = history.take_id();
            history.items.push_back(ClipItem {
                id,
                text: item.text,
                created_at: item.created_at,
            });
        }
        history
    }

    fn take_id(&mut self) -> u64 {
        let id = self.next_id;
        self.next_id += 1;
        id
    }

    /// 记录一次复制。`now` 由调用方给，便于测试。
    pub fn push(&mut self, text: String, now: i64) -> PushOutcome {
        if text.trim().is_empty() || text.chars().count() > MAX_TEXT_CHARS {
            return PushOutcome::Ignored;
        }
        // 只跟最新一条比：PRD 说的是「连续相同的文本」不重复入历史
        if self.items.front().is_some_and(|item| item.text == text) {
            return PushOutcome::Duplicate;
        }

        let id = self.take_id();
        self.items.push_front(ClipItem {
            id,
            text,
            created_at: now,
        });
        while self.items.len() > CAPACITY {
            self.items.pop_back();
        }
        PushOutcome::Added
    }

    pub fn items(&self) -> impl Iterator<Item = &ClipItem> {
        self.items.iter()
    }

    pub fn len(&self) -> usize {
        self.items.len()
    }

    pub fn is_empty(&self) -> bool {
        self.items.is_empty()
    }

    pub fn get(&self, id: u64) -> Option<&ClipItem> {
        self.items.iter().find(|item| item.id == id)
    }

    pub fn clear(&mut self) {
        self.items.clear();
    }

    /// 转成可以序列化 / 推给前端的列表（按时间倒序）。
    pub fn to_vec(&self) -> Vec<ClipItem> {
        self.items.iter().cloned().collect()
    }
}

/// 历史文件的路径：应用数据目录下的 `clipboard.json`。
pub fn store_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("clipboard.json")
}

/// 读取历史文件。文件不存在、损坏、格式不符都按空历史处理——
/// 剪贴板记录丢了可以再复制一次，为它阻塞启动不值得。
pub fn load(path: &Path) -> Vec<ClipItem> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<ClipItem>>(&text).unwrap_or_else(|err| {
        eprintln!("剪贴板历史解析失败，按空历史处理：{err}");
        Vec::new()
    })
}

/// 写入历史文件。
///
/// 先写临时文件再改名：直接覆盖时如果进程被结束，会留下一个截断的 JSON，
/// 下次启动就悄悄丢掉全部历史。
pub fn save(path: &Path, items: &[ClipItem]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string(items).map_err(std::io::Error::other)?;

    let temp = path.with_extension("json.tmp");
    std::fs::write(&temp, json)?;
    std::fs::rename(&temp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: u64, text: &str) -> ClipItem {
        ClipItem {
            id,
            text: text.into(),
            created_at: 0,
        }
    }

    #[test]
    fn 新内容置顶() {
        let mut history = History::new();
        assert_eq!(history.push("第一条".into(), 1), PushOutcome::Added);
        assert_eq!(history.push("第二条".into(), 2), PushOutcome::Added);

        let texts: Vec<_> = history.items().map(|item| item.text.as_str()).collect();
        assert_eq!(texts, ["第二条", "第一条"]);
    }

    #[test]
    fn 连续相同的文本不重复入历史() {
        let mut history = History::new();
        history.push("同一段".into(), 1);

        assert_eq!(history.push("同一段".into(), 2), PushOutcome::Duplicate);
        assert_eq!(history.len(), 1);
    }

    #[test]
    fn 隔一条之后再复制相同文本算新记录() {
        let mut history = History::new();
        history.push("A".into(), 1);
        history.push("B".into(), 2);

        assert_eq!(history.push("A".into(), 3), PushOutcome::Added);
        assert_eq!(history.len(), 3);
    }

    #[test]
    fn 空文本与纯空白不入历史() {
        let mut history = History::new();

        assert_eq!(history.push(String::new(), 1), PushOutcome::Ignored);
        assert_eq!(history.push("   \n\t ".into(), 1), PushOutcome::Ignored);
        assert!(history.is_empty());
    }

    #[test]
    fn 超长文本整条丢弃而不是截断() {
        let mut history = History::new();
        let long = "字".repeat(MAX_TEXT_CHARS + 1);

        assert_eq!(history.push(long, 1), PushOutcome::Ignored);
        assert!(history.is_empty());
    }

    #[test]
    fn 正好等于上限的文本可以入库() {
        let mut history = History::new();
        let text = "字".repeat(MAX_TEXT_CHARS);

        assert_eq!(history.push(text, 1), PushOutcome::Added);
    }

    #[test]
    fn 超过五十条丢弃最旧的() {
        let mut history = History::new();
        for index in 0..(CAPACITY + 5) {
            history.push(format!("第 {index} 条"), index as i64);
        }

        assert_eq!(history.len(), CAPACITY);
        // 最新的一条在最前，被丢掉的是最早的 5 条
        assert_eq!(history.items().next().unwrap().text, format!("第 {} 条", CAPACITY + 4));
        assert_eq!(history.items().last().unwrap().text, "第 5 条");
    }

    #[test]
    fn id单调递增且不重复() {
        let mut history = History::new();
        for index in 0..5 {
            history.push(format!("第 {index} 条"), index);
        }

        let ids: Vec<u64> = history.items().map(|item| item.id).collect();
        let mut sorted = ids.clone();
        sorted.sort_unstable();
        sorted.dedup();
        assert_eq!(sorted.len(), ids.len());
        assert_eq!(ids, [5, 4, 3, 2, 1]);
    }

    #[test]
    fn 按id取回内容() {
        let mut history = History::new();
        history.push("内容".into(), 1);
        let id = history.items().next().unwrap().id;

        assert_eq!(history.get(id).map(|item| item.text.as_str()), Some("内容"));
        assert!(history.get(9999).is_none());
    }

    #[test]
    fn 清空后可以继续记录且id不回流() {
        let mut history = History::new();
        history.push("旧".into(), 1);
        let first_id = history.items().next().unwrap().id;
        history.clear();

        history.push("新".into(), 2);

        // id 回流会让前端把两条不同的记录当成同一条
        assert!(history.items().next().unwrap().id > first_id);
    }

    #[test]
    fn 从文件内容恢复会重新分配连续id() {
        let restored = History::from_items(vec![item(9, "新"), item(3, "旧")]);

        let ids: Vec<u64> = restored.items().map(|item| item.id).collect();
        assert_eq!(ids, [1, 2]);
        assert_eq!(restored.items().next().unwrap().text, "新");
    }

    #[test]
    fn 恢复时裁到上限() {
        let many: Vec<ClipItem> = (0..(CAPACITY + 10))
            .map(|index| item(index as u64, "x"))
            .collect();

        assert_eq!(History::from_items(many).len(), CAPACITY);
    }

    #[test]
    fn 存取往返内容不变() {
        let dir = std::env::temp_dir().join(format!("atoll-clip-test-{}", std::process::id()));
        let path = store_path(&dir);

        let mut history = History::new();
        history.push("第一条".into(), 1);
        history.push("第二条".into(), 2);
        save(&path, &history.to_vec()).unwrap();

        let loaded = load(&path);
        assert_eq!(loaded.len(), 2);
        assert_eq!(loaded[0].text, "第二条");
        assert_eq!(loaded[1].created_at, 1);

        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn 文件缺失或损坏都按空历史处理() {
        let dir = std::env::temp_dir().join(format!("atoll-clip-bad-{}", std::process::id()));
        let path = store_path(&dir);

        assert!(load(&path).is_empty());

        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&path, "{ 这不是数组").unwrap();
        assert!(load(&path).is_empty());

        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn 保存不会留下临时文件() {
        let dir = std::env::temp_dir().join(format!("atoll-clip-tmp-{}", std::process::id()));
        let path = store_path(&dir);

        save(&path, &[item(1, "内容")]).unwrap();

        assert!(!path.with_extension("json.tmp").exists());
        std::fs::remove_dir_all(&dir).ok();
    }
}
