# 系统架构

## 设计目标

象枢把三个独立 CLI 组织成一个可观察、可介入、可验收的任务系统。1.0 采用本地优先架构，不引入远端中转服务。

## 组件

```mermaid
flowchart TB
    UI["React 工作台"]
    CMD["Tauri Commands"]
    ORCH["Rust 编排与进程管理"]
    DB[("SQLite")]
    C["Codex CLI"]
    H["Hermes CLI"]
    A["Claude Code CLI"]

    UI <-- "命令 / run-event" --> CMD
    CMD --> ORCH
    ORCH <--> DB
    ORCH --> C
    ORCH --> H
    ORCH --> A
```

### 前端

- React 19 + TypeScript。
- 左侧管理任务和 Agent 在线状态。
- 中间展示阶段、实时事件和人工消息。
- 右侧集中展示输出、文件路径和任务状态。

### 桌面与后端

- Tauri 2 提供窗口、本地命令和事件通道。
- Rust 负责 SQLite、CLI 探测、子进程生命周期和输出归一化。
- Tokio 异步读取 Agent 输出并发送 `run-event`。

### 数据模型

- `workstreams`：目标、工作目录、状态。
- `tasks`：Agent、顺序、依赖、指令、结果、错误和运行标识。
- `events`：用户消息、Agent 回复、命令、文件、工具和生命周期事件。

## 四阶段依赖

```mermaid
flowchart LR
    C1["1. Codex 结构设计"] --> A["3. Claude Code 主体执行"]
    H["2. Hermes 事实包"] --> A
    A --> C2["4. Codex 终审"]
```

阶段 1 和 2 可并行；阶段 3 等待两者完成；阶段 4 等待阶段 3 完成。

## 人工介入语义

三个 CLI 在 1.0 中都是一次性兼容通道。用户在运行中发言时：

1. 将消息写入 SQLite；
2. 停止当前任务对应的旧进程；
3. 生成新的 `run_id`；
4. 注入前置结果、已有对话和最新消息；
5. 启动新一轮 Agent 进程；
6. 使用 `run_id` 防止旧进程结果覆盖新状态。

## 安全边界

- 工作目录必须位于当前用户主目录。
- Agent 二进制仅从预设用户路径、`PATH` 和常见 Homebrew 路径发现。
- WebView 使用本地资源和内容安全策略。
- Agent 权限仍由各 CLI 自身配置决定；1.0 未实现独立进程沙箱。

## 后续演进

- 长连接 Agent 协议；
- 进程外权限决策；
- Obsidian 写回预览与批准；
- 自定义 DAG、成本统计和自动更新。
