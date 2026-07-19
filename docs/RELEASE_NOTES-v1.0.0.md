# 象枢 AgentHub Desktop v1.0.0

这是象枢的第一个正式版本：一个把 Codex、Hermes 与 Claude Code 聚合到同一任务流中的 macOS 本地桌面工作台。

## 本版重点

- 四阶段多 Agent 协作图；
- 可实时观察、追问和介入的中间对话区；
- 左侧任务与成员、右侧结构化产物；
- SQLite 本地持久化；
- 前序结果自动注入，无需 handoff 文件；
- 历史消息独立滚动、框选、复制与回到最新；
- 当前用户主目录护栏和跨用户 CLI 路径发现。

## 下载

- `AgentHub-Desktop_1.0.0_aarch64.dmg`
- `SHA256SUMS.txt`

正式安装包仅支持 macOS Apple Silicon。下载后请先校验 SHA-256。

## 重要说明

- 安装包尚未使用 Apple Developer ID 签名和公证，首次运行可能触发 Gatekeeper。
- 1.0 通过一次性 CLI 兼容通道启动 Agent；运行中介入采用停止并续跑。
- 权限限制目前主要依赖工作目录护栏、显式启动和任务提示，不是进程外沙箱。
- 不会自动执行真实 Agent 任务；每个阶段需要用户操作。

完整安装方法见 [安装指南](https://github.com/daxiangnaoyang/agent-hub-desktop/blob/v1.0.0/docs/INSTALLATION.md)，已知限制和安全边界见 [README](https://github.com/daxiangnaoyang/agent-hub-desktop/blob/v1.0.0/README.md) 与 [SECURITY.md](https://github.com/daxiangnaoyang/agent-hub-desktop/blob/v1.0.0/SECURITY.md)。
