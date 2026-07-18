import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  AgentId,
  AgentProbe,
  Dashboard,
  RunEvent,
  Task,
  Workstream,
} from "./types";
import "./App.css";

const DEFAULT_CWD = "/Users/dx/Hermes-agent";

const agentMeta: Record<
  AgentId,
  { glyph: string; short: string; description: string }
> = {
  codex: {
    glyph: "C",
    short: "中枢",
    description: "设计、拆解、路由与最终验收",
  },
  hermes: {
    glyph: "H",
    short: "资料",
    description: "事实检索、知识沉淀与自动化",
  },
  claude: {
    glyph: "A",
    short: "执行",
    description: "长文、代码与主体生产",
  },
};

const demoAgents: AgentProbe[] = [
  {
    id: "codex",
    name: "Codex",
    role: "中枢 · 规划与验收",
    color: "#ff9f43",
    online: true,
    version: "codex-cli · 已连接",
  },
  {
    id: "hermes",
    name: "Hermes",
    role: "资料 · 沉淀与自动化",
    color: "#35d0a0",
    online: true,
    version: "Hermes Agent · 已连接",
  },
  {
    id: "claude",
    name: "Claude Code",
    role: "执行 · 长文与代码",
    color: "#b395ff",
    online: true,
    version: "Claude Code · 已连接",
  },
];

const emptyDashboard: Dashboard = {
  agents: demoAgents,
  workstreams: [],
  tasks: [],
  events: [],
};

function isTauriRuntime() {
  return "__TAURI_INTERNALS__" in window;
}

function formatTime(value?: string) {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return "—";
  }
}

function shortPath(path: string) {
  return path.replace("/Users/dx/", "~/");
}

function statusLabel(status: Task["status"]) {
  return (
    {
      ready: "待执行",
      running: "执行中",
      completed: "已完成",
      failed: "失败",
      cancelled: "已取消",
    } as const
  )[status];
}

function Icon({
  name,
  size = 18,
}: {
  name:
    | "plus"
    | "refresh"
    | "play"
    | "stop"
    | "retry"
    | "folder"
    | "spark"
    | "activity"
    | "check"
    | "arrow"
    | "close";
  size?: number;
}) {
  const paths: Record<string, React.ReactNode> = {
    plus: (
      <>
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 4v5h5" />
        <path d="M4 13a8.1 8.1 0 0 0 15.5 2M20 20v-5h-5" />
      </>
    ),
    play: <path d="m8 5 11 7-11 7Z" />,
    stop: <rect width="12" height="12" x="6" y="6" rx="2" />,
    retry: (
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <path d="M3 3v5h5" />
      </>
    ),
    folder: (
      <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5Z" />
    ),
    spark: (
      <>
        <path d="m12 3-1.5 4.5L6 9l4.5 1.5L12 15l1.5-4.5L18 9l-4.5-1.5Z" />
        <path d="m5 16-.7 2.3L2 19l2.3.7L5 22l.7-2.3L8 19l-2.3-.7Z" />
      </>
    ),
    activity: (
      <>
        <path d="M3 12h4l2-7 4 14 2-7h6" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    arrow: (
      <>
        <path d="M5 12h14" />
        <path d="m14 7 5 5-5 5" />
      </>
    ),
    close: (
      <>
        <path d="M6 6l12 12" />
        <path d="M18 6 6 18" />
      </>
    ),
  };
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

function AgentMark({ agent, small = false }: { agent: AgentId; small?: boolean }) {
  return (
    <span className={`agent-mark agent-${agent} ${small ? "is-small" : ""}`}>
      {agentMeta[agent].glyph}
    </span>
  );
}

function App() {
  const [dashboard, setDashboard] = useState<Dashboard>(emptyDashboard);
  const [selectedId, setSelectedId] = useState<string>();
  const [objective, setObjective] = useState("");
  const [cwd, setCwd] = useState(DEFAULT_CWD);
  const [composerOpen, setComposerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyTask, setBusyTask] = useState<string>();
  const [detailTask, setDetailTask] = useState<Task>();
  const [error, setError] = useState<string>();

  const refresh = useCallback(async () => {
    if (!isTauriRuntime()) {
      setDashboard(emptyDashboard);
      setLoading(false);
      return;
    }
    try {
      const next = await invoke<Dashboard>("get_dashboard");
      setDashboard(next);
      setSelectedId((current) => current ?? next.workstreams[0]?.id);
      setError(undefined);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    if (!isTauriRuntime()) return;
    let dispose: (() => void) | undefined;
    listen<RunEvent>("run-event", () => refresh()).then((unlisten) => {
      dispose = unlisten;
    });
    return () => dispose?.();
  }, [refresh]);

  useEffect(() => {
    if (
      selectedId &&
      !dashboard.workstreams.some((item) => item.id === selectedId)
    ) {
      setSelectedId(dashboard.workstreams[0]?.id);
    }
  }, [dashboard.workstreams, selectedId]);

  const selected = dashboard.workstreams.find((item) => item.id === selectedId);
  const tasks = useMemo(
    () =>
      dashboard.tasks
        .filter((task) => task.workstreamId === selectedId)
        .sort((a, b) => a.position - b.position),
    [dashboard.tasks, selectedId],
  );
  const taskMap = useMemo(
    () => new Map(tasks.map((task) => [task.id, task])),
    [tasks],
  );
  const events = useMemo(
    () =>
      dashboard.events
        .filter((event) => taskMap.has(event.taskId))
        .slice(0, 24),
    [dashboard.events, taskMap],
  );

  const progress = tasks.length
    ? Math.round(
        (tasks.filter((task) => task.status === "completed").length /
          tasks.length) *
          100,
      )
    : 0;

  async function createWorkstream(event: React.FormEvent) {
    event.preventDefault();
    if (!objective.trim()) return;
    if (!isTauriRuntime()) {
      setError("浏览器预览模式不能创建任务，请在 AgentHub 桌面应用中操作。");
      return;
    }
    setLoading(true);
    try {
      const workstream = await invoke<Workstream>("create_workstream", {
        input: { objective, cwd },
      });
      setObjective("");
      setComposerOpen(false);
      setSelectedId(workstream.id);
      await refresh();
    } catch (reason) {
      setError(String(reason));
      setLoading(false);
    }
  }

  function dependenciesReady(task: Task) {
    return task.dependencies.every(
      (dependency) => taskMap.get(dependency)?.status === "completed",
    );
  }

  async function runTask(task: Task) {
    if (!isTauriRuntime()) return;
    setBusyTask(task.id);
    try {
      await invoke("start_task", { taskId: task.id });
      await refresh();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusyTask(undefined);
    }
  }

  async function cancelTask(task: Task) {
    if (!isTauriRuntime()) return;
    setBusyTask(task.id);
    try {
      await invoke("cancel_run", { taskId: task.id });
      await refresh();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusyTask(undefined);
    }
  }

  async function retryTask(task: Task) {
    if (!isTauriRuntime()) return;
    setBusyTask(task.id);
    try {
      await invoke("retry_task", { taskId: task.id });
      await refresh();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusyTask(undefined);
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-seal">象</div>
          <div>
            <strong>象枢</strong>
            <span>AGENTHUB 1.0</span>
          </div>
        </div>

        <button className="new-task-button" onClick={() => setComposerOpen(true)}>
          <Icon name="plus" />
          新建协作任务
        </button>

        <div className="section-label">
          <span>工作流</span>
          <span>{dashboard.workstreams.length}</span>
        </div>
        <nav className="workstream-list">
          {dashboard.workstreams.length === 0 ? (
            <div className="sidebar-empty">
              <span>还没有任务</span>
              <small>从一个真实目标开始</small>
            </div>
          ) : (
            dashboard.workstreams.map((item) => {
              const itemTasks = dashboard.tasks.filter(
                (task) => task.workstreamId === item.id,
              );
              const done = itemTasks.filter(
                (task) => task.status === "completed",
              ).length;
              const running = itemTasks.some(
                (task) => task.status === "running",
              );
              return (
                <button
                  key={item.id}
                  className={`workstream-item ${
                    selectedId === item.id ? "is-active" : ""
                  }`}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span
                    className={`workstream-state ${running ? "is-running" : ""}`}
                  />
                  <span className="workstream-copy">
                    <strong>{item.objective}</strong>
                    <small>
                      {done}/{itemTasks.length} 完成 · {formatTime(item.createdAt)}
                    </small>
                  </span>
                </button>
              );
            })
          )}
        </nav>

        <div className="brain-card">
          <div className="brain-card-head">
            <Icon name="spark" />
            <strong>Obsidian 大脑</strong>
          </div>
          <p>长期事实源保持连接，运行日志只留在本地 SQLite。</p>
          <span>
            <i />
            {shortPath(DEFAULT_CWD)}
          </span>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div className="crumbs">
            <span>控制台</span>
            <b>/</b>
            <strong>{selected ? "协作任务" : "总览"}</strong>
          </div>
          <div className="topbar-actions">
            {!isTauriRuntime() && <span className="preview-pill">界面预览</span>}
            <button
              className="icon-button"
              aria-label="刷新"
              onClick={refresh}
            >
              <Icon name="refresh" />
            </button>
            <div className="user-badge">大象</div>
          </div>
        </header>

        <section className="content">
          {error && (
            <div className="error-banner">
              <span>{error}</span>
              <button onClick={() => setError(undefined)}>
                <Icon name="close" size={16} />
              </button>
            </div>
          )}

          {!selected ? (
            <div className="welcome-panel">
              <div className="welcome-orbit">
                <span className="orbit orbit-one" />
                <span className="orbit orbit-two" />
                <div className="welcome-core">象</div>
                <AgentMark agent="codex" small />
                <AgentMark agent="hermes" small />
                <AgentMark agent="claude" small />
              </div>
              <p className="eyebrow">ONE PERSON · THREE AGENTS</p>
              <h1>
                一个目标，
                <br />
                三个 Agent 协同完成。
              </h1>
              <p className="welcome-description">
                Codex 负责设计与验收，Hermes 整理事实与资产，
                <br />
                Claude Code 完成主体执行。交接由系统自动完成。
              </p>
              <button
                className="primary-action"
                onClick={() => setComposerOpen(true)}
              >
                <Icon name="spark" />
                创建第一个协作任务
                <Icon name="arrow" />
              </button>
              <div className="welcome-promises">
                <span>
                  <Icon name="check" size={15} /> 本地优先
                </span>
                <span>
                  <Icon name="check" size={15} /> 显式启动
                </span>
                <span>
                  <Icon name="check" size={15} /> 结果可追溯
                </span>
              </div>
            </div>
          ) : (
            <>
              <div className="workstream-header">
                <div>
                  <p className="eyebrow">CURRENT WORKSTREAM</p>
                  <h1>{selected.objective}</h1>
                  <div className="workspace-path">
                    <Icon name="folder" size={15} />
                    {shortPath(selected.cwd)}
                  </div>
                </div>
                <div className="progress-ring" style={{ "--p": progress } as React.CSSProperties}>
                  <div>
                    <strong>{progress}%</strong>
                    <span>总进度</span>
                  </div>
                </div>
              </div>

              <section className="flow-section">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">ORCHESTRATION FLOW</p>
                    <h2>协作任务流</h2>
                  </div>
                  <span className="safe-pill">手动启动 · 不自动消耗 Token</span>
                </div>

                <div className="task-flow">
                  {tasks.map((task, index) => {
                    const ready = dependenciesReady(task);
                    const canRun =
                      ready &&
                      ["ready", "failed", "cancelled"].includes(task.status);
                    return (
                      <div className="task-step-wrap" key={task.id}>
                        <article
                          className={`task-card status-${task.status}`}
                          onClick={() => setDetailTask(task)}
                        >
                          <div className="task-card-top">
                            <span className="step-number">
                              {String(index + 1).padStart(2, "0")}
                            </span>
                            <span className={`status-chip status-${task.status}`}>
                              {task.status === "running" && <i />}
                              {statusLabel(task.status)}
                            </span>
                          </div>
                          <div className="task-agent">
                            <AgentMark agent={task.agent} small />
                            <span>
                              <strong>
                                {
                                  dashboard.agents.find(
                                    (agent) => agent.id === task.agent,
                                  )?.name
                                }
                              </strong>
                              <small>{agentMeta[task.agent].short}</small>
                            </span>
                          </div>
                          <h3>{task.title}</h3>
                          <p>{task.instruction}</p>

                          <div className="task-card-footer">
                            {task.status === "running" ? (
                              <button
                                className="task-action danger"
                                disabled={busyTask === task.id}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  cancelTask(task);
                                }}
                              >
                                <Icon name="stop" size={15} />
                                停止
                              </button>
                            ) : task.status === "completed" ? (
                              <>
                                <button
                                  className="task-action ghost"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setDetailTask(task);
                                  }}
                                >
                                  查看结果
                                </button>
                                <button
                                  className="tiny-icon"
                                  title="重新执行"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    retryTask(task);
                                  }}
                                >
                                  <Icon name="retry" size={15} />
                                </button>
                              </>
                            ) : (
                              <button
                                className="task-action"
                                disabled={!canRun || busyTask === task.id}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  runTask(task);
                                }}
                              >
                                <Icon name="play" size={14} />
                                {ready ? "启动任务" : "等待前置"}
                              </button>
                            )}
                            <span className="task-time">
                              {formatTime(task.completedAt ?? task.startedAt)}
                            </span>
                          </div>
                        </article>
                        {index < tasks.length - 1 && (
                          <div className="flow-connector">
                            <span />
                            <Icon name="arrow" size={15} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="activity-section">
                <div className="section-heading compact">
                  <div>
                    <p className="eyebrow">LIVE ACTIVITY</p>
                    <h2>执行动态</h2>
                  </div>
                  <button className="text-button" onClick={refresh}>
                    刷新记录
                  </button>
                </div>
                {events.length ? (
                  <div className="event-list">
                    {events.map((event) => (
                      <div className="event-row" key={event.id}>
                        <AgentMark agent={event.agent} small />
                        <div className="event-copy">
                          <div>
                            <strong>{agentMeta[event.agent].short}</strong>
                            <span>{event.kind}</span>
                          </div>
                          <p>{event.message}</p>
                        </div>
                        <time>{formatTime(event.createdAt)}</time>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="activity-empty">
                    <Icon name="activity" />
                    <span>启动一个就绪任务后，执行动态会显示在这里。</span>
                  </div>
                )}
              </section>
            </>
          )}
        </section>
      </main>

      <aside className="agent-panel">
        <div className="agent-panel-head">
          <div>
            <p className="eyebrow">AGENT LANES</p>
            <h2>协作成员</h2>
          </div>
          <span className="online-count">
            {dashboard.agents.filter((agent) => agent.online).length}/3 在线
          </span>
        </div>

        <div className="agent-stack">
          {dashboard.agents.map((agent) => {
            const activeTask = tasks.find(
              (task) => task.agent === agent.id && task.status === "running",
            );
            const completedCount = tasks.filter(
              (task) => task.agent === agent.id && task.status === "completed",
            ).length;
            return (
              <article
                key={agent.id}
                className={`agent-card ${activeTask ? "is-active" : ""}`}
              >
                <div className="agent-card-head">
                  <AgentMark agent={agent.id} />
                  <div className="agent-identity">
                    <strong>{agent.name}</strong>
                    <span>{agent.role}</span>
                  </div>
                  <i className={agent.online ? "online" : "offline"} />
                </div>
                <p>{agentMeta[agent.id].description}</p>
                <div className="agent-now">
                  <span>{activeTask ? "正在执行" : "当前状态"}</span>
                  <strong>{activeTask?.title ?? (agent.online ? "待命" : "离线")}</strong>
                </div>
                <div className="agent-card-foot">
                  <span>{completedCount} 项完成</span>
                  <small title={agent.version}>{agent.version}</small>
                </div>
              </article>
            );
          })}
        </div>

        <div className="system-note">
          <Icon name="activity" />
          <div>
            <strong>运行策略</strong>
            <p>任务默认逐项启动。外部发送、发布和删除不会自动执行。</p>
          </div>
        </div>
      </aside>

      {composerOpen && (
        <div className="modal-layer" onMouseDown={() => setComposerOpen(false)}>
          <form
            className="composer-modal"
            onSubmit={createWorkstream}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => setComposerOpen(false)}
            >
              <Icon name="close" />
            </button>
            <p className="eyebrow">NEW WORKSTREAM</p>
            <h2>你想让三个 Agent 完成什么？</h2>
            <p className="modal-description">
              我会自动生成 Codex 设计、Hermes 资料、Claude 执行和 Codex
              终审四个阶段。
            </p>
            <label>
              <span>任务目标</span>
              <textarea
                autoFocus
                value={objective}
                onChange={(event) => setObjective(event.target.value)}
                placeholder="例如：把最近收集的资料整理成一篇可发布的公众号文章，并完成事实审校……"
                rows={5}
              />
            </label>
            <label>
              <span>工作目录</span>
              <div className="path-input">
                <Icon name="folder" size={17} />
                <input
                  value={cwd}
                  onChange={(event) => setCwd(event.target.value)}
                />
              </div>
            </label>
            <div className="composer-preview">
              {(["codex", "hermes", "claude", "codex"] as AgentId[]).map(
                (agent, index) => (
                  <div key={`${agent}-${index}`}>
                    <AgentMark agent={agent} small />
                    {index < 3 && <span />}
                  </div>
                ),
              )}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-action"
                onClick={() => setComposerOpen(false)}
              >
                取消
              </button>
              <button
                type="submit"
                className="primary-action"
                disabled={loading || objective.trim().length < 4}
              >
                <Icon name="spark" />
                生成协作任务流
              </button>
            </div>
          </form>
        </div>
      )}

      {detailTask && (
        <div className="drawer-layer" onMouseDown={() => setDetailTask(undefined)}>
          <aside
            className="result-drawer"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setDetailTask(undefined)}
            >
              <Icon name="close" />
            </button>
            <div className="drawer-agent">
              <AgentMark agent={detailTask.agent} />
              <div>
                <span>{agentMeta[detailTask.agent].short}</span>
                <strong>{detailTask.title}</strong>
              </div>
            </div>
            <span className={`status-chip status-${detailTask.status}`}>
              {statusLabel(detailTask.status)}
            </span>
            <section>
              <p className="eyebrow">TASK BRIEF</p>
              <p className="drawer-brief">{detailTask.instruction}</p>
            </section>
            <section>
              <p className="eyebrow">RESULT</p>
              <pre>
                {detailTask.output ??
                  detailTask.error ??
                  "任务尚未产生结果。启动后，结构化输出会保存在这里，并自动成为后继 Agent 的上下文。"}
              </pre>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}

export default App;
