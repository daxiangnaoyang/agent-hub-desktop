use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashMap,
    io::Write,
    path::{Path, PathBuf},
    process::Stdio,
    sync::Arc,
};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Command,
    sync::Mutex,
};
use uuid::Uuid;

#[derive(Clone)]
struct AppState {
    db_path: PathBuf,
    running: Arc<Mutex<HashMap<String, u32>>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AgentProbe {
    id: String,
    name: String,
    role: String,
    color: String,
    online: bool,
    version: String,
    binary: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Workstream {
    id: String,
    objective: String,
    cwd: String,
    status: String,
    created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Task {
    id: String,
    workstream_id: String,
    title: String,
    instruction: String,
    agent: String,
    status: String,
    position: i64,
    dependencies: Vec<String>,
    output: Option<String>,
    error: Option<String>,
    run_id: Option<String>,
    started_at: Option<String>,
    completed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RunEvent {
    id: String,
    task_id: String,
    run_id: String,
    agent: String,
    kind: String,
    message: String,
    created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Dashboard {
    agents: Vec<AgentProbe>,
    workstreams: Vec<Workstream>,
    tasks: Vec<Task>,
    events: Vec<RunEvent>,
    default_workspace: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateWorkstreamInput {
    objective: String,
    cwd: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SendMessageInput {
    workstream_id: String,
    task_id: String,
    content: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct StartRunResult {
    run_id: String,
}

fn open_db(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.pragma_update(None, "journal_mode", "WAL")
        .map_err(|e| e.to_string())?;
    conn.pragma_update(None, "foreign_keys", "ON")
        .map_err(|e| e.to_string())?;
    conn.busy_timeout(std::time::Duration::from_secs(3))
        .map_err(|e| e.to_string())?;
    Ok(conn)
}

fn init_db(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let conn = open_db(path)?;
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS workstreams (
          id TEXT PRIMARY KEY,
          objective TEXT NOT NULL,
          cwd TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tasks (
          id TEXT PRIMARY KEY,
          workstream_id TEXT NOT NULL REFERENCES workstreams(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          instruction TEXT NOT NULL,
          agent TEXT NOT NULL,
          status TEXT NOT NULL,
          position INTEGER NOT NULL,
          dependencies_json TEXT NOT NULL DEFAULT '[]',
          output TEXT,
          error TEXT,
          run_id TEXT,
          started_at TEXT,
          completed_at TEXT
        );
        CREATE TABLE IF NOT EXISTS events (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
          run_id TEXT NOT NULL,
          agent TEXT NOT NULL,
          kind TEXT NOT NULL,
          message TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_tasks_workstream ON tasks(workstream_id, position);
        CREATE INDEX IF NOT EXISTS idx_events_task ON events(task_id, created_at);
        "#,
    )
    .map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE tasks
         SET status='failed',
             error='AgentHub 上次退出时任务仍在运行，请检查外部进程后重试',
             completed_at=?1
         WHERE status='running'",
        [now()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn now() -> String {
    Utc::now().to_rfc3339()
}

fn user_home() -> Result<PathBuf, String> {
    std::env::var_os("HOME")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .ok_or_else(|| "无法确定当前用户主目录，请检查 HOME 环境变量".to_string())
}

fn default_workspace(home: &Path) -> PathBuf {
    let hermes_workspace = home.join("Hermes-agent");
    if hermes_workspace.is_dir() {
        hermes_workspace
    } else {
        home.to_path_buf()
    }
}

fn resolve_binary(agent: &str) -> Option<PathBuf> {
    let binary_name = match agent {
        "codex" => "codex",
        "claude" => "claude",
        "hermes" => "hermes",
        _ => return None,
    };
    let mut directories = Vec::new();
    if let Ok(home) = user_home() {
        directories.push(home.join(".local/bin"));
        directories.push(home.join(".npm-global/bin"));
        directories.push(home.join(".cargo/bin"));
    }
    if let Some(path) = std::env::var_os("PATH") {
        directories.extend(std::env::split_paths(&path));
    }
    directories.push(PathBuf::from("/opt/homebrew/bin"));
    directories.push(PathBuf::from("/usr/local/bin"));
    directories.push(PathBuf::from("/usr/bin"));
    directories
        .into_iter()
        .map(|directory| directory.join(binary_name))
        .find(|path| path.is_file())
}

async fn probe_agent(id: &str, name: &str, role: &str, color: &str) -> AgentProbe {
    let binary = resolve_binary(id);
    let version = if let Some(path) = &binary {
        match Command::new(path).arg("--version").output().await {
            Ok(output) => {
                let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
                let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
                let text = if stdout.is_empty() { stderr } else { stdout };
                text.lines().next().unwrap_or("已安装").to_string()
            }
            Err(error) => format!("探测失败：{error}"),
        }
    } else {
        "未找到 CLI".to_string()
    };
    AgentProbe {
        id: id.to_string(),
        name: name.to_string(),
        role: role.to_string(),
        color: color.to_string(),
        online: binary.is_some(),
        version,
        binary: binary.map(|p| p.to_string_lossy().to_string()),
    }
}

fn read_workstreams(conn: &Connection) -> Result<Vec<Workstream>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, objective, cwd, status, created_at
             FROM workstreams ORDER BY created_at DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(Workstream {
                id: row.get(0)?,
                objective: row.get(1)?,
                cwd: row.get(2)?,
                status: row.get(3)?,
                created_at: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

fn task_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    let dependencies_json: String = row.get(7)?;
    Ok(Task {
        id: row.get(0)?,
        workstream_id: row.get(1)?,
        title: row.get(2)?,
        instruction: row.get(3)?,
        agent: row.get(4)?,
        status: row.get(5)?,
        position: row.get(6)?,
        dependencies: serde_json::from_str(&dependencies_json).unwrap_or_default(),
        output: row.get(8)?,
        error: row.get(9)?,
        run_id: row.get(10)?,
        started_at: row.get(11)?,
        completed_at: row.get(12)?,
    })
}

fn read_tasks(conn: &Connection, workstream_id: Option<&str>) -> Result<Vec<Task>, String> {
    let columns = "id, workstream_id, title, instruction, agent, status, position,
                   dependencies_json, output, error, run_id, started_at, completed_at";
    if let Some(id) = workstream_id {
        let sql = format!("SELECT {columns} FROM tasks WHERE workstream_id = ?1 ORDER BY position");
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([id], task_from_row)
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    } else {
        let sql = format!("SELECT {columns} FROM tasks ORDER BY rowid DESC LIMIT 200");
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], task_from_row)
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }
}

fn read_events(conn: &Connection) -> Result<Vec<RunEvent>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, task_id, run_id, agent, kind, message, created_at
             FROM events ORDER BY rowid DESC LIMIT 160",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(RunEvent {
                id: row.get(0)?,
                task_id: row.get(1)?,
                run_id: row.get(2)?,
                agent: row.get(3)?,
                kind: row.get(4)?,
                message: row.get(5)?,
                created_at: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_dashboard(state: State<'_, AppState>) -> Result<Dashboard, String> {
    let (codex, hermes, claude) = tokio::join!(
        probe_agent("codex", "Codex", "中枢 · 规划与验收", "#ff9f43"),
        probe_agent("hermes", "Hermes", "资料 · 沉淀与自动化", "#35d0a0"),
        probe_agent("claude", "Claude Code", "执行 · 长文与代码", "#b395ff")
    );
    let conn = open_db(&state.db_path)?;
    Ok(Dashboard {
        agents: vec![codex, hermes, claude],
        workstreams: read_workstreams(&conn)?,
        tasks: read_tasks(&conn, None)?,
        events: read_events(&conn)?,
        default_workspace: default_workspace(&user_home()?)
            .to_string_lossy()
            .to_string(),
    })
}

#[tauri::command]
fn copy_text(text: String) -> Result<(), String> {
    if text.chars().count() > 100_000 {
        return Err("复制内容不能超过 100000 个字符".to_string());
    }
    let mut child = std::process::Command::new("/usr/bin/pbcopy")
        .stdin(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    child
        .stdin
        .take()
        .ok_or_else(|| "无法连接系统剪贴板".to_string())?
        .write_all(text.as_bytes())
        .map_err(|e| e.to_string())?;
    let status = child.wait().map_err(|e| e.to_string())?;
    if !status.success() {
        return Err("系统剪贴板写入失败".to_string());
    }
    Ok(())
}

fn validate_workspace_with_home(raw: Option<String>, home: &Path) -> Result<String, String> {
    let fallback = default_workspace(home);
    let value = raw
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| fallback.to_string_lossy().to_string());
    let trimmed = value.trim();
    let path = if trimmed == "~" {
        home.to_path_buf()
    } else if let Some(relative) = trimmed.strip_prefix("~/") {
        home.join(relative)
    } else {
        PathBuf::from(trimmed)
    };
    if !path.is_absolute() || !path.exists() || !path.is_dir() {
        return Err("工作目录必须是当前用户主目录下已存在的文件夹，可使用 ~/…".to_string());
    }
    let canonical = path.canonicalize().map_err(|e| e.to_string())?;
    let canonical_home = home.canonicalize().map_err(|e| e.to_string())?;
    if !canonical.starts_with(&canonical_home) {
        return Err("1.0 仅允许使用当前用户主目录下的工作目录".to_string());
    }
    Ok(canonical.to_string_lossy().to_string())
}

fn task_template(objective: &str) -> Vec<(&'static str, &'static str, String, Vec<usize>)> {
    vec![
        (
            "codex",
            "定义任务结构与验收标准",
            format!(
                "你是本任务的中枢架构师。围绕目标「{objective}」给出明确边界、任务结构、风险、验收标准和下一执行者需要知道的最小上下文。不要代替后续 Agent 完成主体工作。"
            ),
            vec![],
        ),
        (
            "hermes",
            "整理事实、资料与现有资产",
            format!(
                "围绕目标「{objective}」检查当前工作目录和 Obsidian 中已有资料，整理可验证事实、关键文件、已有规则、风险和资料缺口。默认只读，不发送消息、不发布、不删除。"
            ),
            vec![],
        ),
        (
            "claude",
            "完成主体执行",
            format!(
                "根据 Codex 的结构和 Hermes 的事实包，完成目标「{objective}」的主体执行。必须遵守给定验收标准，修改仅限工作目录，明确列出产物、验证结果和未完成项。"
            ),
            vec![0, 1],
        ),
        (
            "codex",
            "终审、验收与收口",
            format!(
                "作为中枢终审目标「{objective}」。核对前序产物、事实边界和验收标准；运行必要的只读或安全验证；给出通过/退回/阻塞结论、关键证据和 Obsidian 写回建议。"
            ),
            vec![2],
        ),
    ]
}

#[tauri::command]
fn create_workstream(
    input: CreateWorkstreamInput,
    state: State<'_, AppState>,
) -> Result<Workstream, String> {
    create_workstream_in_db(&state.db_path, input)
}

fn create_workstream_in_db(
    db_path: &Path,
    input: CreateWorkstreamInput,
) -> Result<Workstream, String> {
    create_workstream_in_db_with_home(db_path, input, &user_home()?)
}

fn create_workstream_in_db_with_home(
    db_path: &Path,
    input: CreateWorkstreamInput,
    home: &Path,
) -> Result<Workstream, String> {
    let objective = input.objective.trim();
    if objective.len() < 4 {
        return Err("任务目标至少需要 4 个字符".to_string());
    }
    let cwd = validate_workspace_with_home(input.cwd, home)?;
    let conn = open_db(db_path)?;
    let workstream = Workstream {
        id: Uuid::new_v4().to_string(),
        objective: objective.to_string(),
        cwd,
        status: "ready".to_string(),
        created_at: now(),
    };
    conn.execute(
        "INSERT INTO workstreams(id, objective, cwd, status, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            workstream.id,
            workstream.objective,
            workstream.cwd,
            workstream.status,
            workstream.created_at
        ],
    )
    .map_err(|e| e.to_string())?;

    let templates = task_template(objective);
    let ids: Vec<String> = templates
        .iter()
        .map(|_| Uuid::new_v4().to_string())
        .collect();
    for (position, (agent, title, instruction, deps)) in templates.iter().enumerate() {
        let dependency_ids: Vec<String> = deps.iter().map(|index| ids[*index].clone()).collect();
        conn.execute(
            "INSERT INTO tasks(
               id, workstream_id, title, instruction, agent, status, position, dependencies_json
             ) VALUES (?1, ?2, ?3, ?4, ?5, 'ready', ?6, ?7)",
            params![
                ids[position],
                workstream.id,
                title,
                instruction,
                agent,
                position as i64,
                serde_json::to_string(&dependency_ids).map_err(|e| e.to_string())?
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(workstream)
}

fn load_task(conn: &Connection, task_id: &str) -> Result<Task, String> {
    let columns = "id, workstream_id, title, instruction, agent, status, position,
                   dependencies_json, output, error, run_id, started_at, completed_at";
    conn.query_row(
        &format!("SELECT {columns} FROM tasks WHERE id = ?1"),
        [task_id],
        task_from_row,
    )
    .optional()
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "任务不存在".to_string())
}

fn build_task_packet(conn: &Connection, task: &Task) -> Result<(String, String), String> {
    let workstream: (String, String) = conn
        .query_row(
            "SELECT objective, cwd FROM workstreams WHERE id = ?1",
            [&task.workstream_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|e| e.to_string())?;
    let mut context = Vec::new();
    for dependency in &task.dependencies {
        let dep: (String, String, Option<String>) = conn
            .query_row(
                "SELECT title, status, output FROM tasks WHERE id = ?1",
                [dependency],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .map_err(|e| e.to_string())?;
        if dep.1 != "completed" {
            return Err(format!("前置任务「{}」尚未完成", dep.0));
        }
        context.push(format!(
            "### 前置结果：{}\n{}",
            dep.0,
            dep.2.unwrap_or_else(|| "无文本结果".to_string())
        ));
    }
    let mut conversation_stmt = conn
        .prepare(
            "SELECT kind, message FROM (
               SELECT rowid, kind, message
               FROM events
               WHERE task_id = ?1
                 AND kind IN ('user.message', 'assistant.message', 'progress.command',
                              'progress.file', 'progress.tool', 'progress.reasoning')
               ORDER BY rowid DESC
               LIMIT 40
             )
             ORDER BY rowid ASC",
        )
        .map_err(|e| e.to_string())?;
    let conversation_rows = conversation_stmt
        .query_map([&task.id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|e| e.to_string())?;
    let mut conversation = conversation_rows
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?
        .into_iter()
        .map(|(kind, message)| {
            let speaker = if kind == "user.message" {
                "大象"
            } else {
                "当前 Agent"
            };
            format!("### {speaker}\n{message}")
        })
        .collect::<Vec<_>>()
        .join("\n\n");
    if conversation.chars().count() > 24_000 {
        let tail = conversation
            .chars()
            .rev()
            .take(24_000)
            .collect::<String>()
            .chars()
            .rev()
            .collect::<String>();
        conversation = format!("…较早的对话已省略\n{tail}");
    }
    let prompt = format!(
        "你正在通过 AgentHub Desktop 执行一个结构化子任务。\n\n\
         # 总目标\n{}\n\n\
         # 当前子任务\n{}\n\n\
         # 工作目录\n{}\n\n\
         # 前置任务结果\n{}\n\n\
         # 当前任务对话与人工补充\n{}\n\n\
         # 交付协议\n\
         结合大象的最新消息继续完成当前子任务。若最新消息修改了方向，以最新消息为准。\
         执行过程中持续说明正在检查、修改或验证什么。结束时必须包含：状态、结果摘要、产物绝对路径、验证证据、未解决项、建议下一步。\
         不要对外发送、公开发布、删除文件、修改系统权限或输出任何凭据。",
        workstream.0,
        task.instruction,
        workstream.1,
        if context.is_empty() {
            "无，独立开始。".to_string()
        } else {
            context.join("\n\n")
        },
        if conversation.is_empty() {
            "暂无人工补充。".to_string()
        } else {
            conversation
        },
    );
    Ok((prompt, workstream.1))
}

fn insert_event(db_path: &Path, event: &RunEvent) -> Result<(), String> {
    let conn = open_db(db_path)?;
    conn.execute(
        "INSERT INTO events(id, task_id, run_id, agent, kind, message, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            event.id,
            event.task_id,
            event.run_id,
            event.agent,
            event.kind,
            event.message,
            event.created_at
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn emit_event(
    app: &AppHandle,
    db_path: &Path,
    task_id: &str,
    run_id: &str,
    agent: &str,
    kind: &str,
    message: impl Into<String>,
) {
    let mut message = message.into();
    if message.len() > 12_000 {
        message.truncate(12_000);
        message.push_str("\n…内容已截断");
    }
    let event = RunEvent {
        id: Uuid::new_v4().to_string(),
        task_id: task_id.to_string(),
        run_id: run_id.to_string(),
        agent: agent.to_string(),
        kind: kind.to_string(),
        message,
        created_at: now(),
    };
    let _ = insert_event(db_path, &event);
    let _ = app.emit("run-event", event);
}

fn normalized_line(agent: &str, line: &str) -> Option<(String, String)> {
    if line.trim().is_empty() {
        return None;
    }
    let Ok(value) = serde_json::from_str::<Value>(line) else {
        return Some(("assistant.message".to_string(), line.to_string()));
    };
    match agent {
        "codex" => {
            let event_type = value.get("type").and_then(Value::as_str).unwrap_or("");
            if event_type == "thread.started" {
                return Some((
                    "progress.reasoning".to_string(),
                    "Codex 会话已建立".to_string(),
                ));
            }
            if event_type == "turn.started" {
                return Some((
                    "progress.reasoning".to_string(),
                    "Codex 开始处理".to_string(),
                ));
            }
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
            if item_type == "mcp_tool_call" {
                let tool = value
                    .pointer("/item/tool")
                    .or_else(|| value.pointer("/item/name"))
                    .and_then(Value::as_str)
                    .unwrap_or("工具");
                return Some(("progress.tool".to_string(), format!("正在调用 {tool}")));
            }
            if let Some(text) = value
                .pointer("/item/text")
                .or_else(|| value.pointer("/item/content/0/text"))
                .and_then(Value::as_str)
            {
                let kind = if item_type == "reasoning" {
                    "progress.reasoning"
                } else {
                    "assistant.message"
                };
                return Some((kind.to_string(), text.to_string()));
            }
            value
                .get("message")
                .and_then(Value::as_str)
                .map(|message| ("assistant.message".to_string(), message.to_string()))
        }
        "claude" => {
            if let Some(result) = value.get("result").and_then(Value::as_str) {
                return Some(("assistant.message".to_string(), result.to_string()));
            }
            if let Some(tool) = value
                .pointer("/message/content/0/name")
                .and_then(Value::as_str)
            {
                return Some(("progress.tool".to_string(), format!("正在调用 {tool}")));
            }
            value
                .pointer("/message/content/0/text")
                .and_then(Value::as_str)
                .map(|message| ("assistant.message".to_string(), message.to_string()))
        }
        _ => Some(("assistant.message".to_string(), line.to_string())),
    }
}

fn build_command(agent: &str, binary: &Path, prompt: &str, cwd: &str) -> Command {
    let mut command = Command::new(binary);
    command.current_dir(cwd);
    match agent {
        "codex" => {
            command
                .arg("exec")
                .arg("--json")
                .arg("--skip-git-repo-check")
                .arg("-s")
                .arg("workspace-write")
                .arg("-C")
                .arg(cwd)
                .arg(prompt);
        }
        "claude" => {
            command
                .arg("-p")
                .arg("--output-format")
                .arg("stream-json")
                .arg("--verbose")
                .arg("--permission-mode")
                .arg("acceptEdits")
                .arg(prompt);
        }
        "hermes" => {
            command.arg("-z").arg(prompt);
        }
        _ => {}
    }
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    command
}

async fn execute_run(
    app: AppHandle,
    db_path: PathBuf,
    running: Arc<Mutex<HashMap<String, u32>>>,
    task: Task,
    run_id: String,
    prompt: String,
    cwd: String,
) {
    let Some(binary) = resolve_binary(&task.agent) else {
        let message = format!("未找到 {} CLI", task.agent);
        emit_event(
            &app,
            &db_path,
            &task.id,
            &run_id,
            &task.agent,
            "run.failed",
            &message,
        );
        if let Ok(conn) = open_db(&db_path) {
            let _ = conn.execute(
                "UPDATE tasks SET status='failed', error=?1 WHERE id=?2",
                params![message, task.id],
            );
        }
        return;
    };

    let mut command = build_command(&task.agent, &binary, &prompt, &cwd);
    let child_result = command.spawn();
    let mut child = match child_result {
        Ok(child) => child,
        Err(error) => {
            let message = format!("启动失败：{error}");
            emit_event(
                &app,
                &db_path,
                &task.id,
                &run_id,
                &task.agent,
                "run.failed",
                &message,
            );
            return;
        }
    };
    if let Some(pid) = child.id() {
        running.lock().await.insert(run_id.clone(), pid);
    }
    emit_event(
        &app,
        &db_path,
        &task.id,
        &run_id,
        &task.agent,
        "run.started",
        format!("{} 已启动", task.title),
    );

    let stderr = child.stderr.take();
    let stdout = child.stdout.take();
    if let Some(stderr) = stderr {
        let app_clone = app.clone();
        let db_clone = db_path.clone();
        let task_id = task.id.clone();
        let agent = task.agent.clone();
        let run_id_clone = run_id.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                emit_event(
                    &app_clone,
                    &db_clone,
                    &task_id,
                    &run_id_clone,
                    &agent,
                    "run.stderr",
                    line,
                );
            }
        });
    }

    let mut collected = Vec::new();
    if let Some(stdout) = stdout {
        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if let Some((kind, message)) = normalized_line(&task.agent, &line) {
                if !message.trim().is_empty() {
                    if kind == "assistant.message" {
                        collected.push(message.clone());
                    }
                    emit_event(
                        &app,
                        &db_path,
                        &task.id,
                        &run_id,
                        &task.agent,
                        &kind,
                        message,
                    );
                }
            }
        }
    }

    let status = child.wait().await;
    running.lock().await.remove(&run_id);
    let current_task = open_db(&db_path).and_then(|conn| load_task(&conn, &task.id));
    let stale_or_cancelled = current_task
        .map(|current| {
            current.status == "cancelled" || current.run_id.as_deref() != Some(run_id.as_str())
        })
        .unwrap_or(false);
    if stale_or_cancelled {
        return;
    }

    match status {
        Ok(exit) if exit.success() => {
            let output = if collected.is_empty() {
                "任务已完成，但 Agent 未返回文本结果。".to_string()
            } else {
                collected.join("\n\n")
            };
            if let Ok(conn) = open_db(&db_path) {
                let _ = conn.execute(
                    "UPDATE tasks
                     SET status='completed', output=?1, error=NULL, completed_at=?2
                     WHERE id=?3",
                    params![output, now(), task.id],
                );
            }
            emit_event(
                &app,
                &db_path,
                &task.id,
                &run_id,
                &task.agent,
                "run.completed",
                "任务完成",
            );
        }
        Ok(exit) => {
            let message = format!("Agent 退出，状态码 {:?}", exit.code());
            if let Ok(conn) = open_db(&db_path) {
                let _ = conn.execute(
                    "UPDATE tasks SET status='failed', error=?1, completed_at=?2 WHERE id=?3",
                    params![message, now(), task.id],
                );
            }
            emit_event(
                &app,
                &db_path,
                &task.id,
                &run_id,
                &task.agent,
                "run.failed",
                message,
            );
        }
        Err(error) => {
            let message = format!("等待进程失败：{error}");
            if let Ok(conn) = open_db(&db_path) {
                let _ = conn.execute(
                    "UPDATE tasks SET status='failed', error=?1, completed_at=?2 WHERE id=?3",
                    params![message, now(), task.id],
                );
            }
            emit_event(
                &app,
                &db_path,
                &task.id,
                &run_id,
                &task.agent,
                "run.failed",
                message,
            );
        }
    }
}

#[tauri::command]
async fn start_task(
    task_id: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<StartRunResult, String> {
    let conn = open_db(&state.db_path)?;
    let task = load_task(&conn, &task_id)?;
    if task.status == "running" {
        return Err("任务已经在运行".to_string());
    }
    let (prompt, cwd) = build_task_packet(&conn, &task)?;
    let run_id = Uuid::new_v4().to_string();
    conn.execute(
        "UPDATE tasks
         SET status='running', run_id=?1, error=NULL, started_at=?2, completed_at=NULL
         WHERE id=?3",
        params![run_id, now(), task.id],
    )
    .map_err(|e| e.to_string())?;
    let db_path = state.db_path.clone();
    let running = state.running.clone();
    let result = StartRunResult {
        run_id: run_id.clone(),
    };
    tokio::spawn(execute_run(
        app, db_path, running, task, run_id, prompt, cwd,
    ));
    Ok(result)
}

async fn terminate_run_if_needed(
    task: &Task,
    running: &Arc<Mutex<HashMap<String, u32>>>,
) -> Result<(), String> {
    let Some(run_id) = task.run_id.as_ref() else {
        return Ok(());
    };
    let pid = running.lock().await.get(run_id).copied();
    if let Some(pid) = pid {
        let status = Command::new("kill")
            .arg("-TERM")
            .arg(pid.to_string())
            .status()
            .await
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err("介入当前任务时终止旧轮次失败".to_string());
        }
    }
    Ok(())
}

#[tauri::command]
async fn send_message(
    input: SendMessageInput,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<StartRunResult, String> {
    let content = input.content.trim();
    if content.is_empty() {
        return Err("消息不能为空".to_string());
    }
    if content.len() > 8_000 {
        return Err("单条消息不能超过 8000 个字符".to_string());
    }
    let conn = open_db(&state.db_path)?;
    let task = load_task(&conn, &input.task_id)?;
    if task.workstream_id != input.workstream_id {
        return Err("任务不属于当前工作流".to_string());
    }
    let run_id = Uuid::new_v4().to_string();
    if task.status == "running" {
        conn.execute(
            "UPDATE tasks SET status='interrupted', run_id=?1 WHERE id=?2",
            params![run_id, task.id],
        )
        .map_err(|e| e.to_string())?;
        if let Err(error) = terminate_run_if_needed(&task, &state.running).await {
            conn.execute(
                "UPDATE tasks SET status='running', run_id=?1 WHERE id=?2",
                params![task.run_id, task.id],
            )
            .map_err(|e| e.to_string())?;
            return Err(error);
        }
    }

    let user_event = RunEvent {
        id: Uuid::new_v4().to_string(),
        task_id: task.id.clone(),
        run_id: run_id.clone(),
        agent: task.agent.clone(),
        kind: "user.message".to_string(),
        message: content.to_string(),
        created_at: now(),
    };
    insert_event(&state.db_path, &user_event)?;
    let _ = app.emit("run-event", user_event);

    let (prompt, cwd) = build_task_packet(&conn, &task)?;
    conn.execute(
        "UPDATE tasks
         SET status='running', run_id=?1, output=NULL, error=NULL,
             started_at=?2, completed_at=NULL
         WHERE id=?3",
        params![run_id, now(), task.id],
    )
    .map_err(|e| e.to_string())?;

    if task.status == "running" {
        emit_event(
            &app,
            &state.db_path,
            &task.id,
            &run_id,
            &task.agent,
            "run.intervened",
            "已接收你的补充，正在携带当前上下文续跑",
        );
    }
    let db_path = state.db_path.clone();
    let running = state.running.clone();
    let result = StartRunResult {
        run_id: run_id.clone(),
    };
    tokio::spawn(execute_run(
        app, db_path, running, task, run_id, prompt, cwd,
    ));
    Ok(result)
}

#[tauri::command]
async fn cancel_run(
    task_id: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let conn = open_db(&state.db_path)?;
    let task = load_task(&conn, &task_id)?;
    let run_id = task.run_id.ok_or_else(|| "任务没有运行实例".to_string())?;
    let pid = state.running.lock().await.get(&run_id).copied();
    if let Some(pid) = pid {
        let status = Command::new("kill")
            .arg("-TERM")
            .arg(pid.to_string())
            .status()
            .await
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err("终止进程失败".to_string());
        }
    }
    conn.execute(
        "UPDATE tasks SET status='cancelled', completed_at=?1 WHERE id=?2",
        params![now(), task_id],
    )
    .map_err(|e| e.to_string())?;
    emit_event(
        &app,
        &state.db_path,
        &task_id,
        &run_id,
        &task.agent,
        "run.cancelled",
        "任务已取消",
    );
    Ok(())
}

#[tauri::command]
fn retry_task(task_id: String, state: State<'_, AppState>) -> Result<(), String> {
    let conn = open_db(&state.db_path)?;
    conn.execute(
        "UPDATE tasks
         SET status='ready', output=NULL, error=NULL, run_id=NULL,
             started_at=NULL, completed_at=NULL
         WHERE id=?1 AND status IN ('failed','cancelled','completed')",
        [task_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let db_path = data_dir.join("agenthub-v1.sqlite3");
            init_db(&db_path).map_err(std::io::Error::other)?;
            app.manage(AppState {
                db_path,
                running: Arc::new(Mutex::new(HashMap::new())),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_dashboard,
            copy_text,
            create_workstream,
            start_task,
            send_message,
            cancel_run,
            retry_task
        ])
        .run(tauri::generate_context!())
        .expect("AgentHub Desktop failed to start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn task_template_forms_expected_dependency_graph() {
        let tasks = task_template("测试目标");
        assert_eq!(tasks.len(), 4);
        assert_eq!(tasks[0].0, "codex");
        assert_eq!(tasks[1].0, "hermes");
        assert_eq!(tasks[2].0, "claude");
        assert_eq!(tasks[2].3, vec![0, 1]);
        assert_eq!(tasks[3].0, "codex");
        assert_eq!(tasks[3].3, vec![2]);
    }

    #[test]
    fn initializes_sqlite_schema() {
        let path = std::env::temp_dir().join(format!("agenthub-{}.sqlite3", Uuid::new_v4()));
        init_db(&path).expect("schema should initialize");
        let conn = open_db(&path).expect("db should open");
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master
                 WHERE type='table' AND name IN ('workstreams','tasks','events')",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(count, 3);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn extracts_codex_agent_message() {
        let line = r#"{"type":"item.completed","item":{"type":"agent_message","text":"完成了"}}"#;
        assert_eq!(
            normalized_line("codex", line),
            Some(("assistant.message".to_string(), "完成了".to_string()))
        );
    }

    #[test]
    fn creates_persisted_four_stage_workstream() {
        let path = std::env::temp_dir().join(format!("agenthub-{}.sqlite3", Uuid::new_v4()));
        let workspace = std::env::temp_dir().join(format!("agenthub-workspace-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&workspace).expect("workspace should initialize");
        init_db(&path).expect("schema should initialize");
        let workstream = create_workstream_in_db_with_home(
            &path,
            CreateWorkstreamInput {
                objective: "完成一个真实的协作任务".to_string(),
                cwd: Some("~".to_string()),
            },
            &workspace,
        )
        .expect("workstream should be created");
        let conn = open_db(&path).expect("db should open");
        let tasks = read_tasks(&conn, Some(&workstream.id)).expect("tasks should load");
        assert_eq!(tasks.len(), 4);
        assert_eq!(tasks[0].agent, "codex");
        assert_eq!(tasks[1].agent, "hermes");
        assert_eq!(tasks[2].dependencies.len(), 2);
        assert_eq!(tasks[3].agent, "codex");
        let _ = std::fs::remove_file(path);
        let _ = std::fs::remove_dir_all(workspace);
    }

    #[test]
    fn injects_user_guidance_into_task_packet() {
        let path = std::env::temp_dir().join(format!("agenthub-{}.sqlite3", Uuid::new_v4()));
        let workspace = std::env::temp_dir().join(format!("agenthub-workspace-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&workspace).expect("workspace should initialize");
        init_db(&path).expect("schema should initialize");
        let workstream = create_workstream_in_db_with_home(
            &path,
            CreateWorkstreamInput {
                objective: "设计交互工作台".to_string(),
                cwd: Some("~".to_string()),
            },
            &workspace,
        )
        .expect("workstream should be created");
        let conn = open_db(&path).expect("db should open");
        let task = read_tasks(&conn, Some(&workstream.id))
            .expect("tasks should load")
            .remove(0);
        insert_event(
            &path,
            &RunEvent {
                id: Uuid::new_v4().to_string(),
                task_id: task.id.clone(),
                run_id: Uuid::new_v4().to_string(),
                agent: task.agent.clone(),
                kind: "user.message".to_string(),
                message: "把实时对话放在中间".to_string(),
                created_at: now(),
            },
        )
        .expect("user event should persist");
        let (packet, _) = build_task_packet(&conn, &task).expect("packet should build");
        assert!(packet.contains("大象"));
        assert!(packet.contains("把实时对话放在中间"));
        let _ = std::fs::remove_file(path);
        let _ = std::fs::remove_dir_all(workspace);
    }

    #[test]
    fn rejects_workspace_outside_current_home() {
        let home = std::env::temp_dir().join(format!("agenthub-home-{}", Uuid::new_v4()));
        let outside = std::env::temp_dir().join(format!("agenthub-outside-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&home).expect("home should initialize");
        std::fs::create_dir_all(&outside).expect("outside workspace should initialize");

        let result =
            validate_workspace_with_home(Some(outside.to_string_lossy().to_string()), &home);

        assert!(result.is_err());
        let _ = std::fs::remove_dir_all(home);
        let _ = std::fs::remove_dir_all(outside);
    }
}
