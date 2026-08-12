# 智能中枢-Agent Central Brain

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

把任意 CLI Agent、OpenAI 兼容 API 与本地统管网关聚合进一个可实时参与的桌面工作台。

智能中枢不是聊天窗口的拼接，而是一个面向真实任务的开放协作中枢。内置 Codex、Hermes、Claude Code、OpenClaw、Kimi、智谱、自定义 OpenAI API 与 CC Switch 预设；操作者可以决定单 Agent 独立完成、多 Agent 协同或由路由罗盘自动分工。

> 当前开发版本：`v1.1.0`
>
> 首发平台：macOS Apple Silicon（arm64）
>
> 数据策略：本地优先，不托管 Agent 凭据

## 核心能力

- 开放连接器中心：支持 CLI、OpenAI-compatible `chat/completions` 和本地统管网关。
- 内置 Codex、Hermes、Claude Code、OpenClaw、Kimi API、智谱 GLM API、自定义 API、CC Switch 预设。
- 路由罗盘支持自动路由、单 Agent、多 Agent，并展示选择理由和可编辑 DAG。
- 顶部统一设置入口集中管理 Agent 接入、路由口径和界面布局。
- 左右主面板支持拖拽调宽并自动记住尺寸。
- 产物摘要可打开全文阅读器、复制完整内容并继续创建 Obsidian 写回提案。
- 左侧任务与协作成员、中间实时对话、右侧产物的三栏工作台。
- 实时显示 Agent 回复、命令执行、文件修改和工具调用进度。
- 用户可在执行过程中补充方向；系统保留已有事件，终止旧轮次并携带上下文续跑。
- 历史消息独立滚动、暂停自动追随、一键回到最新、正文框选和系统原生复制。
- 在桌面端显式启动、停止、重置、追问每个阶段。
- 任务、依赖、结果、错误和事件持久化到本地 SQLite。
- 后继 Agent 自动获得前序结果，不再依赖 handoff Markdown。
- 自动从当前用户的 `PATH`、常用用户级目录和 Homebrew 路径探测 CLI。
- API Key 仅保存到 macOS Keychain，SQLite 只保存引用名，不保存明文。
- Obsidian 写回采用“提案 → 预览 → 人工批准 → 写入”门控，默认标记未验证且禁止静默覆盖。
- 每次任务自动读取共享 Core Rules、偏好、路由、Fallback 与 Obsidian 写入地图。
- 工作目录限制在当前用户主目录内，降低误操作其他系统目录的风险。

## 工作方式

```mermaid
flowchart LR
    U["你：选择模式并持续介入"] --> R["路由罗盘"]
    R --> S["单 Agent"]
    R --> M["多 Agent DAG"]
    R --> G["统管网关"]
    S --> O["实时对话与产物"]
    M --> O
    G --> O
    O --> P["Obsidian 写回提案"]
    P -->|人工批准| V["事实源"]
```

每个阶段都需要操作者在 UI 中显式启动。运行中的新消息采用“保存消息 → 停止旧轮次或作废旧 API 结果 → 携带完整上下文续跑”的一致语义。

## 接入方式

| 类型 | 适合对象 | 能力边界 |
|---|---|---|
| CLI Agent | Codex、Claude Code、Hermes、OpenClaw、自定义 CLI | 可继承对应 CLI 的文件和工具能力，输出可实时流式展示 |
| OpenAI 兼容 API | Kimi、智谱、其他兼容服务 | 当前提供文本推理；不会直接获得本地文件和工具权限 |
| 统管网关 | CC Switch、自建路由层、兼容网关 | 统一模型、账号与故障切换；网关本身不是任务 Agent |

CLI 参数模板支持 `{prompt}`、`{cwd}`、`{model}` 占位符，进程由智能中枢直接启动，不经过 shell。API endpoint 必须使用 HTTPS；仅 `localhost` / `127.0.0.1` 允许 HTTP。

## 安装

### 直接下载

1. 前往 [GitHub Releases](https://github.com/daxiangnaoyang/agent-hub-desktop/releases/latest)。
2. 下载对应版本的 `Agent-Central-Brain_<版本>_aarch64.dmg` 和 `SHA256SUMS.txt`。
3. 校验 SHA-256 后打开 DMG，将应用拖入“应用程序”。
4. 首次启动建议在 Finder 中右键应用并选择“打开”。

首版尚未使用 Apple Developer ID 签名和公证，Gatekeeper 可能提示开发者无法验证。完整处理方法见 [安装指南](docs/INSTALLATION.md)。

### GitHub Packages

GitHub Packages 提供机器可读的发行元数据包 `@daxiangnaoyang/agent-central-brain`，便于 GitHub Actions、站点和自动化脚本读取正式版本、DMG 下载地址与 SHA-256。

它不是桌面安装包，也不是 JavaScript SDK。普通用户仍应从 [GitHub Releases](https://github.com/daxiangnaoyang/agent-hub-desktop/releases/latest) 下载 DMG。

```bash
npm install @daxiangnaoyang/agent-central-brain@1.1.0
```

GitHub Packages 的 npm 注册表需要认证与 `@daxiangnaoyang:registry=https://npm.pkg.github.com` scope 配置。完整说明见 [`packages/release-metadata/README.md`](packages/release-metadata/README.md)。

### 运行前提

- macOS 11 或更高版本，Apple Silicon。
- 至少启用一个可用的 CLI Agent，或配置一个 OpenAI 兼容 API / 本地网关。
- 至少有一个位于当前用户主目录下的现有工作目录。
- 如使用 Obsidian 作为事实源，建议工作区位于 `~/Hermes-agent`；不存在时默认使用当前用户主目录。

## 快速开始

1. 启动智能中枢，点击顶部“设置”，进入“Agent 接入”。
2. 启用需要的预设，或添加自定义连接器；API Key 会写入 macOS Keychain。
3. 新建任务，选择自动路由、单 Agent 或多 Agent，并生成路由预览。
4. 必要时在预览中调整每个阶段使用的连接器。
5. 在中间对话框持续补充方向、纠正理解或追问。
6. 在右侧检查产物；需要沉淀时生成 Obsidian 提案，预览后人工批准。

## 数据与隐私

运行数据库位于：

```text
~/Library/Application Support/com.daxiang.agenthub/agenthub-v1.sqlite3
```

- API Key 只保存到 macOS Keychain；智能中枢数据库不保存明文。
- CLI Agent 认证仍由各自 CLI 管理。
- 任务目标、对话事件、工作目录和 Agent 输出会保存在本地 SQLite。
- 1.1 不自动写回 Obsidian；只有人工批准的提案才会创建或追加文件。
- 删除应用不会自动删除数据库；如需彻底清理，请先备份再手工删除上述应用数据目录。

## 安全边界

- 默认不自动启动模型任务。
- 每个 Agent 子任务必须由用户显式触发。
- 任务包统一禁止外部发送、公开发布、删除文件、修改系统权限和输出凭据。
- 1.0 的限制主要是任务提示与工作目录护栏，不是独立进程沙箱。
- Agent CLI 仍具备其自身权限；运行前请检查各 CLI 的审批模式和工作目录。

详细威胁模型与漏洞报告方式见 [SECURITY.md](SECURITY.md)。

## 1.1 已知限制

- 官方安装包仅提供 Apple Silicon 版本；Intel Mac 需要自行构建。
- 安装包未经过 Apple Developer ID 签名和公证。
- CLI Agent 通过一次性进程运行，不是原生长连接会话。
- “运行中介入”会终止旧进程并携带上下文续跑。
- API 连接器当前使用非流式 `chat/completions`；取消会立即作废结果，但底层 HTTP 请求可能继续到超时。
- API 连接器当前只提供文本能力；如需本地文件和工具操作，应使用 CLI Agent 或具备工具代理能力的网关。
- 暂无进程外权限拦截器、成本统计和自动更新。
- Hermes 实际可加载的 Skill 由其本地运行环境决定，智能中枢只负责发现 CLI 和派发任务。

## 本地开发

依赖 Node.js 20+、Rust stable、Tauri 2 构建环境：

```bash
npm ci
npm run build
npm run tauri dev
```

完整验收：

```bash
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
npm run tauri build
```

更多资料：

- [安装与故障排查](docs/INSTALLATION.md)
- [系统架构](docs/ARCHITECTURE.md)
- [v1.1.0 Release Notes](docs/RELEASE_NOTES-v1.1.0.md)
- [参与贡献](CONTRIBUTING.md)
- [版本记录](CHANGELOG.md)

## 路线图

- 原生接入 Codex app-server、Hermes serve、Claude Code 和 OpenClaw 长连接。
- 增加进程外权限策略与审批中心。
- 增加 API 流式响应、工具调用协议、成本与耗时统计。
- 增加 DAG 的增删阶段、拖拽依赖和可复用任务模板。
- 增加签名公证、自动更新和 Intel macOS 构建。

## 开源许可

本项目采用 [MIT License](LICENSE) 开源。你可以使用、复制、修改、合并、发布和分发本项目，但必须保留原版权与许可声明。

许可证变更不追溯改写历史标签或已经发布的包；`v1.1.0` 标签与 `1.1.0` GitHub Package 仍是切换前的历史快照。
