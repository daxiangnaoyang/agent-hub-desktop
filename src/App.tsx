import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  AgentId,
  AgentProbe,
  Dashboard,
  RunEvent,
  SendMessageInput,
  Task,
  Workstream,
} from "./types";
import "./App.css";

const DEFAULT_CWD = "~/Hermes-agent";

const agentMeta: Record<
  AgentId,
  { glyph: string; short: string; description: string }
> = {
  codex: {
    glyph: "C",
    short: "中枢",
    description: "设计、路由与最终验收",
  },
  hermes: {
    glyph: "H",
    short: "资料",
    description: "事实、资产与知识沉淀",
  },
  claude: {
    glyph: "A",
    short: "执行",
    description: "代码、长文与主体生产",
  },
};

const demoAgents: AgentProbe[] = [
  {
    id: "codex",
    name: "Codex",
    role: "中枢 · 规划与验收",
    color: "#ff8a3d",
    online: true,
    version: "codex-cli · 已连接",
  },
  {
    id: "hermes",
    name: "Hermes",
    role: "资料 · 沉淀与自动化",
    color: "#38c99a",
    online: true,
    version: "Hermes Agent · 已连接",
  },
  {
    id: "claude",
    name: "Claude Code",
    role: "执行 · 长文与代码",
    color: "#a889ff",
    online: true,
    version: "Claude Code · 已连接",
  },
];

const previewWorkstream: Workstream = {
  id: "preview-workstream",
  objective: "把 AgentHub 改造成可实时参与的三 Agent 协作工作台",
  cwd: DEFAULT_CWD,
  status: "running",
  createdAt: new Date().toISOString(),
};

const previewTasks: Task[] = [
  {
    id: "preview-1",
    workstreamId: previewWorkstream.id,
    title: "定义交互结构与验收标准",
    instruction: "确定三栏结构、介入语义和实时反馈标准。",
    agent: "codex",
    status: "completed",
    position: 0,
    dependencies: [],
    output: "已确定左任务、中对话、右产物的工作台结构。",
  },
  {
    id: "preview-2",
    workstreamId: previewWorkstream.id,
    title: "整理现有资产与约束",
    instruction: "核对 Obsidian、CLI 和当前实现边界。",
    agent: "hermes",
    status: "completed",
    position: 1,
    dependencies: [],
    output: "已确认 Obsidian 为事实源，运行态保存在本地 SQLite。",
  },
  {
    id: "preview-3",
    workstreamId: previewWorkstream.id,
    title: "实现实时协作工作台",
    instruction: "完成 UI、消息协议与运行中介入。",
    agent: "claude",
    status: "running",
    position: 2,
    dependencies: ["preview-1", "preview-2"],
  },
  {
    id: "preview-4",
    workstreamId: previewWorkstream.id,
    title: "终审、验收与收口",
    instruction: "检查构建、交互和桌面运行结果。",
    agent: "codex",
    status: "ready",
    position: 3,
    dependencies: ["preview-3"],
  },
];

const previewEvents: RunEvent[] = [
  {
    id: "event-1",
    taskId: "preview-3",
    runId: "preview-run",
    agent: "claude",
    kind: "progress.file",
    message: "正在更新中间实时对话区和右侧产物面板",
    createdAt: new Date(Date.now() - 18_000).toISOString(),
  },
  {
    id: "event-2",
    taskId: "preview-3",
    runId: "preview-run",
    agent: "claude",
    kind: "assistant.message",
    message:
      "三栏布局已经建立。下一步会把你的补充消息写入当前任务上下文，并在运行中立即续跑。",
    createdAt: new Date(Date.now() - 10_000).toISOString(),
  },
  {
    id: "event-3",
    taskId: "preview-3",
    runId: "preview-run",
    agent: "claude",
    kind: "progress.command",
    message: "npm run build",
    createdAt: new Date(Date.now() - 4_000).toISOString(),
  },
];

const emptyDashboard: Dashboard = {
  agents: demoAgents,
  workstreams: [],
  tasks: [],
  events: [],
  defaultWorkspace: DEFAULT_CWD,
};

const previewDashboard: Dashboard = {
  agents: demoAgents,
  workstreams: [previewWorkstream],
  tasks: previewTasks,
  events: previewEvents,
  defaultWorkspace: DEFAULT_CWD,
};

function isTauriRuntime() {
  return "__TAURI_INTERNALS__" in window;
}

function formatTime(value?: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function shortPath(path: string) {
  return path.replace(/^\/Users\/[^/]+(?=\/|$)/, "~");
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

function eventLabel(kind: string) {
  if (kind === "progress.command") return "执行命令";
  if (kind === "progress.file") return "修改文件";
  if (kind === "progress.tool") return "调用工具";
  if (kind === "progress.reasoning") return "处理进度";
  if (kind === "run.started") return "开始执行";
  if (kind === "run.completed") return "执行完成";
  if (kind === "run.intervened") return "人工介入";
  if (kind === "run.failed") return "执行失败";
  if (kind === "run.cancelled") return "已停止";
  if (kind === "run.stderr") return "运行日志";
  return "实时回复";
}

function extractPaths(value?: string) {
  if (!value) return [];
  const matches = value.match(/\/Users\/[^/\s]+\/[^\s`"'，。；：）】]+/g) ?? [];
  return [...new Set(matches)].slice(0, 5);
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
    | "check"
    | "send"
    | "file"
    | "terminal"
    | "copy"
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
    check: <path d="m5 12 4 4L19 6" />,
    send: (
      <>
        <path d="m22 2-7 20-4-9-9-4Z" />
        <path d="M22 2 11 13" />
      </>
    ),
    file: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
        <path d="M14 2v6h6" />
      </>
    ),
    terminal: (
      <>
        <path d="m4 17 6-5-6-5" />
        <path d="M12 19h8" />
      </>
    ),
    copy: (
      <>
        <rect width="13" height="13" x="8" y="8" rx="2" />
        <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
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
  const [dashboard, setDashboard] = useState<Dashboard>(
    isTauriRuntime() ? emptyDashboard : previewDashboard,
  );
  const [selectedId, setSelectedId] = useState<string>();
  const [selectedTaskId, setSelectedTaskId] = useState<string>();
  const [objective, setObjective] = useState("");
  const [cwd, setCwd] = useState(DEFAULT_CWD);
  const [composerOpen, setComposerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyTask, setBusyTask] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string>();
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const [copiedId, setCopiedId] = useState<string>();
  const conversationRef = useRef<HTMLElement>(null);
  const conversationEndRef = useRef<HTMLDivElement>(null);
  const followLatestRef = useRef(true);

  useEffect(() => {
    const resetViewport = () => {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      document.documentElement.scrollTop = 0;
      document.documentElement.scrollLeft = 0;
      document.body.scrollTop = 0;
      document.body.scrollLeft = 0;
    };

    resetViewport();
    window.addEventListener("resize", resetViewport);
    return () => window.removeEventListener("resize", resetViewport);
  }, []);

  const refresh = useCallback(async () => {
    if (!isTauriRuntime()) {
      setDashboard(previewDashboard);
      setSelectedId(previewWorkstream.id);
      setSelectedTaskId("preview-3");
      setLoading(false);
      return;
    }
    try {
      const next = await invoke<Dashboard>("get_dashboard");
      setDashboard(next);
      setCwd((current) =>
        current === DEFAULT_CWD ? next.defaultWorkspace : current,
      );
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
    listen<RunEvent>("run-event", ({ payload }) => {
      setDashboard((current) => {
        if (current.events.some((event) => event.id === payload.id)) return current;
        return { ...current, events: [payload, ...current.events].slice(0, 240) };
      });
      if (
        ["run.completed", "run.failed", "run.cancelled"].includes(payload.kind)
      ) {
        window.setTimeout(refresh, 160);
      }
    }).then((unlisten) => {
      dispose = unlisten;
    });
    return () => dispose?.();
  }, [refresh]);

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
  const selectedTask =
    tasks.find((task) => task.id === selectedTaskId) ??
    tasks.find((task) => task.status === "running") ??
    tasks.find((task) => task.status === "ready") ??
    tasks[tasks.length - 1];
  const conversation = useMemo(
    () =>
      dashboard.events
        .filter((event) => taskMap.has(event.taskId))
        .filter(
          (event) =>
            event.kind !== "run.stderr" ||
            (!event.message.includes(" WARN ") &&
              !event.message.startsWith("Reading additional input")),
        )
        .sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        ),
    [dashboard.events, taskMap],
  );

  useEffect(() => {
    if (!selectedTaskId || !taskMap.has(selectedTaskId)) {
      setSelectedTaskId(
        tasks.find((task) => task.status === "running")?.id ??
          tasks.find((task) => task.status === "ready")?.id ??
          tasks[tasks.length - 1]?.id,
      );
    }
  }, [selectedTaskId, taskMap, tasks]);

  const scrollToLatest = useCallback((behavior: ScrollBehavior = "smooth") => {
    followLatestRef.current = true;
    setShowJumpLatest(false);
    const element = conversationRef.current;
    element?.scrollTo({ top: element.scrollHeight, behavior });
  }, []);

  useEffect(() => {
    followLatestRef.current = true;
    window.requestAnimationFrame(() => scrollToLatest("auto"));
  }, [selectedId, scrollToLatest]);

  useEffect(() => {
    if (followLatestRef.current) {
      window.requestAnimationFrame(() => scrollToLatest("smooth"));
    }
  }, [conversation.length, scrollToLatest]);

  useEffect(() => {
    const root = conversationRef.current;
    const target = conversationEndRef.current;
    if (!root || !target) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const isAtBottom = entry.isIntersecting;
        followLatestRef.current = isAtBottom;
        setShowJumpLatest(!isAtBottom);
      },
      { root, threshold: 0.8 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [selectedId, conversation.length]);

  const progress = tasks.length
    ? Math.round(
        (tasks.filter((task) => task.status === "completed").length /
          tasks.length) *
          100,
      )
    : 0;

  function dependenciesReady(task: Task) {
    return task.dependencies.every(
      (dependency) => taskMap.get(dependency)?.status === "completed",
    );
  }

  async function createWorkstream(event: React.FormEvent) {
    event.preventDefault();
    if (!objective.trim()) return;
    if (!isTauriRuntime()) {
      setError("浏览器预览模式不能创建任务，请在桌面应用中操作。");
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
      setSelectedTaskId(undefined);
      await refresh();
    } catch (reason) {
      setError(String(reason));
      setLoading(false);
    }
  }

  async function runTask(task: Task) {
    if (!isTauriRuntime()) return;
    setBusyTask(task.id);
    setSelectedTaskId(task.id);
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

  async function sendMessage() {
    if (!selected || !selectedTask || !message.trim()) return;
    if (!isTauriRuntime()) {
      setError("浏览器预览模式不会启动 Agent，请在桌面应用中发送。");
      return;
    }
    const input: SendMessageInput = {
      workstreamId: selected.id,
      taskId: selectedTask.id,
      content: message.trim(),
    };
    setBusyTask(selectedTask.id);
    try {
      await invoke("send_message", { input });
      setMessage("");
      await refresh();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusyTask(undefined);
    }
  }

  async function copyText(value: string, id: string) {
    try {
      let copied = false;
      if (isTauriRuntime()) {
        await invoke("copy_text", { text: value });
        copied = true;
      } else if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(value);
          copied = true;
        } catch {
          copied = false;
        }
      }
      if (!copied) {
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand("copy");
        textarea.remove();
      }
      if (!copied) throw new Error("系统剪贴板拒绝了复制请求");
      setCopiedId(id);
      window.setTimeout(
        () => setCopiedId((current) => (current === id ? undefined : current)),
        1600,
      );
    } catch (reason) {
      setError(`复制失败：${String(reason)}`);
    }
  }

  const messageAction =
    selectedTask?.status === "running"
      ? "介入并续跑"
      : selectedTask?.status === "completed"
        ? "追问并重跑"
        : "发送并启动";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-seal">象</div>
          <div>
            <strong>象枢</strong>
            <span>AGENTHUB · LIVE</span>
          </div>
        </div>

        <button className="new-task-button" onClick={() => setComposerOpen(true)}>
          <Icon name="plus" />
          新建协作任务
        </button>

        <div className="section-label">
          <span>任务</span>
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
                  onClick={() => {
                    setSelectedId(item.id);
                    setSelectedTaskId(undefined);
                  }}
                >
                  <span
                    className={`workstream-state ${running ? "is-running" : ""}`}
                  />
                  <span className="workstream-copy">
                    <strong>{item.objective}</strong>
                    <small>
                      {running ? "处理中" : `${done}/${itemTasks.length} 完成`} ·{" "}
                      {formatTime(item.createdAt)}
                    </small>
                  </span>
                </button>
              );
            })
          )}
        </nav>

        <section className="members-dock">
          <div className="members-title">
            <span>协作成员</span>
            <small>
              {dashboard.agents.filter((agent) => agent.online).length}/3 在线
            </small>
          </div>
          {dashboard.agents.map((agent) => {
            const activeTask = tasks.find(
              (task) => task.agent === agent.id && task.status === "running",
            );
            return (
              <div className="member-row" key={agent.id}>
                <AgentMark agent={agent.id} small />
                <div>
                  <strong>{agent.name}</strong>
                  <span>{activeTask?.title ?? agentMeta[agent.id].description}</span>
                </div>
                <i className={agent.online ? "online" : "offline"} />
              </div>
            );
          })}
          <div className="brain-status">
            <Icon name="spark" size={14} />
            <span>Obsidian 大脑</span>
            <i />
          </div>
        </section>
      </aside>

      <main className="conversation-workspace">
        <header className="topbar">
          <div className="thread-title">
            <span>象枢 / 协作任务</span>
            <strong>{selected?.objective ?? "选择或创建一个任务"}</strong>
          </div>
          <div className="topbar-actions">
            {!isTauriRuntime() && <span className="preview-pill">界面预览</span>}
            {selected && (
              <span className="progress-pill">
                <i style={{ width: `${progress}%` }} />
                {progress}%
              </span>
            )}
            <button className="icon-button" aria-label="刷新" onClick={refresh}>
              <Icon name="refresh" />
            </button>
            <div className="user-badge">大象</div>
          </div>
        </header>

        {error && (
          <div className="error-banner">
            <span>{error}</span>
            <button onClick={() => setError(undefined)}>
              <Icon name="close" size={16} />
            </button>
          </div>
        )}

        {!selected ? (
          <section className="welcome-panel">
            <div className="welcome-core">象</div>
            <p>ONE PERSON · THREE AGENTS</p>
            <h1>和三个 Agent 一起把事情做完。</h1>
            <span>
              实时看过程、随时补充方向、直接检查产物，不再靠 handoff 文件交接。
            </span>
            <button
              className="primary-action"
              onClick={() => setComposerOpen(true)}
            >
              <Icon name="spark" />
              创建协作任务
            </button>
          </section>
        ) : (
          <>
            <section className="stage-strip">
              {tasks.map((task, index) => {
                const selectedStage = selectedTask?.id === task.id;
                return (
                  <button
                    key={task.id}
                    className={`stage-item status-${task.status} ${
                      selectedStage ? "is-selected" : ""
                    }`}
                    onClick={() => setSelectedTaskId(task.id)}
                  >
                    <span className="stage-index">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <AgentMark agent={task.agent} small />
                    <span className="stage-copy">
                      <strong>{task.title}</strong>
                      <small>{statusLabel(task.status)}</small>
                    </span>
                    {task.status === "running" && <i className="live-dot" />}
                  </button>
                );
              })}
            </section>

            <div className="conversation-shell">
              <section
                className="conversation"
                ref={conversationRef}
                tabIndex={0}
                aria-label="历史对话"
                onMouseDown={(event) => {
                  const target = event.target as HTMLElement;
                  if (!target.closest("button, textarea, input")) {
                    event.currentTarget.focus({ preventScroll: true });
                  }
                }}
                onKeyDown={(event) => {
                  if (["PageUp", "Home", "ArrowUp"].includes(event.key)) {
                    followLatestRef.current = false;
                    setShowJumpLatest(true);
                  }
                  if (event.key === "End") {
                    event.preventDefault();
                    scrollToLatest("smooth");
                  }
                }}
                onScroll={(event) => {
                  const element = event.currentTarget;
                  const distance =
                    element.scrollHeight -
                    element.scrollTop -
                    element.clientHeight;
                  const isNearBottom = distance < 96;
                  followLatestRef.current = isNearBottom;
                  setShowJumpLatest(!isNearBottom);
                }}
              >
                <div className="conversation-inner">
                <div className="date-divider">
                  <span>任务开始 · {formatTime(selected.createdAt)}</span>
                </div>
                <article className="message-row is-user">
                  <div className="message-avatar user">象</div>
                  <div className="message-block">
                    <div className="message-meta">
                      <strong>大象</strong>
                      <time>{formatTime(selected.createdAt)}</time>
                      <button
                        className="copy-message"
                        tabIndex={-1}
                        onClick={() =>
                          copyText(selected.objective, `objective-${selected.id}`)
                        }
                        title="复制消息"
                      >
                        <Icon name="copy" size={12} />
                        {copiedId === `objective-${selected.id}` && (
                          <span>已复制</span>
                        )}
                      </button>
                    </div>
                    <div className="message-bubble user-bubble">
                      {selected.objective}
                    </div>
                  </div>
                </article>

                {conversation.map((event) => {
                  const task = taskMap.get(event.taskId);
                  const isUser = event.kind === "user.message";
                  const isProgress = event.kind.startsWith("progress.");
                  const isSystem = event.kind.startsWith("run.");
                  if (isSystem) {
                    return (
                      <div className="system-event" key={event.id}>
                        <span className={event.kind}>{eventLabel(event.kind)}</span>
                        <p>{event.message}</p>
                        <time>{formatTime(event.createdAt)}</time>
                      </div>
                    );
                  }
                  return (
                    <article
                      className={`message-row ${isUser ? "is-user" : ""} ${
                        isProgress ? "is-progress" : ""
                      }`}
                      key={event.id}
                    >
                      {isUser ? (
                        <div className="message-avatar user">象</div>
                      ) : (
                        <AgentMark agent={event.agent} />
                      )}
                      <div className="message-block">
                        <div className="message-meta">
                          <strong>
                            {isUser
                              ? "大象"
                              : dashboard.agents.find(
                                  (agent) => agent.id === event.agent,
                                )?.name}
                          </strong>
                          <span>{task?.title}</span>
                          <time>{formatTime(event.createdAt)}</time>
                          <button
                            className="copy-message"
                            tabIndex={-1}
                            onClick={() => copyText(event.message, event.id)}
                            title="复制消息"
                            aria-label="复制消息"
                          >
                            <Icon name="copy" size={12} />
                            {copiedId === event.id && <span>已复制</span>}
                          </button>
                        </div>
                        {isProgress ? (
                          <div className="progress-message">
                            <Icon
                              name={
                                event.kind === "progress.command"
                                  ? "terminal"
                                  : event.kind === "progress.file"
                                    ? "file"
                                    : "spark"
                              }
                              size={15}
                            />
                            <span>
                              <small>{eventLabel(event.kind)}</small>
                              {event.message}
                            </span>
                          </div>
                        ) : (
                          <div
                            className={`message-bubble ${
                              isUser ? "user-bubble" : ""
                            }`}
                          >
                            {event.message}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}

                {selectedTask?.status === "running" && (
                  <div className="typing-row">
                    <AgentMark agent={selectedTask.agent} small />
                    <span>
                      <i />
                      <i />
                      <i />
                    </span>
                    {dashboard.agents.find(
                      (agent) => agent.id === selectedTask.agent,
                    )?.name}{" "}
                    正在处理
                  </div>
                )}
                <div className="conversation-end" ref={conversationEndRef} />
                </div>
              </section>
              {(showJumpLatest || conversation.length > 8) && (
                <button
                  className="jump-latest"
                  onClick={() => scrollToLatest("smooth")}
                >
                  回到最新
                  <span>↓</span>
                </button>
              )}
            </div>

            <footer className="chat-composer">
              <div className="composer-targets">
                <span>对话目标</span>
                {tasks.map((task) => (
                  <button
                    key={task.id}
                    className={selectedTask?.id === task.id ? "is-active" : ""}
                    onClick={() => setSelectedTaskId(task.id)}
                  >
                    <AgentMark agent={task.agent} small />
                    {agentMeta[task.agent].short}
                    {task.status === "running" && <i />}
                  </button>
                ))}
              </div>
              <div className="composer-box">
                <textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      sendMessage();
                    }
                  }}
                  placeholder={
                    selectedTask?.status === "running"
                      ? `补充方向、纠正理解或要求 ${agentMeta[selectedTask.agent].short} 立即调整……`
                      : "输入消息，启动当前阶段或继续追问……"
                  }
                  rows={2}
                />
                <button
                  className="send-button"
                  onClick={sendMessage}
                  disabled={
                    !message.trim() ||
                    !selectedTask ||
                    !dependenciesReady(selectedTask) ||
                    busyTask === selectedTask.id
                  }
                  title={messageAction}
                >
                  <Icon name="send" size={17} />
                </button>
              </div>
              <div className="composer-foot">
                <span>
                  {selectedTask
                    ? `${dashboard.agents.find((agent) => agent.id === selectedTask.agent)?.name} · ${messageAction}`
                    : "请选择一个阶段"}
                </span>
                <small>Enter 发送 · Shift + Enter 换行</small>
              </div>
            </footer>
          </>
        )}
      </main>

      <aside className="artifact-panel">
        <header className="artifact-head">
          <div>
            <span>OUTPUTS</span>
            <h2>产物</h2>
          </div>
          <strong>{tasks.filter((task) => task.output).length}</strong>
        </header>

        {selected ? (
          <>
            <div className="workspace-card">
              <Icon name="folder" size={16} />
              <div>
                <span>工作目录</span>
                <strong title={selected.cwd}>{shortPath(selected.cwd)}</strong>
              </div>
            </div>

            <div className="artifact-list">
              {tasks.map((task) => {
                const paths = extractPaths(task.output);
                const active = task.id === selectedTask?.id;
                return (
                  <article
                    className={`artifact-card ${active ? "is-active" : ""}`}
                    key={task.id}
                    onClick={() => setSelectedTaskId(task.id)}
                  >
                    <div className="artifact-card-head">
                      <AgentMark agent={task.agent} small />
                      <div>
                        <strong>{task.title}</strong>
                        <span className={`artifact-status status-${task.status}`}>
                          {statusLabel(task.status)}
                        </span>
                      </div>
                    </div>
                    <p>
                      {task.output ??
                        task.error ??
                        (task.status === "running"
                          ? "正在生成产物，过程会实时显示在中间对话区。"
                          : "尚未生成产物。")}
                    </p>
                    {paths.length > 0 && (
                      <div className="path-list">
                        {paths.map((path) => (
                          <span key={path}>
                            <Icon name="file" size={12} />
                            {shortPath(path)}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="artifact-actions">
                      {task.status === "running" ? (
                        <button
                          onClick={(event) => {
                            event.stopPropagation();
                            cancelTask(task);
                          }}
                        >
                          <Icon name="stop" size={13} />
                          停止
                        </button>
                      ) : ["failed", "cancelled", "completed"].includes(
                          task.status,
                        ) ? (
                        <button
                          onClick={(event) => {
                            event.stopPropagation();
                            retryTask(task);
                          }}
                        >
                          <Icon name="retry" size={13} />
                          重置
                        </button>
                      ) : (
                        <button
                          disabled={!dependenciesReady(task)}
                          onClick={(event) => {
                            event.stopPropagation();
                            runTask(task);
                          }}
                        >
                          <Icon name="play" size={13} />
                          启动
                        </button>
                      )}
                      <time>
                        {formatTime(task.completedAt ?? task.startedAt)}
                      </time>
                    </div>
                  </article>
                );
              })}
            </div>

            {selectedTask && (
              <section className="brief-card">
                <span>CURRENT BRIEF</span>
                <h3>{selectedTask.title}</h3>
                <p>{selectedTask.instruction}</p>
                <div>
                  <Icon name="check" size={13} />
                  前序结果自动注入，无需 handoff
                </div>
              </section>
            )}
          </>
        ) : (
          <div className="artifact-empty">
            <Icon name="file" />
            <span>任务产物会集中出现在这里</span>
          </div>
        )}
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
            <h2>你想和三个 Agent 完成什么？</h2>
            <p className="modal-description">
              创建后会进入实时对话工作台。你可以在每个阶段追问、纠正和介入。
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
                进入协作工作台
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default App;
