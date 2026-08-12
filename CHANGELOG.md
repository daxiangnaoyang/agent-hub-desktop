# Changelog

本项目遵循语义化版本。日期使用 `YYYY-MM-DD`。

## [Unreleased]

### Changed

- 将当前默认分支的许可证从保留所有权利调整为 OSI 批准的 MIT License，并同步 npm、Cargo、README 与贡献说明中的许可元数据。
- 历史 `v1.1.0` 标签与已发布的 `1.1.0` GitHub Package 保持原始快照，不追溯改写。

## [1.1.0] - 2026-07-19

### Added

- 产品更名为“智能中枢-Agent Central Brain”。
- 顶部统一设置入口，集中管理 Agent 接入、路由规则和界面布局。
- 单 Agent / 多 Agent 判断卡、推荐理由和任务内持续路由说明。
- 产物全文阅读器与完整内容复制。
- 左右面板拖拽调宽、本地尺寸记忆和布局复位。
- 开放连接器中心，支持 CLI、OpenAI 兼容 API 和本地统管网关。
- Codex、Hermes、Claude Code、OpenClaw、Kimi、智谱、自定义 API、CC Switch 内置预设。
- 自动路由、单 Agent、多 Agent 三种任务模式与可解释、可编辑 DAG 预览。
- 动态协作成员列表，不再把运行时限制为固定三个 Agent。
- macOS Keychain API Key 托管，SQLite 只保存 credential reference。
- Core Rules、偏好、路由、Fallback、Obsidian 写入地图的任务级自动注入。
- Obsidian 写回提案、已有内容预览、人工批准与拒绝流程。

### Changed

- `tasks.agent` 兼容保留字段名，但语义升级为通用 connector id。
- API 任务与 CLI 任务共享实时事件、人工介入、产物和历史记录。
- 工作流保存路由模式与路由原因，历史任务可审计。

### Security

- API endpoint 默认要求 HTTPS，仅允许本机 `localhost` / `127.0.0.1` 使用 HTTP。
- CLI 参数按数组直接传入进程，不通过 shell 拼接。
- Obsidian 写回只接受根目录内相对路径，并禁止未确认覆盖。

### Known limitations

- API 连接器暂为非流式文本响应，不提供本地文件或工具调用。
- Kimi、智谱和 CC Switch 需要用户自己的凭据或本地网关配置，本次未发起真实计费请求。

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
[1.1.0]: https://github.com/daxiangnaoyang/agent-hub-desktop/compare/v1.0.0...v1.1.0
[Unreleased]: https://github.com/daxiangnaoyang/agent-hub-desktop/compare/v1.1.0...HEAD
