export type AgentId = "codex" | "hermes" | "claude";
export type TaskStatus =
  | "ready"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export interface AgentProbe {
  id: AgentId;
  name: string;
  role: string;
  color: string;
  online: boolean;
  version: string;
  binary?: string;
}

export interface Workstream {
  id: string;
  objective: string;
  cwd: string;
  status: string;
  createdAt: string;
}

export interface Task {
  id: string;
  workstreamId: string;
  title: string;
  instruction: string;
  agent: AgentId;
  status: TaskStatus;
  position: number;
  dependencies: string[];
  output?: string;
  error?: string;
  runId?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface RunEvent {
  id: string;
  taskId: string;
  runId: string;
  agent: AgentId;
  kind: string;
  message: string;
  createdAt: string;
}

export interface SendMessageInput {
  workstreamId: string;
  taskId: string;
  content: string;
}

export interface Dashboard {
  agents: AgentProbe[];
  workstreams: Workstream[];
  tasks: Task[];
  events: RunEvent[];
  defaultWorkspace: string;
}
