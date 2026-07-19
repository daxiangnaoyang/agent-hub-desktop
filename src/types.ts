export type AgentId = string;
export type RoutingMode = "auto" | "single" | "multi";
export type Transport = "cli" | "openai_chat" | "gateway";
export type TaskStatus =
  | "ready"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "interrupted";

export interface AgentProbe {
  id: AgentId;
  name: string;
  provider: string;
  transport: Transport;
  role: string;
  color: string;
  enabled: boolean;
  command?: string;
  argsTemplate: string[];
  endpoint?: string;
  model?: string;
  credentialRef?: string;
  capabilities: string[];
  online: boolean;
  version: string;
  binary?: string;
  builtin: boolean;
}

export interface Workstream {
  id: string;
  objective: string;
  cwd: string;
  status: string;
  createdAt: string;
  routingMode: RoutingMode;
  routeReason: string;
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

export interface RouteStage {
  connectorId: string;
  title: string;
  instruction: string;
  dependencies: number[];
}

export interface RoutePlan {
  mode: RoutingMode;
  reason: string;
  stages: RouteStage[];
}

export interface WritebackProposal {
  id: string;
  workstreamId: string;
  taskId: string;
  targetPath: string;
  mode: "create" | "append";
  evidenceStatus: "fact" | "inference" | "unverified";
  content: string;
  existingContent?: string;
  status: "pending" | "applied" | "rejected";
  createdAt: string;
  appliedAt?: string;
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
  writebackProposals: WritebackProposal[];
  defaultWorkspace: string;
}
