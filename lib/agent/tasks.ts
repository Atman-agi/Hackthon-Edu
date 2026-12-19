import type { AgentTask, CloudflareEnv, SessionState } from "@/types/state";
import { advanceState } from "./state-machine";

const stamp = () => new Date().toISOString();

export function ensureTasks(state: SessionState) {
  if (!Array.isArray(state.tasks)) state.tasks = [];
  return state.tasks;
}

export function addTask(
  state: SessionState,
  task: Pick<AgentTask, "title" | "kind" | "status"> &
    Partial<Pick<AgentTask, "detail" | "week">>,
) {
  const tasks = ensureTasks(state);
  const now = stamp();
  const item: AgentTask = {
    id: crypto.randomUUID(),
    title: task.title,
    detail: task.detail,
    kind: task.kind,
    week: task.week,
    status: task.status,
    createdAt: now,
    updatedAt: now,
  };
  tasks.push(item);
  state.tasks = tasks.slice(-60);
  return item;
}

export function startTask(task: AgentTask) {
  task.status = "running";
  task.updatedAt = stamp();
}

export function finishTask(task: AgentTask, detail?: string) {
  task.status = "done";
  if (detail) task.detail = detail;
  task.updatedAt = stamp();
}

export function failTask(task: AgentTask, detail?: string) {
  task.status = "failed";
  if (detail) task.detail = detail;
  task.updatedAt = stamp();
}

export async function driveNextTask(env: CloudflareEnv, state: SessionState) {
  const tasks = ensureTasks(state);
  const task = tasks.find((item) => item.status === "pending");
  if (!task) return { task: null, done: true };
  startTask(task);
  try {
    if (task.kind === "generate") {
      if (state.progress.completed >= state.intent.weeks) {
        finishTask(task, "单元已全部生成。");
      } else {
        const week = state.progress.completed + 1;
        task.week = week;
        task.title = `生成第 ${week} 周教学材料`;
        await advanceState(env, state, "Agent 自动推进");
        finishTask(task);
      }
    } else {
      finishTask(task);
    }
  } catch (error) {
    failTask(task, "执行未完成，请稍后重试。");
    throw error;
  }
  return { task, done: !tasks.some((item) => item.status === "pending") };
}
