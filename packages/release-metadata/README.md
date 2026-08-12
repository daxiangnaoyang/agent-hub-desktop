# @daxiangnaoyang/agent-central-brain

“智能中枢-Agent Central Brain”桌面应用的机器可读发行元数据包。

这个 npm 包用于 GitHub Actions、站点和自动化脚本读取当前正式版的版本号、下载地址、平台和 SHA-256。它不是桌面安装包，也不是 JavaScript SDK。

普通用户请直接前往 [GitHub Releases](https://github.com/daxiangnaoyang/agent-hub-desktop/releases/latest) 下载 macOS DMG。

## 在自动化中使用

GitHub Packages 的 npm 注册表需要认证。先为 `@daxiangnaoyang` scope 配置注册表：

```ini
@daxiangnaoyang:registry=https://npm.pkg.github.com
```

然后安装并读取发行信息：

```bash
npm install @daxiangnaoyang/agent-central-brain@1.1.0
```

```js
import release from "@daxiangnaoyang/agent-central-brain";

console.log(release.version);
console.log(release.downloadUrl);
console.log(release.sha256);
```

在 GitHub Actions 中，优先使用仓库自动提供的 `GITHUB_TOKEN`，并授予 `packages: read`。本地读取 GitHub Packages 时需要具有 `read:packages` 的 GitHub token。

## 分发边界

- 桌面安装包继续由 GitHub Release 分发。
- 当前正式安装包仅支持 macOS Apple Silicon。
- 当前安装包尚未使用 Apple Developer ID 签名和公证。
- 当前默认分支及后续发布采用 [MIT License](LICENSE)；使用、复制、修改或分发时须保留版权与许可声明。
- 已发布的 `1.1.0` npm 包属于许可证切换前的历史快照，其注册表元数据不会被追溯改写。
