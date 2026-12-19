import type {
  D1Database,
  KVNamespace,
  R2Bucket,
} from "@cloudflare/workers-types";
export interface Intent {
  subject: string;
  grade: string;
  topic: string;
  goals: string;
  weeks: number;
  difficulty: string;
  style: string;
  constraints: string;
  automatic: boolean;
}
export interface Progress {
  week: number;
  completed: number;
  total: number;
  stage: string;
  nextTask?: string;
}
export interface CardItem {
  heading: string;
  detail: string;
  bullets?: string[];
  note?: string;
}
export interface Artifact {
  id: string;
  week: number;
  type: string;
  title: string;
  content: CardItem[];
  rationale: string;
  createdAt: string;
  previous?: { title: string; content: CardItem[] };
  confirmed?: boolean;
}
export interface AgentStep {
  id: string;
  verb: string;
  label: string;
  detail?: string;
  status: "running" | "done" | "failed";
  added?: number;
  removed?: number;
}
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  files?: { name: string; mime: string; size: number; excerpt?: string }[];
  createdAt: string;
  actions?: string[];
  questions?: string[];
  steps?: AgentStep[];
  durationMs?: number;
}
export interface AgentTask {
  id: string;
  title: string;
  detail?: string;
  kind: "intent" | "feedback" | "generate";
  week?: number;
  status: "pending" | "running" | "done" | "failed";
  createdAt: string;
  updatedAt: string;
}
export interface SessionState {
  sessionId: string;
  intent: Intent;
  progress: Progress;
  artifacts: Artifact[];
  events: { kind: string; message: string; createdAt: string }[];
  feedback: string;
  chatMessages?: ChatMessage[];
  tasks?: AgentTask[];
}
export interface CloudflareEnv {
  DB: D1Database;
  CACHE: KVNamespace;
  STORAGE: R2Bucket;
  DEEPSEEK_API_KEY?: string;
  AI_GATEWAY_URL?: string;
  AI_API_KEY?: string;
  AI_BASE_URL?: string;
  AI_MODEL?: string;
}
