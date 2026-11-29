//! 时间基准。

use std::time::{SystemTime, UNIX_EPOCH};

/// 当前时刻（Unix 毫秒）。
///
/// 用绝对时间而不是进程内单调时钟：记录要在重启后仍然能算出「3 分钟前」。
/// 系统时钟被调早导致的负值由前端按「刚刚」处理。
pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_millis() as i64)
        .unwrap_or(0)
}
