# 象枢 AgentHub Desktop

把 Codex、Hermes 与 Claude Code 聚合进一个可实时参与的本地桌面工作台。

象枢不是三个聊天窗口的拼接，而是一个面向真实任务的协作中枢：Codex 负责结构与验收，Hermes 负责事实与资产，Claude Code 负责主体执行；操作者可以随时查看进度、补充方向、停止或续跑任务，并在右侧集中审阅产物。

> 当前正式版本：`v1.0.0`
>
> 首发平台：macOS Apple Silicon（arm64）
>
> 数据策略：本地优先，不托管 Agent 凭据

## 核心能力

- 自动生成四阶段协作图：Codex 设计、Hermes 事实包、Claude Code 主体执行、Codex 终审。
- 左侧任务与协作成员、中间实时对话、右侧产物的三栏工作台。
- 实时显示 Agent 回复、命令执行、文件修改和工具调用进度。
- 用户可在执行过程中补充方向；系统保留已有事件，终止旧轮次并携带上下文续跑。
- 历史消息独立滚动、暂停自动追随、一键回到最新、正文框选和系统原生复制。
- 在桌面端显式启动、停止、重置、追问每个阶段。
- 任务、依赖、结果、错误和事件持久化到本地 SQLite。
- 后继 Agent 自动获得前序结果，不再依赖 handoff Markdown。
- 自动从当前用户的 `PATH`、`~/.local/bin`、`~/.npm-global/bin`、`~/.cargo/bin`、Homebrew 路径探测三个 CLI。
- 工作目录限制在当前用户主目录内，降低误操作其他系统目录的风险。

## 工作方式

```mermaid
flowchart LR
    U["你：创建目标并持续介入"] --> C1["Codex：结构与验收标准"]
    U --> H["Hermes：事实与现有资产"]
    C1 --> A["Claude Code：主体执行"]
    H --> A
    A --> C2["Codex：终审与收口"]
    C1 -. "实时进度" .-> U
    H -. "实时进度" .-> U
    A -. "实时进度" .-> U
    C2 -. "结果与产物" .-> U
```

每个阶段都需要操作者在 UI 中显式启动。运行中的新消息采用“保存消息 → 停止旧轮次 → 携带完整上下文续跑”的一致语义。

## 安装

### 直接下载

1. 前往 [GitHub Releases](https://github.com/daxiangnaoyang/agent-hub-desktop/releases/latest)。
2. 下载 `AgentHub-Desktop_1.0.0_aarch64.dmg` 和 `SHA256SUMS.txt`。
3. 校验 SHA-256 后打开 DMG，将应用拖入“应用程序”。
4. 首次启动建议在 Finder 中右键应用并选择“打开”。

首版尚未使用 Apple Developer ID 签名和公证，Gatekeeper 可能提示开发者无法验证。完整处理方法见 [安装指南](docs/INSTALLATION.md)。

### 运行前提

- macOS 11 或更高版本，Apple Silicon。
- 已安装并完成登录的 Codex CLI、Hermes Agent CLI、Claude Code CLI。
- 至少有一个位于当前用户主目录下的现有工作目录。
- 如使用 Obsidian 作为事实源，建议工作区位于 `~/Hermes-agent`；不存在时默认使用当前用户主目录。

## 快速开始

1. 启动象枢，确认左下角三个 Agent 的在线状态。
2. 点击“新建协作任务”。
3. 写清目标并选择当前用户主目录下的工作目录。
4. 依次启动或并行启动可执行阶段。
5. 在中间对话框持续补充方向、纠正理解或追问。
6. 在右侧检查每个阶段的输出与文件路径。

## 数据与隐私

运行数据库位于：

```text
~/Library/Application Support/com.daxiang.agenthub/agenthub-v1.sqlite3
```

- 象枢不保存 API key、token、cookie 或密码。
- Agent 认证由各自 CLI 管理。
- 任务目标、对话事件、工作目录和 Agent 输出会保存在本地 SQLite。
- 1.0 不自动写回 Obsidian，避免把未验证日志直接写进长期事实源。
- 删除应用不会自动删除数据库；如需彻底清理，请先备份再手工删除上述应用数据目录。

## 安全边界

- 默认不自动启动模型任务。
- 每个 Agent 子任务必须由用户显式触发。
- 任务包统一禁止外部发送、公开发布、删除文件、修改系统权限和输出凭据。
- 1.0 的限制主要是任务提示与工作目录护栏，不是独立进程沙箱。
- Agent CLI 仍具备其自身权限；运行前请检查各 CLI 的审批模式和工作目录。

详细威胁模型与漏洞报告方式见 [SECURITY.md](SECURITY.md)。

## 1.0 已知限制

- 官方安装包仅提供 Apple Silicon 版本；Intel Mac 需要自行构建。
- 安装包未经过 Apple Developer ID 签名和公证。
- 三个 Agent 通过一次性 CLI 兼容通道运行，不是原生长连接会话。
- “运行中介入”会终止旧进程并携带上下文续跑。
- 暂无进程外权限拦截器、成本统计、自动更新和 Obsidian 写回审批。
- Hermes 实际可加载的 Skill 由其本地运行环境决定，象枢只负责发现 CLI 和派发任务。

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
- [v1.0.0 Release Notes](docs/RELEASE_NOTES-v1.0.0.md)
- [参与贡献](CONTRIBUTING.md)
- [版本记录](CHANGELOG.md)

## 路线图

- 原生接入 Codex app-server、Hermes serve 和 Claude Code 长连接。
- 增加进程外权限策略与审批中心。
- 增加 Obsidian 写回预览、人工批准和可追溯记录。
- 增加自定义 DAG、任务模板、成本与耗时统计。
- 增加签名公证、自动更新和 Intel macOS 构建。

## 版权

Copyright © 2026 大象AI共学。保留所有权利，详见 [LICENSE](LICENSE)。
