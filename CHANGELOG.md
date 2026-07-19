# Changelog

本项目遵循语义化版本。日期使用 `YYYY-MM-DD`。

## [1.0.0] - 2026-07-19

### Added

- Codex、Hermes、Claude Code 三 Agent 本地探测与任务路由。
- Codex → Hermes → Claude Code → Codex 的四阶段依赖图。
- 左任务、中实时对话、右产物的三栏桌面工作台。
- 任务创建、启动、停止、重置、追问和运行中介入。
- Agent 回复、命令、文件与工具事件的实时归一化展示。
- SQLite 本地持久化和异常退出后的运行状态恢复。
- 前序结果自动注入后续任务，不再要求 handoff 文件。
- 历史消息独立滚动、暂停自动追随、回到最新、框选与复制。
- 基于当前用户主目录的工作区校验和跨用户 CLI 路径发现。
- macOS Apple Silicon DMG 正式发行包。

### Security

- 工作目录限制在当前用户主目录内。
- 任务包默认禁止外部发送、公开发布、删除、权限修改和凭据输出。
- 增加本地页面内容安全策略。

### Known limitations

- 首版安装包未使用 Apple Developer ID 签名和公证。
- Agent 运行通道仍为一次性 CLI 兼容模式。
- 1.0 尚无进程外权限拦截器、自动更新和 Obsidian 写回审批。

[1.0.0]: https://github.com/daxiangnaoyang/agent-hub-desktop/releases/tag/v1.0.0
