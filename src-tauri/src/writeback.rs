use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::{
    fs::OpenOptions,
    io::Write,
    path::{Component, Path, PathBuf},
};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WritebackProposal {
    pub id: String,
    pub workstream_id: String,
    pub task_id: String,
    pub target_path: String,
    pub mode: String,
    pub evidence_status: String,
    pub content: String,
    pub existing_content: Option<String>,
    pub status: String,
    pub created_at: String,
    pub applied_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateWritebackInput {
    pub task_id: String,
    pub target_path: String,
    pub mode: String,
    pub evidence_status: String,
    pub content: Option<String>,
}

pub fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS writeback_proposals (
          id TEXT PRIMARY KEY,
          workstream_id TEXT NOT NULL REFERENCES workstreams(id) ON DELETE CASCADE,
          task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
          target_path TEXT NOT NULL,
          mode TEXT NOT NULL,
          evidence_status TEXT NOT NULL,
          content TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TEXT NOT NULL,
          applied_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_writeback_workstream
          ON writeback_proposals(workstream_id, created_at);
        "#,
    )
    .map_err(|e| e.to_string())
}

fn row_to_proposal(row: &rusqlite::Row<'_>, root: &Path) -> rusqlite::Result<WritebackProposal> {
    let target_path: String = row.get(3)?;
    let existing_content = safe_target(root, &target_path)
        .ok()
        .filter(|path| path.is_file())
        .and_then(|path| std::fs::read_to_string(path).ok());
    Ok(WritebackProposal {
        id: row.get(0)?,
        workstream_id: row.get(1)?,
        task_id: row.get(2)?,
        target_path,
        mode: row.get(4)?,
        evidence_status: row.get(5)?,
        content: row.get(6)?,
        status: row.get(7)?,
        created_at: row.get(8)?,
        applied_at: row.get(9)?,
        existing_content,
    })
}

pub fn read_all(conn: &Connection, root: &Path) -> Result<Vec<WritebackProposal>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id,workstream_id,task_id,target_path,mode,evidence_status,content,
                    status,created_at,applied_at
             FROM writeback_proposals ORDER BY rowid DESC LIMIT 100",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| row_to_proposal(row, root))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

pub fn create(
    conn: &Connection,
    root: &Path,
    input: CreateWritebackInput,
) -> Result<WritebackProposal, String> {
    if !matches!(input.mode.as_str(), "create" | "append") {
        return Err("写回方式必须是 create 或 append".to_string());
    }
    if !matches!(
        input.evidence_status.as_str(),
        "fact" | "inference" | "unverified"
    ) {
        return Err("证据状态必须是 fact、inference 或 unverified".to_string());
    }
    let _ = safe_target(root, &input.target_path)?;
    let task: (String, String, String, Option<String>) = conn
        .query_row(
            "SELECT workstream_id,title,instruction,output FROM tasks WHERE id=?1",
            [&input.task_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "任务不存在".to_string())?;
    let content = input.content.unwrap_or_else(|| {
        format!(
            "# {}\n\n- 写回时间：{}\n- 证据状态：{}\n- 来源任务：{}\n\n## 任务说明\n\n{}\n\n## 结果\n\n{}\n",
            task.1,
            Utc::now().to_rfc3339(),
            input.evidence_status,
            input.task_id,
            task.2,
            task.3.unwrap_or_else(|| "当前任务没有文本产物。".to_string())
        )
    });
    let proposal = WritebackProposal {
        id: Uuid::new_v4().to_string(),
        workstream_id: task.0,
        task_id: input.task_id,
        target_path: input.target_path,
        mode: input.mode,
        evidence_status: input.evidence_status,
        content,
        existing_content: None,
        status: "pending".to_string(),
        created_at: Utc::now().to_rfc3339(),
        applied_at: None,
    };
    conn.execute(
        "INSERT INTO writeback_proposals(
           id,workstream_id,task_id,target_path,mode,evidence_status,content,status,created_at
         ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
        params![
            proposal.id,
            proposal.workstream_id,
            proposal.task_id,
            proposal.target_path,
            proposal.mode,
            proposal.evidence_status,
            proposal.content,
            proposal.status,
            proposal.created_at,
        ],
    )
    .map_err(|e| e.to_string())?;
    let mut stored = proposal;
    stored.existing_content = safe_target(root, &stored.target_path)
        .ok()
        .filter(|path| path.is_file())
        .and_then(|path| std::fs::read_to_string(path).ok());
    Ok(stored)
}

pub fn apply(conn: &Connection, root: &Path, id: &str) -> Result<String, String> {
    let proposal = read_all(conn, root)?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or_else(|| "写回提案不存在".to_string())?;
    if proposal.status != "pending" {
        return Err("该写回提案已经处理".to_string());
    }
    let target = safe_target(root, &proposal.target_path)?;
    if proposal.mode == "create" && target.exists() {
        return Err("目标文件已存在；请选择 append 或更换路径".to_string());
    }
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut options = OpenOptions::new();
    options.create(true).write(true);
    if proposal.mode == "append" {
        options.append(true);
    } else {
        options.create_new(true);
    }
    let mut file = options.open(&target).map_err(|e| e.to_string())?;
    if proposal.mode == "append" && target.metadata().map(|m| m.len() > 0).unwrap_or(false) {
        file.write_all(b"\n\n---\n\n").map_err(|e| e.to_string())?;
    }
    file.write_all(proposal.content.as_bytes())
        .map_err(|e| e.to_string())?;
    let applied_at = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE writeback_proposals SET status='applied',applied_at=?1 WHERE id=?2",
        params![applied_at, id],
    )
    .map_err(|e| e.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

pub fn reject(conn: &Connection, id: &str) -> Result<(), String> {
    conn.execute(
        "UPDATE writeback_proposals SET status='rejected' WHERE id=?1 AND status='pending'",
        [id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn safe_target(root: &Path, relative: &str) -> Result<PathBuf, String> {
    if relative.trim().is_empty() {
        return Err("目标路径不能为空".to_string());
    }
    let candidate = Path::new(relative);
    if candidate.is_absolute()
        || candidate
            .components()
            .any(|component| matches!(component, Component::ParentDir | Component::RootDir))
    {
        return Err("写回路径必须是 Obsidian 根目录内的相对路径".to_string());
    }
    let canonical_root = root
        .canonicalize()
        .map_err(|_| "Obsidian 根目录不存在".to_string())?;
    let target = canonical_root.join(candidate);
    if !target.starts_with(&canonical_root) {
        return Err("写回路径越过 Obsidian 根目录".to_string());
    }
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_parent_traversal() {
        let root = std::env::temp_dir();
        assert!(safe_target(&root, "../secret.md").is_err());
    }
}
