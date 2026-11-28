# Atoll

常驻屏幕顶部、以胶囊为紧凑形态、以展开面板为详细形态的 Windows 桌面交互外壳。通过可插拔的功能模块承载高频、轻量、一眼可读的信息与操作。

> 状态：v0.1 开发中，尚未发布。

## v0.1 交付范围

- **媒体**：Windows SMTC 播放控制与曲目信息，网易云音乐降级适配
- **剪贴板历史**：本地监听、去重、点击复制回填
- **待办**：轻量清单，本地持久化

## 特性

- 胶囊贴主显示器顶部居中，光标靠近展开，不抢焦点
- 深色主题，中英双语
- 全部数据本机处理，不上传、不收集遥测

## 开发

需要 Node.js 20+、pnpm、Rust 1.85+ 与 MSVC 工具链。

```bash
pnpm install          # 安装依赖
pnpm tauri dev        # 启动开发
pnpm test             # 前端测试
pnpm build            # 类型检查 + 前端构建
cargo test --lib --manifest-path src-tauri/Cargo.toml   # Rust 测试
```

## 许可证

[MIT](LICENSE)
