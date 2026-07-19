# 安装与故障排查

## 支持平台

官方 `v1.0.0` 安装包支持 macOS Apple Silicon（arm64）。Intel Mac 和其他平台尚无官方二进制包。

## 安装步骤

1. 从 [Releases](https://github.com/daxiangnaoyang/agent-hub-desktop/releases/latest) 下载：
   - `AgentHub-Desktop_1.0.0_aarch64.dmg`
   - `SHA256SUMS.txt`
2. 在终端进入下载目录并校验：

```bash
shasum -a 256 -c SHA256SUMS.txt
```

3. 打开 DMG，将 `AgentHub Desktop.app` 拖到“应用程序”。
4. 在 Finder 中右键应用，选择“打开”。

## Gatekeeper 提示

`v1.0.0` 未经过 Apple Developer ID 签名和公证。请只从本仓库 Release 下载，并先校验 SHA-256。

如果右键“打开”仍被阻止，可在确认校验通过后移除隔离标记：

```bash
xattr -dr com.apple.quarantine "/Applications/AgentHub Desktop.app"
```

然后重新打开应用。不要对来源不明的应用执行此命令。

## Agent CLI 探测

象枢依次检查：

- `~/.local/bin`
- `~/.npm-global/bin`
- `~/.cargo/bin`
- 当前进程 `PATH`
- `/opt/homebrew/bin`
- `/usr/local/bin`
- `/usr/bin`

确认三个命令可以在终端运行：

```bash
codex --version
hermes --version
claude --version
```

如果终端可用但象枢显示离线，请确认二进制位于上述路径之一，然后重启应用。

## 工作目录

1.0 只允许当前用户主目录下已存在的文件夹，可使用：

```text
~/Hermes-agent
~/Documents/your-project
```

如果 `~/Hermes-agent` 存在，它会成为默认工作区；否则默认使用当前用户主目录。

## 数据备份

退出象枢后备份：

```text
~/Library/Application Support/com.daxiang.agenthub/agenthub-v1.sqlite3
```

数据库保存任务、事件和 Agent 输出，不保存 CLI 凭据。

## 从源码构建

```bash
git clone https://github.com/daxiangnaoyang/agent-hub-desktop.git
cd agent-hub-desktop
npm ci
rustup update stable
npm run tauri build
```

产物位于 `src-tauri/target/release/bundle/`。
