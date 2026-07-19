# 系统架构

## 设计目标

象枢把 CLI Agent、OpenAI 兼容 API 和本地统管网关组织成一个可观察、可介入、可验收的任务系统。1.1 采用本地优先架构，不自建远端中转服务。

## 组件

```mermaid
flowchart TB
    UI["React 工作台"]
    CMD["Tauri Commands"]
    ORCH["Rust 编排与进程管理"]
    DB[("SQLite")]
    C["通用 CLI Connector"]
    H["OpenAI 兼容 API"]
    A["本地统管网关"]

    UI <-- "命令 / run-event" --> CMD
    CMD --> ORCH
    ORCH <--> DB
    ORCH --> C
    ORCH --> H
    ORCH --> A
```

### 前端

- React 19 + TypeScript。
- 左侧管理任务、动态连接器和 Agent 在线状态。
- 中间展示阶段、实时事件和人工消息。
- 右侧集中展示输出、文件路径、任务状态和 Obsidian 写回提案。

### 桌面与后端

- Tauri 2 提供窗口、本地命令和事件通道。
- Rust 负责 SQLite、连接器注册、CLI 探测、HTTP 请求、子进程生命周期和输出归一化。
- Tokio 异步读取 Agent 输出并发送 `run-event`。

### 数据模型

- `workstreams`：目标、工作目录、状态、路由模式和路由原因。
- `tasks`：connector id、顺序、依赖、指令、结果、错误和运行标识。
- `events`：用户消息、Agent 回复、命令、文件、工具和生命周期事件。
- `connectors`：transport、命令模板、endpoint、model、能力标签和凭据引用。
- `writeback_proposals`：目标路径、证据状态、内容、批准状态和写入时间。

## 动态路由

```mermaid
flowchart LR
    R["路由罗盘"] --> S["单 Agent"]
    R --> M["多 Agent DAG"]
    R --> G["统管网关"]
    S --> O["实时事件与产物"]
    M --> O
    G --> O
    O --> W["Obsidian 审批写回"]
```

路由罗盘根据协作模式、任务关键词、风险和连接器能力生成 DAG。用户可以在创建前修改每阶段使用的连接器；高风险关键词或显式高风险标记会增加独立终审。

## 人工介入语义

CLI 在 1.1 中仍是一次性兼容通道。用户在运行中发言时：

1. 将消息写入 SQLite；
2. 停止当前任务对应的旧进程；
3. 生成新的 `run_id`；
4. 注入前置结果、已有对话和最新消息；
5. 启动新一轮 Agent 进程；
6. 使用 `run_id` 防止旧进程结果覆盖新状态。

API 连接器没有本地进程可终止。人工介入会立即生成新 `run_id` 并作废旧响应；旧 HTTP 请求可能继续运行到返回或超时。

## 安全边界

- 工作目录必须位于当前用户主目录。
- CLI 二进制从绝对路径、用户级目录、`PATH` 和常见 Homebrew 路径发现。
- API Key 仅保存在 macOS Keychain。
- Obsidian 仅允许根目录内相对路径，写回需人工批准且不静默覆盖。
- WebView 使用本地资源和内容安全策略。
- Agent 权限仍由各 CLI 自身配置决定；1.1 未实现独立进程沙箱。

## 后续演进

- 长连接 Agent 协议；
- 进程外权限决策；
- API 流式响应与工具协议；
- DAG 增删和拖拽、成本统计和自动更新。
