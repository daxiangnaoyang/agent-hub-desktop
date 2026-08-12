# 参与贡献

感谢你帮助改进智能中枢-Agent Central Brain。

## 开始之前

- Bug 与功能建议分别使用仓库提供的 Issue 模板。
- 安全问题按 [SECURITY.md](SECURITY.md) 私下报告。
- 大改动先开 Discussion 或 Issue，说明目标、边界和验收标准。

## 本地环境

- macOS
- Node.js 20+
- Rust stable
- Tauri 2 所需系统依赖

```bash
git clone https://github.com/daxiangnaoyang/agent-hub-desktop.git
cd agent-hub-desktop
npm ci
npm run tauri dev
```

## 提交要求

1. 一个提交只解决一个明确问题。
2. 不提交数据库、日志、DMG、密钥或本机配置。
3. UI 变更需要说明交互影响；涉及实时对话时必须验证历史独立滚动。
4. Rust 行为变更应补充最小测试。
5. 文档中的“存在、可发现、可运行、端到端可执行”必须分开表述。

提交 PR 前运行：

```bash
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
git diff --check
```

## Pull Request

PR 描述应包含：

- 改了什么，以及为什么；
- 用户可见影响；
- 风险和兼容性；
- 验证命令与结果；
- 尚未验证的部分。

参与本项目即表示同意遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## 贡献许可

提交代码、文档或其他贡献，即表示你同意按照本项目的 [MIT License](LICENSE) 授权这些贡献，并确认你有权这样做。
