use crate::connectors::ConnectorRecord;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RouteStage {
    pub connector_id: String,
    pub title: String,
    pub instruction: String,
    pub dependencies: Vec<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutePreviewInput {
    pub objective: String,
    pub mode: String,
    #[serde(default)]
    pub selected_connector_ids: Vec<String>,
    #[serde(default)]
    pub high_risk: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutePlan {
    pub mode: String,
    pub reason: String,
    pub stages: Vec<RouteStage>,
}

fn has_capability(connector: &ConnectorRecord, capability: &str) -> bool {
    connector.capabilities.iter().any(|item| item == capability)
}

fn choose<'a>(
    connectors: &'a [&ConnectorRecord],
    capability: &str,
    preferred: &[&str],
) -> Option<&'a ConnectorRecord> {
    preferred
        .iter()
        .find_map(|id| connectors.iter().find(|item| item.id == *id).copied())
        .or_else(|| {
            connectors
                .iter()
                .find(|item| has_capability(item, capability))
                .copied()
        })
        .or_else(|| connectors.first().copied())
}

pub fn build_plan(
    input: &RoutePreviewInput,
    available: &[ConnectorRecord],
) -> Result<RoutePlan, String> {
    if input.objective.trim().len() < 4 {
        return Err("任务目标至少需要 4 个字符".to_string());
    }
    if !matches!(input.mode.as_str(), "auto" | "single" | "multi") {
        return Err("协作模式必须是 auto、single 或 multi".to_string());
    }
    let selected: HashSet<&str> = input
        .selected_connector_ids
        .iter()
        .map(String::as_str)
        .collect();
    let pool: Vec<&ConnectorRecord> = available
        .iter()
        .filter(|item| item.enabled)
        .filter(|item| selected.is_empty() || selected.contains(item.id.as_str()))
        .collect();
    if pool.is_empty() {
        return Err("至少需要启用并选择一个连接器".to_string());
    }
    if input.mode == "single" || pool.len() == 1 {
        let connector = pool[0];
        return Ok(RoutePlan {
            mode: "single".to_string(),
            reason: format!(
                "单 Agent 独立完成：由 {} 承担规划、执行与自检；适合边界明确、共享状态较少的任务。",
                connector.name
            ),
            stages: vec![RouteStage {
                connector_id: connector.id.clone(),
                title: "独立完成并自检".to_string(),
                instruction: format!(
                    "独立完成目标「{}」。先列出判断和步骤，再执行、验证并明确未验证项。",
                    input.objective.trim()
                ),
                dependencies: vec![],
            }],
        });
    }

    let objective = input.objective.to_lowercase();
    let needs_knowledge = [
        "资料", "调研", "事实", "obsidian", "知识", "报告", "文章", "research",
    ]
    .iter()
    .any(|keyword| objective.contains(keyword));
    let implicit_risk = [
        "发布", "删除", "迁移", "配置", "支付", "凭据", "权限", "生产", "release",
    ]
    .iter()
    .any(|keyword| objective.contains(keyword));
    let planner = choose(&pool, "planning", &["codex", "kimi-api", "zhipu-api"])
        .ok_or_else(|| "找不到规划连接器".to_string())?;
    let executor = choose(
        &pool,
        "execution",
        &["claude", "openclaw", "codex", "cc-switch"],
    )
    .ok_or_else(|| "找不到执行连接器".to_string())?;
    let knowledge = choose(&pool, "knowledge", &["hermes"]);
    let reviewer = choose(&pool, "review", &["codex", "kimi-api", "zhipu-api"]);

    let mut stages = vec![RouteStage {
        connector_id: planner.id.clone(),
        title: "定义结构与验收标准".to_string(),
        instruction: format!(
            "围绕目标「{}」确定边界、执行结构、风险和可复现验收标准。",
            input.objective.trim()
        ),
        dependencies: vec![],
    }];
    let mut execution_dependencies = vec![0];
    if needs_knowledge {
        if let Some(connector) = knowledge.filter(|item| item.id != planner.id) {
            stages.push(RouteStage {
                connector_id: connector.id.clone(),
                title: "整理事实与现有资产".to_string(),
                instruction: format!(
                    "围绕目标「{}」核对 Obsidian 和工作目录，区分事实、推断与待验证项。",
                    input.objective.trim()
                ),
                dependencies: vec![],
            });
            execution_dependencies.push(stages.len() - 1);
        }
    }
    stages.push(RouteStage {
        connector_id: executor.id.clone(),
        title: "完成主体执行".to_string(),
        instruction: format!(
            "依据前序结构与事实完成目标「{}」，持续报告进度并提供产物和验证证据。",
            input.objective.trim()
        ),
        dependencies: execution_dependencies,
    });
    let execution_index = stages.len() - 1;
    if input.high_risk || implicit_risk || input.mode == "multi" {
        if let Some(connector) = reviewer {
            stages.push(RouteStage {
                connector_id: connector.id.clone(),
                title: "独立终审与收口".to_string(),
                instruction: format!(
                    "独立复核目标「{}」的产物、事实边界、风险和验收证据，给出通过、退回或阻塞结论。",
                    input.objective.trim()
                ),
                dependencies: vec![execution_index],
            });
        }
    }
    let connector_names = stages
        .iter()
        .filter_map(|stage| {
            available
                .iter()
                .find(|item| item.id == stage.connector_id)
                .map(|item| item.name.as_str())
        })
        .collect::<Vec<_>>()
        .join(" → ");
    Ok(RoutePlan {
        mode: input.mode.clone(),
        reason: format!(
            "{}；路由链路：{}。{}",
            if needs_knowledge {
                "任务包含资料/事实要求，增加知识核对"
            } else {
                "任务以结构与执行为主"
            },
            connector_names,
            if input.high_risk || implicit_risk {
                "检测到高风险动作，强制增加独立终审"
            } else {
                "当前风险未触发强制终审"
            }
        ),
        stages,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn connector(id: &str, capabilities: &[&str]) -> ConnectorRecord {
        ConnectorRecord {
            id: id.to_string(),
            name: id.to_string(),
            provider: id.to_string(),
            transport: "cli".to_string(),
            role: String::new(),
            color: String::new(),
            enabled: true,
            command: Some(id.to_string()),
            args_template: vec![],
            endpoint: None,
            model: None,
            credential_ref: None,
            capabilities: capabilities.iter().map(|item| item.to_string()).collect(),
            builtin: true,
        }
    }

    #[test]
    fn single_mode_has_one_stage() {
        let connectors = vec![connector("codex", &["planning", "execution", "review"])];
        let plan = build_plan(
            &RoutePreviewInput {
                objective: "完成一个任务".to_string(),
                mode: "single".to_string(),
                selected_connector_ids: vec!["codex".to_string()],
                high_risk: false,
            },
            &connectors,
        )
        .unwrap();
        assert_eq!(plan.stages.len(), 1);
    }

    #[test]
    fn research_and_risk_builds_full_dag() {
        let connectors = vec![
            connector("codex", &["planning", "review"]),
            connector("hermes", &["knowledge"]),
            connector("claude", &["execution"]),
        ];
        let plan = build_plan(
            &RoutePreviewInput {
                objective: "调研资料并迁移配置".to_string(),
                mode: "auto".to_string(),
                selected_connector_ids: vec![],
                high_risk: false,
            },
            &connectors,
        )
        .unwrap();
        assert_eq!(plan.stages.len(), 4);
        assert_eq!(plan.stages[2].dependencies, vec![0, 1]);
        assert_eq!(plan.stages[3].dependencies, vec![2]);
    }
}
