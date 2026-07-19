# 象枢 · AgentHub Desktop 1.0

Codex、Hermes 与 Claude Code 的本地桌面协作中枢。

## 1.0 能力

- 自动生成四阶段协作图：Codex 设计、Hermes 事实包、Claude 主体执行、Codex 终审。
- 探测三个本地 Agent CLI 的在线状态和版本。
- 使用左任务、中实时对话、右产物的三栏桌面工作台。
- 实时显示 Agent 回复、命令执行、文件修改和工具调用进度。
- 用户可以在任务执行中补充方向；系统会保存当前过程、终止旧轮次并携带完整上下文续跑。
- 长历史支持独立滚动、暂停自动追随、回到最新、正文框选和系统原生复制。
- 在桌面端显式启动、停止、重试和追问各阶段任务。
- 将任务、依赖、结果和事件保存在本地 SQLite。
- 后继 Agent 自动接收前序结果，无需手工维护 handoff 文件。
- 默认不自动启动模型任务；外部发送、公开发布、删除和权限修改写入统一禁止指令。

## 开发

```bash
npm install
npm run dev
npm run build
npm run tauri dev
npm run tauri build
```

Rust 测试：

```bash
cd src-tauri
cargo test
cargo clippy --all-targets -- -D warnings
```

## 数据

运行数据库位于 macOS 应用数据目录：

```text
~/Library/Application Support/com.daxiang.agenthub/agenthub-v1.sqlite3
```

长期事实和正式资产仍以 `/Users/dx/Hermes-agent` 为唯一事实源。1.0 暂未开放自动 Obsidian 写回，避免运行日志污染长期知识。

## 安全边界

- 工作目录必须位于 `/Users/dx` 下。
- 每个 Agent 子任务必须由用户在 UI 中显式启动或发送消息触发。
- 运行中介入采用统一的“中止旧轮次并续跑”语义；当前 CLI 兼容通道不支持向原进程直接注入消息。
- Hermes 1.0 使用 oneshot 兼容通道，系统提示强制只处理任务包；正式外部审批拦截器列入 1.1。
- 不在项目或 SQLite 中保存 API key、token、cookie 或密码。
