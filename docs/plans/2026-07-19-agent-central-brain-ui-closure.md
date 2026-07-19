# Agent Central Brain UI Closure Implementation Plan

> **For Hermes:** 当前 Codex 会话直接逐项实现；不启用子 Agent。

**Goal:** 将产品更名为“智能中枢-Agent Central Brain”，并让连接器、路由判断、产物全文、布局调节和统一设置在主界面中清晰可发现、可操作。

**Architecture:** 保留现有 Tauri/Rust 连接器与路由能力，集中重构 React 信息架构。统一设置作为所有全局配置入口；任务创建界面负责路由判断与解释；产物全文使用独立阅读器；主三栏通过 CSS 变量和 Pointer Events 实现拖拽调宽并本地记忆。

**Tech Stack:** React 19、TypeScript、CSS Grid、Pointer Events、Tauri 2、Rust。

---

### Task 1: 产品更名

**Objective:** 用户可见名称统一为“智能中枢-Agent Central Brain”。

**Files:**
- Modify: `src/App.tsx`
- Modify: `src-tauri/tauri.conf.json`
- Modify: `package.json`
- Modify: `src-tauri/Cargo.toml`
- Modify: `README.md`

**Steps:**
1. 修改品牌区、欢迎页、窗口标题和产品元数据。
2. 保留仓库名、bundle identifier 和数据库名，避免破坏升级兼容。
3. 运行 `rg` 检查遗留用户可见旧名称。

### Task 2: 建立统一设置入口

**Objective:** 顶部始终可见“设置”按钮，设置内统一管理常规、Agent 接入、路由规则和布局。

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.css`

**Steps:**
1. 在顶部工具区加入带文字的设置按钮。
2. 将现有连接器中心纳入统一设置的“Agent 接入”页。
3. 增加“常规”“路由规则”“布局”页。
4. 左下角入口保留为快捷入口，并直接打开 Agent 接入页。
5. 验证 Kimi、智谱、OpenClaw、CC Switch 预设在桌面运行时可编辑。

### Task 3: 明示单 Agent / 多 Agent 判断

**Objective:** 创建任务前和任务运行中都能看见模式、判断口径和最终路由理由。

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.css`

**Steps:**
1. 将三个模式改成解释型选择卡。
2. 展示单 Agent、多 Agent 和自动路由的适用条件。
3. 自动路由预览后显示“为何这样分工”、阶段数和连接器链。
4. 任务顶部持续显示已保存的路由模式与原因。
5. 设置页加入完整路由判断口径。

### Task 4: 增加产物全文阅读器

**Objective:** 右侧摘要卡可一键打开完整正文并复制。

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.css`

**Steps:**
1. 增加“查看全文”按钮。
2. 新增大尺寸阅读器，显示任务说明、完整输出、错误和产物路径。
3. 阅读器正文可选择、滚动和复制。
4. 从阅读器继续进入 Obsidian 写回。

### Task 5: 三栏拖拽调宽

**Objective:** 左任务栏和右产物栏可拖动改变宽度，并记住布局。

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.css`

**Steps:**
1. 在左右栏边界增加可见拖拽手柄。
2. 使用 Pointer Events 更新 CSS Grid 变量。
3. 限制安全最小/最大宽度，防止中间对话消失。
4. 将尺寸保存到 `localStorage`。
5. 设置页提供“一键恢复默认布局”。

### Task 6: 验收与文档

**Objective:** 确认六项反馈均有可见证据。

**Files:**
- Modify: `CHANGELOG.md`
- Modify: `docs/RELEASE_NOTES-v1.1.0.md`
- Modify: `/Users/dx/Hermes-agent/02-系统架构/AgentHub-Desktop-1.1实施记录-20260719.md`

**Steps:**
1. 运行 TypeScript/Vite build。
2. 运行 Rust fmt、tests 和 clippy。
3. 使用真实浏览器视图检查统一设置、路由卡、产物阅读器和拖拽手柄。
4. 构建新的 macOS DMG 并计算 SHA-256。
5. 更新实施记录，区分已验证与未验证边界。
