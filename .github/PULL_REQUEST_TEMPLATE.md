## 改动

说明做了什么，以及为什么。

## 用户影响

说明界面、Agent 行为、数据或兼容性的变化。

## 验证

- [ ] `npm run build`
- [ ] `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`
- [ ] `cargo test --manifest-path src-tauri/Cargo.toml`
- [ ] `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`
- [ ] `git diff --check`

## 风险与未验证项

列出权限、安全、外部依赖和未覆盖平台。
