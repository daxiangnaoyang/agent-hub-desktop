import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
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
  RoutePlan,
  RoutingMode,
  RunEvent,
  SendMessageInput,
  Task,
  Transport,
  Workstream,
  WritebackProposal,
} from "./types";
import "./App.css";

const DEFAULT_CWD = "~/Hermes-agent";
const DEFAULT_LEFT_WIDTH = 248;
const DEFAULT_RIGHT_WIDTH = 330;
type SettingsTab = "general" | "connectors" | "routing" | "layout";

function agentGlyph(id: string) {
  return id
    .split(/[-_\s]/)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase())
    .join("")
    .slice(0, 2);
}

function agentShort(agent?: AgentProbe) {
  return agent?.role.split(/[·｜]/)[0]?.trim() || agent?.name || "Agent";
}

const demoAgents: AgentProbe[] = [
  {
    id: "codex",
    name: "Codex",
    provider: "openai",
    transport: "cli",
    role: "中枢 · 规划与验收",
    color: "#ff8a3d",
    online: true,
    version: "codex-cli · 已连接",
    enabled: true,
    command: "codex",
    argsTemplate: [],
    capabilities: ["planning", "execution", "review"],
    builtin: true,
  },
  {
    id: "hermes",
    name: "Hermes",
    provider: "hermes",
    transport: "cli",
    role: "资料 · 沉淀与自动化",
    color: "#38c99a",
    online: true,
    version: "Hermes Agent · 已连接",
    enabled: true,
    command: "hermes",
    argsTemplate: [],
    capabilities: ["knowledge", "automation"],
    builtin: true,
  },
  {
    id: "claude",
    name: "Claude Code",
    provider: "anthropic",
    transport: "cli",
    role: "执行 · 长文与代码",
    color: "#a889ff",
    online: true,
    version: "Claude Code · 已连接",
    enabled: true,
    command: "claude",
    argsTemplate: [],
    capabilities: ["execution", "coding", "writing"],
    builtin: true,
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    provider: "openclaw",
    transport: "cli",
    role: "执行 · 自定义 Agent",
    color: "#56b6ff",
    online: false,
    version: "等待启用",
    enabled: false,
    command: "openclaw",
    argsTemplate: ["agent", "--message", "{prompt}", "--json"],
    capabilities: ["execution", "tools", "files"],
    builtin: true,
  },
  {
    id: "kimi-api",
    name: "Kimi API",
    provider: "moonshot",
    transport: "openai_chat",
    role: "模型 · 推理与内容",
    color: "#60c5ba",
    online: false,
    version: "等待保存 API Key",
    enabled: false,
    argsTemplate: [],
    endpoint: "https://api.moonshot.cn/v1/chat/completions",
    model: "kimi-k3",
    credentialRef: "kimi-api-key",
    capabilities: ["planning", "research", "writing", "review"],
    builtin: true,
  },
  {
    id: "zhipu-api",
    name: "智谱 GLM API",
    provider: "zhipu",
    transport: "openai_chat",
    role: "模型 · 推理与内容",
    color: "#4f8cff",
    online: false,
    version: "等待保存 API Key",
    enabled: false,
    argsTemplate: [],
    endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    model: "glm-5.2",
    credentialRef: "zhipu-api-key",
    capabilities: ["planning", "research", "writing", "review"],
    builtin: true,
  },
  {
    id: "cc-switch",
    name: "CC Switch 网关",
    provider: "cc-switch",
    transport: "gateway",
    role: "统管 · 路由与故障切换",
    color: "#f0c674",
    online: false,
    version: "等待配置本地网关",
    enabled: false,
    argsTemplate: [],
    endpoint: "http://127.0.0.1:15721/v1/chat/completions",
    model: "configured-model",
    credentialRef: "cc-switch-key",
    capabilities: ["planning", "execution", "review", "gateway"],
    builtin: true,
  },
  {
    id: "custom-openai",
    name: "自定义 OpenAI API",
    provider: "custom",
    transport: "openai_chat",
    role: "模型 · OpenAI 兼容",
    color: "#e7a85e",
    online: false,
    version: "等待配置",
    enabled: false,
    argsTemplate: [],
    endpoint: "http://127.0.0.1:8000/v1/chat/completions",
    model: "your-model",
    credentialRef: "custom-openai-key",
    capabilities: ["planning", "execution", "writing", "review"],
    builtin: true,
  },
];

const previewWorkstream: Workstream = {
  id: "preview-workstream",
  objective: "把智能中枢改造成可实时参与的多 Agent 协作工作台",
  cwd: DEFAULT_CWD,
  status: "running",
  createdAt: new Date().toISOString(),
  routingMode: "multi",
  routeReason: "资料型开发任务，由规划、知识与执行 Agent 组成协作链。",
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
  writebackProposals: [],
  defaultWorkspace: DEFAULT_CWD,
};

const previewDashboard: Dashboard = {
  agents: demoAgents,
  workstreams: [previewWorkstream],
  tasks: previewTasks,
  events: previewEvents,
  writebackProposals: [],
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
      interrupted: "已介入",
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

function routingRecommendation(objective: string, highRisk: boolean) {
  const normalized = objective.toLowerCase();
  const collaborationSignals = [
    "调研",
    "资料",
    "事实",
    "代码",
    "文章",
    "设计",
    "迁移",
    "发布",
    "验证",
    "review",
    "research",
  ];
  if (
    highRisk ||
    collaborationSignals.some((keyword) => normalized.includes(keyword))
  ) {
    return {
      mode: "multi" as RoutingMode,
      title: "建议多 Agent 协同",
      reason:
        "任务包含跨能力、事实核对或高风险信号，建议拆成规划、执行与独立验收。",
    };
  }
  if (objective.trim().length >= 4 && objective.trim().length <= 28) {
    return {
      mode: "single" as RoutingMode,
      title: "可以单 Agent 完成",
      reason: "目标较集中、依赖较少，可由一个 Agent 完成并自检。",
    };
  }
  return {
    mode: "auto" as RoutingMode,
    title: "先由中枢判断",
    reason: "填写具体目标后，中枢会结合风险、能力和连接器状态生成路由。",
  };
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
    | "close"
    | "settings"
    | "expand";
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
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21h-4v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H3v-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V3h4v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.1v4H21a1.7 1.7 0 0 0-1.6 1Z" />
      </>
    ),
    expand: (
      <>
        <path d="M8 3H3v5" />
        <path d="M16 3h5v5" />
        <path d="M8 21H3v-5" />
        <path d="M16 21h5v-5" />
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

function AgentMark({
  agent,
  probe,
  small = false,
}: {
  agent: AgentId;
  probe?: AgentProbe;
  small?: boolean;
}) {
  return (
    <span
      className={`agent-mark ${small ? "is-small" : ""}`}
      style={{ background: probe?.color || "#6f6b73" }}
    >
      {agentGlyph(agent)}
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
  const [routingMode, setRoutingMode] = useState<RoutingMode>("auto");
  const [selectedConnectors, setSelectedConnectors] = useState<string[]>([]);
  const [highRisk, setHighRisk] = useState(false);
  const [routePlan, setRoutePlan] = useState<RoutePlan>();
  const [composerOpen, setComposerOpen] = useState(false);
  const [connectorOpen, setConnectorOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");
  const [connectorDraft, setConnectorDraft] = useState<AgentProbe>();
  const [credentialSecret, setCredentialSecret] = useState("");
  const [artifactViewer, setArtifactViewer] = useState<Task>();
  const [writebackTask, setWritebackTask] = useState<Task>();
  const [writebackPath, setWritebackPath] = useState("");
  const [writebackPreview, setWritebackPreview] =
    useState<WritebackProposal>();
  const [loading, setLoading] = useState(true);
  const [busyTask, setBusyTask] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string>();
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const [copiedId, setCopiedId] = useState<string>();
  const [leftPanelWidth, setLeftPanelWidth] = useState(() => {
    const stored = Number(window.localStorage.getItem("acb-left-panel-width"));
    return Number.isFinite(stored) && stored >= 210
      ? stored
      : DEFAULT_LEFT_WIDTH;
  });
  const [rightPanelWidth, setRightPanelWidth] = useState(() => {
    const stored = Number(window.localStorage.getItem("acb-right-panel-width"));
    return Number.isFinite(stored) && stored >= 300
      ? stored
      : DEFAULT_RIGHT_WIDTH;
  });
  const conversationRef = useRef<HTMLElement>(null);
  const conversationEndRef = useRef<HTMLDivElement>(null);
  const followLatestRef = useRef(true);

  const agentById = useMemo(
    () => new Map(dashboard.agents.map((agent) => [agent.id, agent])),
    [dashboard.agents],
  );
  const routeRecommendation = useMemo(
    () => routingRecommendation(objective, highRisk),
    [objective, highRisk],
  );

  useEffect(() => {
    window.localStorage.setItem(
      "acb-left-panel-width",
      String(leftPanelWidth),
    );
  }, [leftPanelWidth]);

  useEffect(() => {
    window.localStorage.setItem(
      "acb-right-panel-width",
      String(rightPanelWidth),
    );
  }, [rightPanelWidth]);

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
      setSelectedConnectors(demoAgents.map((agent) => agent.id));
      setSelectedId(previewWorkstream.id);
      setSelectedTaskId("preview-3");
      setLoading(false);
      return;
    }
    try {
      const next = await invoke<Dashboard>("get_dashboard");
      setDashboard(next);
      setSelectedConnectors((current) =>
        current.length
          ? current
          : next.agents.filter((agent) => agent.enabled).map((agent) => agent.id),
      );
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

  function startPanelResize(
    side: "left" | "right",
    event: ReactPointerEvent<HTMLDivElement>,
  ) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = side === "left" ? leftPanelWidth : rightPanelWidth;
    document.body.classList.add("is-resizing");
    const onMove = (moveEvent: PointerEvent) => {
      const delta = moveEvent.clientX - startX;
      if (side === "left") {
        const available = window.innerWidth - rightPanelWidth - 430;
        setLeftPanelWidth(
          Math.min(Math.max(210, available), Math.max(210, startWidth + delta)),
        );
      } else {
        const available = window.innerWidth - leftPanelWidth - 430;
        setRightPanelWidth(
          Math.min(Math.max(300, available), Math.max(300, startWidth - delta)),
        );
      }
    };
    const onUp = () => {
      document.body.classList.remove("is-resizing");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
  }

  function resetLayout() {
    setLeftPanelWidth(DEFAULT_LEFT_WIDTH);
    setRightPanelWidth(DEFAULT_RIGHT_WIDTH);
  }

  function openSettings(tab: SettingsTab) {
    setSettingsTab(tab);
    setConnectorOpen(true);
  }

  async function previewRouting() {
    if (!objective.trim()) return;
    if (!isTauriRuntime()) {
      setRoutePlan({
        mode: routingMode,
        reason: "预览模式示例：根据目标、风险和连接器能力生成可编辑协作链。",
        stages: previewTasks.map((task) => ({
          connectorId: task.agent,
          title: task.title,
          instruction: task.instruction,
          dependencies: task.dependencies.map((id) =>
            previewTasks.findIndex((item) => item.id === id),
          ),
        })),
      });
      return;
    }
    try {
      const plan = await invoke<RoutePlan>("preview_route", {
        input: {
          objective,
          mode: routingMode,
          selectedConnectorIds: selectedConnectors,
          highRisk,
        },
      });
      setRoutePlan(plan);
      setError(undefined);
    } catch (reason) {
      setError(String(reason));
    }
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
        input: {
          objective,
          cwd,
          routingMode,
          selectedConnectorIds: selectedConnectors,
          highRisk,
          stages: routePlan?.stages,
        },
      });
      setObjective("");
      setComposerOpen(false);
      setRoutePlan(undefined);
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

  function newConnector(transport: Transport = "cli"): AgentProbe {
    return {
      id: "",
      name: "",
      provider: "custom",
      transport,
      role: "自定义 · Agent",
      color: "#5da8ff",
      enabled: true,
      command: transport === "cli" ? "" : undefined,
      argsTemplate: transport === "cli" ? ["{prompt}"] : [],
      endpoint:
        transport === "cli"
          ? undefined
          : "http://127.0.0.1:8000/v1/chat/completions",
      model: transport === "cli" ? undefined : "your-model",
      credentialRef: transport === "cli" ? undefined : "custom-agent-key",
      capabilities: ["execution", "writing"],
      online: false,
      version: "尚未检测",
      builtin: false,
    };
  }

  async function saveConnectorConfig() {
    if (!connectorDraft || !isTauriRuntime()) return;
    try {
      await invoke("save_connector", {
        input: {
          id: connectorDraft.id || undefined,
          name: connectorDraft.name,
          provider: connectorDraft.provider,
          transport: connectorDraft.transport,
          role: connectorDraft.role,
          color: connectorDraft.color,
          enabled: connectorDraft.enabled,
          command: connectorDraft.command,
          argsTemplate: connectorDraft.argsTemplate,
          endpoint: connectorDraft.endpoint,
          model: connectorDraft.model,
          credentialRef: connectorDraft.credentialRef,
          capabilities: connectorDraft.capabilities,
        },
      });
      if (credentialSecret.trim() && connectorDraft.credentialRef) {
        await invoke("save_connector_credential", {
          input: {
            credentialRef: connectorDraft.credentialRef,
            secret: credentialSecret,
          },
        });
      }
      setCredentialSecret("");
      setConnectorDraft(undefined);
      await refresh();
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function toggleConnector(agent: AgentProbe) {
    setConnectorDraft({ ...agent, enabled: !agent.enabled });
    if (!isTauriRuntime()) return;
    try {
      await invoke("save_connector", {
        input: {
          ...agent,
          enabled: !agent.enabled,
          id: agent.id,
        },
      });
      setConnectorDraft(undefined);
      await refresh();
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function deleteConnectorConfig(agent: AgentProbe) {
    if (agent.builtin || !agent.id || !isTauriRuntime()) return;
    if (!window.confirm(`删除自定义连接器“${agent.name}”？Keychain 中的密钥不会自动删除。`)) {
      return;
    }
    try {
      await invoke("delete_connector", { id: agent.id });
      setConnectorDraft(undefined);
      await refresh();
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function createWriteback(task: Task) {
    if (!isTauriRuntime()) return;
    try {
      const proposal = await invoke<WritebackProposal>(
        "create_writeback_proposal",
        {
          input: {
            taskId: task.id,
            targetPath: writebackPath,
            mode: "create",
            evidenceStatus: "unverified",
          },
        },
      );
      setWritebackPreview(proposal);
      await refresh();
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function decideWriteback(proposal: WritebackProposal, apply: boolean) {
    if (!isTauriRuntime()) return;
    try {
      if (apply) {
        await invoke("apply_writeback", { id: proposal.id });
      } else {
        await invoke("reject_writeback", { id: proposal.id });
      }
      setWritebackPreview(undefined);
      setWritebackTask(undefined);
      await refresh();
    } catch (reason) {
      setError(String(reason));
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
    <div
      className="app-shell"
      style={
        {
          "--left-panel-width": `${leftPanelWidth}px`,
          "--right-panel-width": `${rightPanelWidth}px`,
        } as CSSProperties
      }
    >
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-seal">智</div>
          <div>
            <strong>智能中枢</strong>
            <span>AGENT CENTRAL BRAIN</span>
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
              {dashboard.agents.filter((agent) => agent.online).length}/
              {dashboard.agents.filter((agent) => agent.enabled).length} 可用
            </small>
          </div>
          {dashboard.agents.filter((agent) => agent.enabled).map((agent) => {
            const activeTask = tasks.find(
              (task) => task.agent === agent.id && task.status === "running",
            );
            return (
              <div className="member-row" key={agent.id}>
                <AgentMark agent={agent.id} probe={agent} small />
                <div>
                  <strong>{agent.name}</strong>
                  <span>{activeTask?.title ?? agent.role}</span>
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
          <button
            className="connector-manage"
            onClick={() => openSettings("connectors")}
          >
            <Icon name="settings" size={13} />
            Agent 接入与管理
          </button>
        </section>
      </aside>

      <div
        className="pane-resizer pane-resizer-left"
        role="separator"
        aria-label="调整任务栏宽度"
        aria-orientation="vertical"
        onPointerDown={(event) => startPanelResize("left", event)}
      />

      <main className="conversation-workspace">
        <header className="topbar">
          <div className="thread-title">
            <span>Agent Central Brain / 协作任务</span>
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
            <button
              className="settings-button"
              aria-label="统一设置"
              onClick={() => openSettings("general")}
            >
              <Icon name="settings" size={15} />
              设置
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
            <div className="welcome-core">智</div>
            <p>AGENT CENTRAL BRAIN</p>
            <h1>一个中枢，调度所有 Agent。</h1>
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
                    <AgentMark
                      agent={task.agent}
                      probe={agentById.get(task.agent)}
                      small
                    />
                    <span className="stage-copy">
                      <strong>{task.title}</strong>
                      <small>{statusLabel(task.status)}</small>
                    </span>
                    {task.status === "running" && <i className="live-dot" />}
                  </button>
                );
              })}
            </section>
            <div className="route-reason">
              <span>{selected.routingMode === "auto" ? "自动路由" : selected.routingMode === "single" ? "单 Agent" : "多 Agent"}</span>
              <p>{selected.routeReason}</p>
            </div>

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
                        <AgentMark
                          agent={event.agent}
                          probe={agentById.get(event.agent)}
                        />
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
                    <AgentMark
                      agent={selectedTask.agent}
                      probe={agentById.get(selectedTask.agent)}
                      small
                    />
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
                    <AgentMark
                      agent={task.agent}
                      probe={agentById.get(task.agent)}
                      small
                    />
                    {agentShort(agentById.get(task.agent))}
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
                      ? `补充方向、纠正理解或要求 ${agentShort(agentById.get(selectedTask.agent))} 立即调整……`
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

      <div
        className="pane-resizer pane-resizer-right"
        role="separator"
        aria-label="调整产物栏宽度"
        aria-orientation="vertical"
        onPointerDown={(event) => startPanelResize("right", event)}
      />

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
                      <AgentMark
                        agent={task.agent}
                        probe={agentById.get(task.agent)}
                        small
                      />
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
                      {(task.output || task.error) && (
                        <button
                          className="artifact-view-button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setArtifactViewer(task);
                          }}
                        >
                          <Icon name="expand" size={13} />
                          查看全文
                        </button>
                      )}
                      {task.output && (
                        <button
                          onClick={(event) => {
                            event.stopPropagation();
                            setWritebackTask(task);
                            setWritebackPath(
                              `02-系统架构/AgentHub-任务写回/${new Date()
                                .toISOString()
                                .slice(0, 10)}-${task.id.slice(0, 8)}.md`,
                            );
                            setWritebackPreview(
                              dashboard.writebackProposals.find(
                                (proposal) =>
                                  proposal.taskId === task.id &&
                                  proposal.status === "pending",
                              ),
                            );
                          }}
                        >
                          <Icon name="file" size={13} />
                          写回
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
            {dashboard.writebackProposals.some(
              (proposal) =>
                proposal.workstreamId === selected.id &&
                proposal.status === "pending",
            ) && (
              <section className="writeback-pending">
                <span>OBSIDIAN REVIEW</span>
                <strong>有待批准写回提案</strong>
                <small>写回前必须查看目标路径与内容，不会静默覆盖。</small>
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
            <h2>你想让哪些 Agent 一起完成？</h2>
            <p className="modal-description">
              先选择由一个 Agent 独立完成，还是拆成多个 Agent 协作。拿不准时选“中枢判断”。
            </p>
            <div className="routing-mode-tabs">
              {(
                [
                  [
                    "auto",
                    "中枢判断",
                    "根据目标、风险和能力自动决定单人或协作",
                  ],
                  ["single", "单 Agent", "目标单一、依赖少，由一个 Agent 完成并自检"],
                  ["multi", "多 Agent", "跨能力或高风险，规划、执行和验收分工"],
                ] as [RoutingMode, string, string][]
              ).map(([mode, label, description]) => (
                <button
                  type="button"
                  key={mode}
                  className={routingMode === mode ? "is-active" : ""}
                  onClick={() => {
                    setRoutingMode(mode);
                    if (mode === "single" && selectedConnectors.length > 1) {
                      setSelectedConnectors([selectedConnectors[0]]);
                    }
                    setRoutePlan(undefined);
                  }}
                >
                  <strong>{label}</strong>
                  <small>{description}</small>
                </button>
              ))}
            </div>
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
            <section
              className={`routing-recommendation recommendation-${routeRecommendation.mode}`}
            >
              <Icon name="spark" size={16} />
              <div>
                <strong>{routeRecommendation.title}</strong>
                <p>{routeRecommendation.reason}</p>
              </div>
              {routingMode !== routeRecommendation.mode &&
                routeRecommendation.mode !== "auto" && (
                  <button
                    type="button"
                    onClick={() => {
                      setRoutingMode(routeRecommendation.mode);
                      setRoutePlan(undefined);
                    }}
                  >
                    采用建议
                  </button>
                )}
            </section>
            <fieldset className="connector-picker">
              <legend>参与连接器</legend>
              {dashboard.agents.map((agent) => (
                <label key={agent.id}>
                  <input
                    type="checkbox"
                    checked={selectedConnectors.includes(agent.id)}
                    disabled={!agent.enabled}
                    onChange={() => {
                      setSelectedConnectors((current) =>
                        routingMode === "single"
                          ? [agent.id]
                          : current.includes(agent.id)
                          ? current.filter((id) => id !== agent.id)
                          : [...current, agent.id],
                      );
                      setRoutePlan(undefined);
                    }}
                  />
                  <AgentMark agent={agent.id} probe={agent} small />
                  <span>
                    {agent.name}
                    <small>{agent.transport}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="risk-toggle">
              <input
                type="checkbox"
                checked={highRisk}
                onChange={(event) => {
                  setHighRisk(event.target.checked);
                  setRoutePlan(undefined);
                }}
              />
              <span>涉及发布、删除、配置、权限等高风险动作，强制独立终审</span>
            </label>
            <button
              type="button"
              className="route-preview-button"
              onClick={previewRouting}
              disabled={objective.trim().length < 4 || selectedConnectors.length === 0}
            >
              生成路由预览
            </button>
            {routePlan && (
              <section className="route-preview">
                <header>
                  <strong>
                    中枢判定：
                    {routePlan.stages.length === 1
                      ? "单 Agent 独立处理"
                      : `${routePlan.stages.length} 阶段协同`}
                  </strong>
                  <p>{routePlan.reason}</p>
                </header>
                {routePlan.stages.map((stage, index) => (
                  <div key={`${stage.title}-${index}`}>
                    <span>{index + 1}</span>
                    <input
                      value={stage.title}
                      onChange={(event) =>
                        setRoutePlan({
                          ...routePlan,
                          stages: routePlan.stages.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, title: event.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                    <select
                      value={stage.connectorId}
                      onChange={(event) =>
                        setRoutePlan({
                          ...routePlan,
                          stages: routePlan.stages.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, connectorId: event.target.value }
                              : item,
                          ),
                        })
                      }
                    >
                      {dashboard.agents
                        .filter((agent) => agent.enabled)
                        .map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.name}
                          </option>
                        ))}
                    </select>
                  </div>
                ))}
              </section>
            )}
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
                disabled={
                  loading ||
                  objective.trim().length < 4 ||
                  selectedConnectors.length === 0
                }
              >
                <Icon name="spark" />
                进入协作工作台
              </button>
            </div>
          </form>
        </div>
      )}

      {connectorOpen && (
        <div className="modal-layer" onMouseDown={() => setConnectorOpen(false)}>
          <section
            className="connector-modal settings-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header>
              <div>
                <p className="eyebrow">AGENT CENTRAL BRAIN</p>
                <h2>统一设置</h2>
                <span>Agent 接入、路由规则和工作台布局都从这里管理。</span>
              </div>
              <button className="modal-close" onClick={() => setConnectorOpen(false)}>
                <Icon name="close" />
              </button>
            </header>
            <div className="settings-layout">
              <nav className="settings-nav" aria-label="设置分类">
                {(
                  [
                    ["general", "常规", "产品与运行状态"],
                    ["connectors", "Agent 接入", "CLI、API、网关"],
                    ["routing", "路由规则", "单 Agent 或协作"],
                    ["layout", "界面布局", "面板尺寸与复位"],
                  ] as [SettingsTab, string, string][]
                ).map(([tab, label, description]) => (
                  <button
                    key={tab}
                    className={settingsTab === tab ? "is-active" : ""}
                    onClick={() => setSettingsTab(tab)}
                  >
                    <strong>{label}</strong>
                    <small>{description}</small>
                  </button>
                ))}
              </nav>
              <div className="settings-content">
                {settingsTab === "general" && (
                  <section className="settings-page">
                    <p className="eyebrow">GENERAL</p>
                    <h3>智能中枢-Agent Central Brain</h3>
                    <p>
                      本地多 Agent 协作控制面。所有任务过程保存在本地 SQLite，长期事实通过审批写回 Obsidian。
                    </p>
                    <div className="settings-stat-grid">
                      <article>
                        <strong>{dashboard.agents.length}</strong>
                        <span>已登记连接器</span>
                      </article>
                      <article>
                        <strong>
                          {dashboard.agents.filter((agent) => agent.enabled).length}
                        </strong>
                        <span>已启用</span>
                      </article>
                      <article>
                        <strong>
                          {dashboard.agents.filter((agent) => agent.online).length}
                        </strong>
                        <span>当前可用</span>
                      </article>
                    </div>
                    <div className="settings-info-row">
                      <span>默认工作目录</span>
                      <strong>{shortPath(dashboard.defaultWorkspace)}</strong>
                    </div>
                    <button
                      className="settings-primary-link"
                      onClick={() => setSettingsTab("connectors")}
                    >
                      <Icon name="settings" size={15} />
                      打开 Agent 接入管理
                    </button>
                  </section>
                )}
                {settingsTab === "routing" && (
                  <section className="settings-page">
                    <p className="eyebrow">ROUTING COMPASS</p>
                    <h3>什么时候单 Agent，什么时候协作？</h3>
                    <div className="routing-rule-list">
                      <article>
                        <strong>单 Agent</strong>
                        <p>目标集中、依赖少、无独立事实核验要求、失败影响较低。</p>
                        <span>例：改一句文案、解释代码、生成一个明确格式。</span>
                      </article>
                      <article>
                        <strong>多 Agent</strong>
                        <p>跨研究与执行、共享多个资产、需要独立验收，或包含发布、迁移、权限等风险。</p>
                        <span>例：调研后写文章、重构并测试、发布前事实审校。</span>
                      </article>
                      <article>
                        <strong>中枢判断</strong>
                        <p>默认推荐。中枢读取目标、风险和连接器能力，生成可编辑 DAG，并说明理由。</p>
                        <span>创建前仍由你确认，不会自动启动付费调用。</span>
                      </article>
                    </div>
                  </section>
                )}
                {settingsTab === "layout" && (
                  <section className="settings-page">
                    <p className="eyebrow">LAYOUT</p>
                    <h3>工作台布局</h3>
                    <p>主界面两条竖向分隔线可以直接拖动，尺寸会保存在本机。</p>
                    <label className="layout-control">
                      <span>左侧任务栏：{Math.round(leftPanelWidth)}px</span>
                      <input
                        type="range"
                        min="210"
                        max="380"
                        value={leftPanelWidth}
                        onChange={(event) =>
                          setLeftPanelWidth(Number(event.target.value))
                        }
                      />
                    </label>
                    <label className="layout-control">
                      <span>右侧产物栏：{Math.round(rightPanelWidth)}px</span>
                      <input
                        type="range"
                        min="300"
                        max="620"
                        value={rightPanelWidth}
                        onChange={(event) =>
                          setRightPanelWidth(Number(event.target.value))
                        }
                      />
                    </label>
                    <button className="secondary-action" onClick={resetLayout}>
                      恢复默认布局
                    </button>
                  </section>
                )}
                {settingsTab === "connectors" && (
                  <div className="connector-layout">
              <aside className="connector-list">
                {dashboard.agents.map((agent) => (
                  <button
                    key={agent.id}
                    className={connectorDraft?.id === agent.id ? "is-active" : ""}
                    onClick={() => {
                      setConnectorDraft({ ...agent });
                      setCredentialSecret("");
                    }}
                  >
                    <AgentMark agent={agent.id} probe={agent} small />
                    <span>
                      <strong>{agent.name}</strong>
                      <small>
                        {agent.transport} · {agent.version}
                      </small>
                    </span>
                    <i className={agent.online ? "online" : "offline"} />
                  </button>
                ))}
                <div className="connector-add">
                  <button onClick={() => setConnectorDraft(newConnector("cli"))}>
                    + CLI
                  </button>
                  <button
                    onClick={() => setConnectorDraft(newConnector("openai_chat"))}
                  >
                    + API
                  </button>
                  <button onClick={() => setConnectorDraft(newConnector("gateway"))}>
                    + 网关
                  </button>
                </div>
              </aside>
              <div className="connector-editor">
                {connectorDraft ? (
                  <>
                    <div className="connector-form-grid">
                      <label>
                        <span>名称</span>
                        <input
                          value={connectorDraft.name}
                          onChange={(event) =>
                            setConnectorDraft({
                              ...connectorDraft,
                              name: event.target.value,
                            })
                          }
                        />
                      </label>
                      <label>
                        <span>接入方式</span>
                        <select
                          value={connectorDraft.transport}
                          onChange={(event) =>
                            setConnectorDraft({
                              ...connectorDraft,
                              transport: event.target.value as Transport,
                            })
                          }
                        >
                          <option value="cli">CLI Agent</option>
                          <option value="openai_chat">OpenAI 兼容 API</option>
                          <option value="gateway">统管网关</option>
                        </select>
                      </label>
                      <label>
                        <span>Provider</span>
                        <input
                          value={connectorDraft.provider}
                          onChange={(event) =>
                            setConnectorDraft({
                              ...connectorDraft,
                              provider: event.target.value,
                            })
                          }
                        />
                      </label>
                      <label>
                        <span>角色说明</span>
                        <input
                          value={connectorDraft.role}
                          onChange={(event) =>
                            setConnectorDraft({
                              ...connectorDraft,
                              role: event.target.value,
                            })
                          }
                        />
                      </label>
                    </div>
                    {connectorDraft.transport === "cli" ? (
                      <>
                        <label>
                          <span>CLI 命令或绝对路径</span>
                          <input
                            value={connectorDraft.command ?? ""}
                            onChange={(event) =>
                              setConnectorDraft({
                                ...connectorDraft,
                                command: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          <span>参数模板（每行一个参数）</span>
                          <textarea
                            rows={6}
                            value={connectorDraft.argsTemplate.join("\n")}
                            onChange={(event) =>
                              setConnectorDraft({
                                ...connectorDraft,
                                argsTemplate: event.target.value.split("\n"),
                              })
                            }
                            placeholder={"agent\n--message\n{prompt}\n--json"}
                          />
                        </label>
                      </>
                    ) : (
                      <>
                        <label>
                          <span>Chat Completions Endpoint</span>
                          <input
                            value={connectorDraft.endpoint ?? ""}
                            onChange={(event) =>
                              setConnectorDraft({
                                ...connectorDraft,
                                endpoint: event.target.value,
                              })
                            }
                          />
                        </label>
                        <div className="connector-form-grid">
                          <label>
                            <span>Model</span>
                            <input
                              value={connectorDraft.model ?? ""}
                              onChange={(event) =>
                                setConnectorDraft({
                                  ...connectorDraft,
                                  model: event.target.value,
                                })
                              }
                            />
                          </label>
                          <label>
                            <span>Keychain 引用</span>
                            <input
                              value={connectorDraft.credentialRef ?? ""}
                              onChange={(event) =>
                                setConnectorDraft({
                                  ...connectorDraft,
                                  credentialRef: event.target.value,
                                })
                              }
                            />
                          </label>
                        </div>
                        <label>
                          <span>API Key（仅写入 macOS Keychain）</span>
                          <input
                            type="password"
                            value={credentialSecret}
                            onChange={(event) => setCredentialSecret(event.target.value)}
                            placeholder="留空表示不修改"
                          />
                        </label>
                      </>
                    )}
                    <label>
                      <span>能力标签（逗号分隔）</span>
                      <input
                        value={connectorDraft.capabilities.join(", ")}
                        onChange={(event) =>
                          setConnectorDraft({
                            ...connectorDraft,
                            capabilities: event.target.value
                              .split(",")
                              .map((item) => item.trim())
                              .filter(Boolean),
                          })
                        }
                      />
                    </label>
                    <div className="connector-editor-actions">
                      {!connectorDraft.builtin && connectorDraft.id && (
                        <button
                          className="danger-action"
                          onClick={() => deleteConnectorConfig(connectorDraft)}
                        >
                          删除自定义连接器
                        </button>
                      )}
                      <button
                        className="secondary-action"
                        onClick={() => toggleConnector(connectorDraft)}
                      >
                        {connectorDraft.enabled ? "停用" : "启用"}
                      </button>
                      <button
                        className="primary-action"
                        onClick={saveConnectorConfig}
                        disabled={!connectorDraft.name.trim()}
                      >
                        保存并重新检测
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="connector-empty">
                    选择一个预设进行配置，或新建 CLI / API / 网关连接器。
                  </div>
                )}
              </div>
            </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {artifactViewer && (
        <div
          className="modal-layer"
          onMouseDown={() => setArtifactViewer(undefined)}
        >
          <section
            className="artifact-reader"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header>
              <div>
                <p className="eyebrow">FULL OUTPUT</p>
                <h2>{artifactViewer.title}</h2>
                <span>
                  {agentById.get(artifactViewer.agent)?.name ?? artifactViewer.agent}
                  {" · "}
                  {statusLabel(artifactViewer.status)}
                  {" · "}
                  {formatTime(
                    artifactViewer.completedAt ?? artifactViewer.startedAt,
                  )}
                </span>
              </div>
              <button
                className="modal-close"
                onClick={() => setArtifactViewer(undefined)}
              >
                <Icon name="close" />
              </button>
            </header>
            <section className="artifact-reader-brief">
              <strong>任务说明</strong>
              <p>{artifactViewer.instruction}</p>
            </section>
            <pre className="artifact-reader-content">
              {artifactViewer.output ??
                artifactViewer.error ??
                "当前任务还没有文本产物。"}
            </pre>
            {extractPaths(artifactViewer.output).length > 0 && (
              <div className="artifact-reader-paths">
                {extractPaths(artifactViewer.output).map((path) => (
                  <span key={path}>
                    <Icon name="file" size={13} />
                    {path}
                  </span>
                ))}
              </div>
            )}
            <footer>
              <button
                className="secondary-action"
                onClick={() =>
                  copyText(
                    artifactViewer.output ?? artifactViewer.error ?? "",
                    `artifact-${artifactViewer.id}`,
                  )
                }
              >
                <Icon name="copy" size={14} />
                {copiedId === `artifact-${artifactViewer.id}`
                  ? "已复制"
                  : "复制全文"}
              </button>
              {artifactViewer.output && (
                <button
                  className="primary-action"
                  onClick={() => {
                    const task = artifactViewer;
                    setArtifactViewer(undefined);
                    setWritebackTask(task);
                    setWritebackPath(
                      `02-系统架构/AgentHub-任务写回/${new Date()
                        .toISOString()
                        .slice(0, 10)}-${task.id.slice(0, 8)}.md`,
                    );
                    setWritebackPreview(
                      dashboard.writebackProposals.find(
                        (proposal) =>
                          proposal.taskId === task.id &&
                          proposal.status === "pending",
                      ),
                    );
                  }}
                >
                  <Icon name="file" size={14} />
                  创建 Obsidian 写回提案
                </button>
              )}
            </footer>
          </section>
        </div>
      )}

      {writebackTask && (
        <div
          className="modal-layer"
          onMouseDown={() => {
            setWritebackTask(undefined);
            setWritebackPreview(undefined);
          }}
        >
          <section
            className="writeback-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setWritebackTask(undefined)}
            >
              <Icon name="close" />
            </button>
            <p className="eyebrow">OBSIDIAN WRITEBACK</p>
            <h2>预览并批准写回</h2>
            <p>默认标记为“未验证”。只有点击批准后才会写入，不覆盖已有文件。</p>
            {!writebackPreview ? (
              <>
                <label>
                  <span>Obsidian 内相对路径</span>
                  <input
                    value={writebackPath}
                    onChange={(event) => setWritebackPath(event.target.value)}
                  />
                </label>
                <pre>{writebackTask.output}</pre>
                <div className="modal-actions">
                  <button
                    className="primary-action"
                    onClick={() => createWriteback(writebackTask)}
                    disabled={!writebackPath.trim()}
                  >
                    生成提案
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="writeback-summary">
                  <span>目标：{writebackPreview.targetPath}</span>
                  <span>状态：{writebackPreview.evidenceStatus}</span>
                  <span>
                    已有文件：
                    {writebackPreview.existingContent ? "存在" : "不存在"}
                  </span>
                </div>
                <pre>{writebackPreview.content}</pre>
                <div className="modal-actions">
                  <button
                    className="secondary-action"
                    onClick={() => decideWriteback(writebackPreview, false)}
                  >
                    拒绝
                  </button>
                  <button
                    className="primary-action"
                    onClick={() => decideWriteback(writebackPreview, true)}
                  >
                    批准写入
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default App;
