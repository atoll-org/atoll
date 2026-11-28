//! 平台层：窗口几何、Win32 扩展样式与焦点让渡。
//!
//! Atoll 只面向 Windows（PRD §0），但几何与状态逻辑刻意保持与 Win32 无关，
//! 让 `cargo test --lib` 能在不启动窗口的情况下覆盖边界值。

pub mod geometry;
mod window;

pub use window::place_compact;
