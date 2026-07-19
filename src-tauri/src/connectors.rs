use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{path::PathBuf, process::Stdio};
use tokio::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Connector {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub transport: String,
    pub role: String,
    pub color: String,
    pub enabled: bool,
    pub command: Option<String>,
    pub args_template: Vec<String>,
    pub endpoint: Option<String>,
    pub model: Option<String>,
    pub credential_ref: Option<String>,
    pub capabilities: Vec<String>,
    pub online: bool,
    pub version: String,
    pub binary: Option<String>,
    pub builtin: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveConnectorInput {
    pub id: Option<String>,
    pub name: String,
    pub provider: String,
    pub transport: String,
    pub role: String,
    pub color: String,
    pub enabled: bool,
    pub command: Option<String>,
    pub args_template: Vec<String>,
    pub endpoint: Option<String>,
    pub model: Option<String>,
    pub credential_ref: Option<String>,
    pub capabilities: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveCredentialInput {
    pub credential_ref: String,
    pub secret: String,
}

#[derive(Debug, Clone)]
pub struct ConnectorRecord {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub transport: String,
    pub role: String,
    pub color: String,
    pub enabled: bool,
    pub command: Option<String>,
    pub args_template: Vec<String>,
    pub endpoint: Option<String>,
    pub model: Option<String>,
    pub credential_ref: Option<String>,
    pub capabilities: Vec<String>,
    pub builtin: bool,
}

const SERVICE: &str = "com.daxiang.agenthub";

pub fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS connectors (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          provider TEXT NOT NULL,
          transport TEXT NOT NULL,
          role TEXT NOT NULL,
          color TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          command TEXT,
          args_json TEXT NOT NULL DEFAULT '[]',
          endpoint TEXT,
          model TEXT,
          credential_ref TEXT,
          capabilities_json TEXT NOT NULL DEFAULT '[]',
          builtin INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        );
        "#,
    )
    .map_err(|e| e.to_string())?;
    seed_presets(conn)
}

fn seed_presets(conn: &Connection) -> Result<(), String> {
    let presets = [
        (
            "codex",
            "Codex",
            "openai",
            "cli",
            "中枢 · 规划与验收",
            "#ff8a3d",
            Some("codex"),
            vec![
                "exec",
                "--json",
                "--skip-git-repo-check",
                "-s",
                "workspace-write",
                "-C",
                "{cwd}",
                "{prompt}",
            ],
            None,
            None,
            None,
            vec!["planning", "execution", "review", "files"],
            1,
            1,
        ),
        (
            "hermes",
            "Hermes",
            "hermes",
            "cli",
            "资料 · 知识与自动化",
            "#38c99a",
            Some("hermes"),
            vec!["-z", "{prompt}"],
            None,
            None,
            None,
            vec!["research", "knowledge", "automation", "files"],
            1,
            1,
        ),
        (
            "claude",
            "Claude Code",
            "anthropic",
            "cli",
            "执行 · 代码与长文",
            "#a889ff",
            Some("claude"),
            vec![
                "-p",
                "--output-format",
                "stream-json",
                "--verbose",
                "--permission-mode",
                "acceptEdits",
                "{prompt}",
            ],
            None,
            None,
            None,
            vec!["execution", "coding", "writing", "files"],
            1,
            1,
        ),
        (
            "openclaw",
            "OpenClaw",
            "openclaw",
            "cli",
            "执行 · 自定义 Agent",
            "#56b6ff",
            Some("openclaw"),
            vec!["agent", "--message", "{prompt}", "--json"],
            None,
            None,
            None,
            vec!["execution", "tools", "files"],
            0,
            1,
        ),
        (
            "kimi-api",
            "Kimi API",
            "moonshot",
            "openai_chat",
            "模型 · 推理与内容",
            "#60c5ba",
            None,
            vec![],
            Some("https://api.moonshot.cn/v1/chat/completions"),
            Some("kimi-k3"),
            Some("kimi-api-key"),
            vec!["planning", "research", "writing", "review"],
            0,
            1,
        ),
        (
            "zhipu-api",
            "智谱 GLM API",
            "zhipu",
            "openai_chat",
            "模型 · 推理与内容",
            "#4f8cff",
            None,
            vec![],
            Some("https://open.bigmodel.cn/api/paas/v4/chat/completions"),
            Some("glm-5.2"),
            Some("zhipu-api-key"),
            vec!["planning", "research", "writing", "review"],
            0,
            1,
        ),
        (
            "custom-openai",
            "自定义 OpenAI API",
            "custom",
            "openai_chat",
            "模型 · OpenAI 兼容",
            "#e7a85e",
            None,
            vec![],
            Some("http://127.0.0.1:8000/v1/chat/completions"),
            Some("your-model"),
            Some("custom-openai-key"),
            vec!["planning", "execution", "writing", "review"],
            0,
            1,
        ),
        (
            "cc-switch",
            "CC Switch 网关",
            "cc-switch",
            "gateway",
            "统管 · 路由与故障切换",
            "#f0c674",
            None,
            vec![],
            Some("http://127.0.0.1:15721/v1/chat/completions"),
            Some("configured-model"),
            Some("cc-switch-key"),
            vec!["planning", "execution", "review", "gateway"],
            0,
            1,
        ),
    ];
    for preset in presets {
        conn.execute(
            "INSERT OR IGNORE INTO connectors(
               id,name,provider,transport,role,color,command,args_json,endpoint,model,
               credential_ref,capabilities_json,enabled,builtin,updated_at
             ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,datetime('now'))",
            params![
                preset.0,
                preset.1,
                preset.2,
                preset.3,
                preset.4,
                preset.5,
                preset.6,
                serde_json::to_string(&preset.7).map_err(|e| e.to_string())?,
                preset.8,
                preset.9,
                preset.10,
                serde_json::to_string(&preset.11).map_err(|e| e.to_string())?,
                preset.12,
                preset.13,
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn read_records(conn: &Connection, enabled_only: bool) -> Result<Vec<ConnectorRecord>, String> {
    let suffix = if enabled_only { " WHERE enabled=1" } else { "" };
    let sql = format!(
        "SELECT id,name,provider,transport,role,color,enabled,command,args_json,endpoint,
                model,credential_ref,capabilities_json,builtin
         FROM connectors{suffix} ORDER BY builtin DESC, rowid"
    );
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            let args: String = row.get(8)?;
            let capabilities: String = row.get(12)?;
            Ok(ConnectorRecord {
                id: row.get(0)?,
                name: row.get(1)?,
                provider: row.get(2)?,
                transport: row.get(3)?,
                role: row.get(4)?,
                color: row.get(5)?,
                enabled: row.get::<_, i64>(6)? != 0,
                command: row.get(7)?,
                args_template: serde_json::from_str(&args).unwrap_or_default(),
                endpoint: row.get(9)?,
                model: row.get(10)?,
                credential_ref: row.get(11)?,
                capabilities: serde_json::from_str(&capabilities).unwrap_or_default(),
                builtin: row.get::<_, i64>(13)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

pub fn load_record(conn: &Connection, id: &str) -> Result<ConnectorRecord, String> {
    read_records(conn, false)?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or_else(|| "连接器不存在".to_string())
}

pub async fn probe(record: ConnectorRecord) -> Connector {
    let (online, version, binary) = match record.transport.as_str() {
        "cli" => {
            let resolved = record.command.as_deref().and_then(resolve_binary);
            if let Some(path) = resolved {
                let version = Command::new(&path)
                    .arg("--version")
                    .output()
                    .await
                    .map(|output| {
                        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
                        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
                        let text = if stdout.is_empty() { stderr } else { stdout };
                        text.lines().next().unwrap_or("已安装").to_string()
                    })
                    .unwrap_or_else(|error| format!("探测失败：{error}"));
                (
                    record.enabled,
                    version,
                    Some(path.to_string_lossy().to_string()),
                )
            } else {
                (false, "未找到 CLI".to_string(), None)
            }
        }
        _ => {
            let configured = record.endpoint.as_deref().is_some_and(|v| !v.is_empty())
                && record.model.as_deref().is_some_and(|v| !v.is_empty());
            let has_key = record
                .credential_ref
                .as_deref()
                .map(has_credential)
                .unwrap_or(false);
            (
                record.enabled && configured && has_key,
                if has_key {
                    "已配置 · 未发起计费请求".to_string()
                } else {
                    "等待保存 API Key".to_string()
                },
                None,
            )
        }
    };
    Connector {
        id: record.id,
        name: record.name,
        provider: record.provider,
        transport: record.transport,
        role: record.role,
        color: record.color,
        enabled: record.enabled,
        command: record.command,
        args_template: record.args_template,
        endpoint: record.endpoint,
        model: record.model,
        credential_ref: record.credential_ref,
        capabilities: record.capabilities,
        online,
        version,
        binary,
        builtin: record.builtin,
    }
}

pub fn save(conn: &Connection, input: SaveConnectorInput, now: &str) -> Result<String, String> {
    if !matches!(input.transport.as_str(), "cli" | "openai_chat" | "gateway") {
        return Err("transport 必须是 cli、openai_chat 或 gateway".to_string());
    }
    if input.name.trim().is_empty() {
        return Err("连接器名称不能为空".to_string());
    }
    if input.transport == "cli"
        && input
            .command
            .as_deref()
            .is_none_or(|value| value.trim().is_empty())
    {
        return Err("CLI 连接器缺少 command".to_string());
    }
    if matches!(input.transport.as_str(), "openai_chat" | "gateway") {
        let endpoint = input.endpoint.as_deref().unwrap_or("");
        if !is_safe_endpoint(endpoint) {
            return Err("API endpoint 必须使用 HTTPS；仅本机地址允许 HTTP".to_string());
        }
        if input
            .model
            .as_deref()
            .is_none_or(|value| value.trim().is_empty())
        {
            return Err("API/网关连接器缺少 model".to_string());
        }
    }
    let id = input
        .id
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| format!("connector-{}", uuid::Uuid::new_v4()));
    conn.execute(
        "INSERT INTO connectors(
           id,name,provider,transport,role,color,enabled,command,args_json,endpoint,model,
           credential_ref,capabilities_json,builtin,updated_at
         ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,0,?14)
         ON CONFLICT(id) DO UPDATE SET
           name=excluded.name,provider=excluded.provider,transport=excluded.transport,
           role=excluded.role,color=excluded.color,enabled=excluded.enabled,
           command=excluded.command,args_json=excluded.args_json,endpoint=excluded.endpoint,
           model=excluded.model,credential_ref=excluded.credential_ref,
           capabilities_json=excluded.capabilities_json,updated_at=excluded.updated_at",
        params![
            id,
            input.name.trim(),
            input.provider.trim(),
            input.transport,
            input.role.trim(),
            input.color,
            input.enabled as i64,
            input.command,
            serde_json::to_string(&input.args_template).map_err(|e| e.to_string())?,
            input.endpoint,
            input.model,
            input.credential_ref,
            serde_json::to_string(&input.capabilities).map_err(|e| e.to_string())?,
            now,
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(id)
}

pub fn remove(conn: &Connection, id: &str) -> Result<(), String> {
    let record = load_record(conn, id)?;
    if record.builtin {
        return Err("内置预设不能删除，可以停用".to_string());
    }
    conn.execute("DELETE FROM connectors WHERE id=?1", [id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn resolve_binary(command: &str) -> Option<PathBuf> {
    let direct = PathBuf::from(command);
    if direct.is_absolute() && direct.is_file() {
        return Some(direct);
    }
    let mut directories = Vec::new();
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        directories.push(home.join(".local/bin"));
        directories.push(home.join(".npm-global/bin"));
        directories.push(home.join(".cargo/bin"));
    }
    if let Some(path) = std::env::var_os("PATH") {
        directories.extend(std::env::split_paths(&path));
    }
    directories.extend([
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
        PathBuf::from("/usr/bin"),
    ]);
    directories
        .into_iter()
        .map(|directory| directory.join(command))
        .find(|path| path.is_file())
}

pub fn build_cli_command(
    record: &ConnectorRecord,
    prompt: &str,
    cwd: &str,
) -> Result<Command, String> {
    let command = record
        .command
        .as_deref()
        .ok_or_else(|| "CLI 连接器缺少 command".to_string())?;
    let binary = resolve_binary(command).ok_or_else(|| format!("未找到 {command} CLI"))?;
    let mut process = Command::new(binary);
    process.current_dir(cwd);
    for arg in &record.args_template {
        process.arg(
            arg.replace("{prompt}", prompt)
                .replace("{cwd}", cwd)
                .replace("{model}", record.model.as_deref().unwrap_or("")),
        );
    }
    process.stdout(Stdio::piped()).stderr(Stdio::piped());
    Ok(process)
}

pub async fn run_api(record: &ConnectorRecord, prompt: &str) -> Result<String, String> {
    let endpoint = record
        .endpoint
        .as_deref()
        .ok_or_else(|| "API 连接器缺少 endpoint".to_string())?;
    let model = record
        .model
        .as_deref()
        .ok_or_else(|| "API 连接器缺少 model".to_string())?;
    let credential_ref = record
        .credential_ref
        .as_deref()
        .ok_or_else(|| "API 连接器缺少 credentialRef".to_string())?;
    let secret = read_credential(credential_ref)?;
    let response = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(300))
        .build()
        .map_err(|e| e.to_string())?
        .post(endpoint)
        .bearer_auth(secret)
        .json(&json!({
            "model": model,
            "messages": [{"role": "user", "content": prompt}],
            "stream": false
        }))
        .send()
        .await
        .map_err(|e| format!("API 请求失败：{e}"))?;
    let status = response.status();
    let value: Value = response
        .json()
        .await
        .map_err(|e| format!("API 响应不是有效 JSON：{e}"))?;
    if !status.is_success() {
        let detail = value
            .pointer("/error/message")
            .and_then(Value::as_str)
            .unwrap_or("未提供错误详情");
        return Err(format!("API 返回 {status}：{detail}"));
    }
    value
        .pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .map(ToString::to_string)
        .ok_or_else(|| "API 响应缺少 choices[0].message.content".to_string())
}

pub fn save_credential(input: SaveCredentialInput) -> Result<(), String> {
    if input.credential_ref.trim().is_empty() || input.secret.trim().is_empty() {
        return Err("credentialRef 和 API Key 不能为空".to_string());
    }
    let status = std::process::Command::new("/usr/bin/security")
        .args([
            "add-generic-password",
            "-U",
            "-a",
            input.credential_ref.trim(),
            "-s",
            SERVICE,
            "-w",
            input.secret.trim(),
        ])
        .status()
        .map_err(|e| format!("无法调用 macOS Keychain：{e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err("API Key 写入 macOS Keychain 失败".to_string())
    }
}

fn read_credential(reference: &str) -> Result<String, String> {
    let output = std::process::Command::new("/usr/bin/security")
        .args([
            "find-generic-password",
            "-a",
            reference,
            "-s",
            SERVICE,
            "-w",
        ])
        .output()
        .map_err(|e| format!("无法读取 macOS Keychain：{e}"))?;
    if !output.status.success() {
        return Err("未找到该连接器的 API Key".to_string());
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

fn has_credential(reference: &str) -> bool {
    std::process::Command::new("/usr/bin/security")
        .args(["find-generic-password", "-a", reference, "-s", SERVICE])
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

pub fn normalized_line(provider: &str, line: &str) -> Option<(String, String)> {
    if line.trim().is_empty() {
        return None;
    }
    let Ok(value) = serde_json::from_str::<Value>(line) else {
        return Some(("assistant.message".to_string(), line.to_string()));
    };
    if provider == "openai" {
        let item_type = value
            .pointer("/item/type")
            .and_then(Value::as_str)
            .unwrap_or("");
        if item_type == "command_execution" {
            let command = value
                .pointer("/item/command")
                .and_then(Value::as_str)
                .unwrap_or("正在执行命令");
            return Some(("progress.command".to_string(), command.to_string()));
        }
        if item_type == "file_change" {
            return Some((
                "progress.file".to_string(),
                "正在更新工作区文件".to_string(),
            ));
        }
        if let Some(text) = value
            .pointer("/item/text")
            .or_else(|| value.pointer("/item/content/0/text"))
            .and_then(Value::as_str)
        {
            return Some((
                if item_type == "reasoning" {
                    "progress.reasoning"
                } else {
                    "assistant.message"
                }
                .to_string(),
                text.to_string(),
            ));
        }
    }
    if provider == "anthropic" {
        if let Some(result) = value.get("result").and_then(Value::as_str) {
            return Some(("assistant.message".to_string(), result.to_string()));
        }
        if let Some(text) = value
            .pointer("/message/content/0/text")
            .and_then(Value::as_str)
        {
            return Some(("assistant.message".to_string(), text.to_string()));
        }
    }
    value
        .pointer("/message/content")
        .or_else(|| value.get("result"))
        .or_else(|| value.get("message"))
        .and_then(Value::as_str)
        .map(|text| ("assistant.message".to_string(), text.to_string()))
        .or_else(|| Some(("assistant.message".to_string(), line.to_string())))
}

pub fn is_safe_endpoint(endpoint: &str) -> bool {
    endpoint.starts_with("https://")
        || endpoint.starts_with("http://127.0.0.1")
        || endpoint.starts_with("http://localhost")
}

pub fn validate_record(record: &ConnectorRecord) -> Result<(), String> {
    match record.transport.as_str() {
        "cli" if record.command.as_deref().is_none_or(str::is_empty) => {
            Err("CLI 连接器缺少 command".to_string())
        }
        "openai_chat" | "gateway" => {
            let endpoint = record.endpoint.as_deref().unwrap_or("");
            if !is_safe_endpoint(endpoint) {
                return Err("API endpoint 必须使用 HTTPS；仅本机地址允许 HTTP".to_string());
            }
            Ok(())
        }
        "cli" => Ok(()),
        _ => Err("不支持的连接器 transport".to_string()),
    }
}
