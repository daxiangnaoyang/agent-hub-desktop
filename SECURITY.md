# Security Policy

## 支持范围

| 版本 | 安全更新 |
| --- | --- |
| 1.1.x | 支持 |
| 1.0.x | 支持 |
| 早期未标记版本 | 不支持 |

## 漏洞报告

请不要在公开 Issue 中披露尚未修复的安全问题。

优先使用仓库的 [Private vulnerability reporting](https://github.com/daxiangnaoyang/agent-hub-desktop/security/advisories/new)。报告至少包含：

- 受影响版本与 macOS 版本；
- 可复现步骤；
- 实际影响；
- 相关日志或截图，且已移除 token、cookie、路径中的个人信息；
- 如已知，建议的缓解方法。

## 威胁模型

象枢是本地 Agent 编排器，会启动用户配置的 CLI 或请求用户配置的 API / 本地网关。1.1 的安全边界包括：

- 仅允许当前用户主目录下的工作目录；
- API Key 只写入 macOS Keychain，数据库仅保存引用名；
- API endpoint 要求 HTTPS，仅本机回环地址允许 HTTP；
- CLI 参数以数组直接传入，不通过 shell；
- 每个任务必须由用户显式触发；
- 任务包禁止外部发送、发布、删除、权限修改和凭据输出；
- WebView 只加载本地资源，并配置内容安全策略。

以下能力在 1.0 中不构成强安全隔离：

- Agent CLI 继承自身的文件和网络权限；
- API / 网关会接收完整任务包；只应连接受信任的服务；
- 禁止指令属于提示级护栏，不是进程外策略执行器；
- 运行中介入会停止并续跑 CLI 进程；
- 本地 SQLite 包含任务内容与 Agent 输出，不应同步到不受信任位置。
- Obsidian 写回需要人工批准，但批准后的内容仍应由用户判断事实等级。

## 敏感信息处理

提交 Issue、日志或截图前，请移除：

- API key、访问令牌、cookie 和密码；
- 私有仓库地址；
- 个人主目录、客户信息和未公开内容；
- Agent CLI 的认证文件与完整环境变量。
