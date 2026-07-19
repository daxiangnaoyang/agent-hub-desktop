# AgentHub 交互式协作工作台 Implementation Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** 把象枢从按钮式任务看板升级为可实时观察、连续对话、随时介入的三 Agent 协作工作台。

**Architecture:** 保留 Tauri + React + SQLite 与四阶段任务图。中间区域改成统一对话流，直接消费后端 `run-event`；用户消息写入事件表并成为任务包上下文。由于 1.0 的三个 CLI 都是单次执行通道，运行中发言采用“保存消息 → 终止旧轮次 → 携带完整上下文续跑”的统一语义。

**Tech Stack:** React 19、TypeScript、Tauri 2、Rust、Tokio、SQLite。

---

### Task 1: 扩展对话协议

**Objective:** 让用户消息进入 SQLite，并能被当前 Agent 的后续执行读取。

**Files:**
- Modify: `src-tauri/src/lib.rs`
- Modify: `src/types.ts`

**Steps:**
1. 增加 `SendMessageInput` 和 `send_message` Tauri command。
2. 将 `user.message` 写入现有事件表。
3. 构建任务包时注入当前任务的用户补充指令与已有过程消息。
4. 运行中收到消息时终止旧 PID，并用新 `run_id` 续跑。
5. 用 `run_id` 防止旧进程退出结果覆盖新轮次状态。
6. 新增 Rust 测试，验证用户补充指令进入任务包。

### Task 2: 重构为三栏工作台

**Objective:** 形成左任务、中对话、右产物的 Codex 式桌面结构。

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.css`

**Steps:**
1. 左侧保留新建任务与任务列表。
2. 将三名协作成员移动到左下角并显示实时状态。
3. 中间顶部使用紧凑阶段条，主体为可滚动实时对话。
4. 中间底部增加始终可用的消息输入框和目标 Agent 选择。
5. 右侧展示阶段产物、文件路径、验证状态和任务详情。
6. 用户发送消息时显示“启动 / 继续 / 介入并续跑”三种明确语义。

### Task 3: 优化实时事件体验

**Objective:** 避免每条流式事件都重新探测三个 CLI，保证对话流顺滑。

**Files:**
- Modify: `src/App.tsx`

**Steps:**
1. `run-event` 到达时直接追加到前端状态。
2. 仅在完成、失败、取消等状态事件后刷新完整 dashboard。
3. 新事件到达时自动滚动到底部。
4. 用户消息立即回显，后端事件负责最终去重。

### Task 4: 验收与交付

**Objective:** 确认交互协议、界面、构建和桌面运行均可用。

**Files:**
- Modify: `README.md`
- Modify: `src-tauri/tauri.conf.json`
- Update the local Obsidian implementation record (outside this public repository).

**Steps:**
1. 运行 `cargo fmt --check`、`cargo test`、`cargo clippy --all-targets -- -D warnings`。
2. 运行 `npm run build`。
3. 启动浏览器预览检查三栏布局、任务切换和对话输入。
4. 构建 macOS `.app` 并实际启动。
5. 检查 SQLite 事件和敏感信息。
6. 更新实施记录、复盘和 1.1 边界。
