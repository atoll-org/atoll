//! 本地小文件的 JSON 读写。
//!
//! 剪贴板历史与待办都要「读写一个小 JSON」，语义也一致：读失败按空数据处理，
//! 写失败只记日志。抽出来是为了让两个模块的容错行为不会各走各的。

use std::path::Path;

use serde::de::DeserializeOwned;
use serde::Serialize;

/// 读取 JSON。文件缺失、内容损坏、格式不符一律回落到 `T::default()`。
///
/// 这类文件是缓存的用户数据：丢了可以让用户重建，为它阻塞启动不值得。
pub fn load<T: DeserializeOwned + Default>(path: &Path) -> T {
    let Ok(text) = std::fs::read_to_string(path) else {
        return T::default();
    };
    serde_json::from_str(&text).unwrap_or_else(|err| {
        eprintln!("读取 {} 失败，按空数据处理：{err}", path.display());
        T::default()
    })
}

/// 写入 JSON。
///
/// 先写临时文件再改名：直接覆盖时若进程被结束，会留下截断的 JSON，
/// 下次启动就悄悄丢掉全部数据。
pub fn save<T: Serialize + ?Sized>(path: &Path, value: &T) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string(value).map_err(std::io::Error::other)?;

    let temp = path.with_extension("json.tmp");
    std::fs::write(&temp, json)?;
    std::fs::rename(&temp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> std::path::PathBuf {
        std::env::temp_dir()
            .join(format!("atoll-persist-{}-{name}", std::process::id()))
            .join("data.json")
    }

    #[test]
    fn 读写往返() {
        let path = temp_path("roundtrip");
        let value = vec!["甲".to_string(), "乙".to_string()];

        save(&path, &value).unwrap();

        let loaded: Vec<String> = load(&path);
        assert_eq!(loaded, value);

        std::fs::remove_dir_all(path.parent().unwrap()).ok();
    }

    #[test]
    fn 文件不存在返回默认值() {
        let path = temp_path("missing");

        let loaded: Vec<String> = load(&path);
        assert!(loaded.is_empty());
    }

    #[test]
    fn 内容损坏返回默认值() {
        let path = temp_path("broken");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, "{ 不是数组").unwrap();

        let loaded: Vec<String> = load(&path);
        assert!(loaded.is_empty());

        std::fs::remove_dir_all(path.parent().unwrap()).ok();
    }

    #[test]
    fn 保存后不留下临时文件() {
        let path = temp_path("nolitter");

        save(&path, &vec!["内容".to_string()]).unwrap();

        assert!(!path.with_extension("json.tmp").exists());
        std::fs::remove_dir_all(path.parent().unwrap()).ok();
    }

    #[test]
    fn 父目录不存在时自动创建() {
        let path = temp_path("mkdir");

        save(&path, &vec!["内容".to_string()]).unwrap();

        assert!(path.exists());
        std::fs::remove_dir_all(path.parent().unwrap()).ok();
    }
}
