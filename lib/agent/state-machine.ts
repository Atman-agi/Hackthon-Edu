import type { D1Database } from "@cloudflare/workers-types";
import { load, save } from "@/lib/db/queries";
import { planNext } from "./planner";
import { generate } from "./generator";
import type { CloudflareEnv, SessionState } from "@/types/state";

const weekMs = 604800000;
export function align(state: SessionState) {
  const { intent, progress, feedback } = state;
  const complete = progress.completed >= intent.weeks;
  const plan = planNext(intent, progress, feedback);
  state.progress = {
    ...progress,
    total: intent.weeks,
    week: plan.week,
    stage: complete ? "设计完成" : plan.stage,
    nextTask: complete ? undefined : plan.focus,
  };
}
export function record(state: SessionState, kind: string, message: string) {
  state.events = [
    { kind, message, createdAt: new Date().toISOString() },
    ...state.events,
  ].slice(0, 60);
}
export async function commit(
  db: D1Database,
  state: SessionState,
  version: number,
  preserveDue = false,
) {
  align(state);
  const prior =
    preserveDue && version
      ? await db
          .prepare("SELECT due FROM canvases WHERE id=? AND version=?")
          .bind(state.sessionId, version)
          .first<{ due: number | null }>()
      : null;
  const due =
    state.intent.automatic && state.progress.completed < state.intent.weeks
      ? preserveDue
        ? (prior?.due ?? Date.now() + weekMs)
        : Date.now() + weekMs
      : null;
  await save(db, state, version, due);
}
export async function advanceState(
  env: CloudflareEnv,
  state: SessionState,
  source: string,
  emit: (event: object) => void = () => {},
) {
  if (state.progress.completed >= state.intent.weeks)
    throw new Error("所有阶段已生成。");
  const plan = planNext(state.intent, state.progress, state.feedback);
  emit({ type: "analysis", text: plan.reason });
  emit({ type: "plan", text: `第 ${plan.week} 周｜${plan.focus}` });
  const artifacts = await generate(env, state, plan);
  state.artifacts.unshift(...artifacts);
  state.progress.completed = plan.week;
  state.feedback = "";
  record(
    state,
    source,
    `第 ${plan.week} 周：${plan.focus}；已生成 ${artifacts.length} 类材料。`,
  );
  for (const artifact of artifacts) emit({ type: "artifact", artifact });
  return artifacts;
}
export async function advance(
  env: CloudflareEnv,
  id: string,
  source: string,
  emit: (event: object) => void = () => {},
  cutoff?: number,
) {
  if (
    cutoff !== undefined &&
    !(await env.DB.prepare("SELECT id FROM canvases WHERE id=? AND due<=?")
      .bind(id, cutoff)
      .first())
  )
    return;
  const { state, version } = await load(env.DB, id);
  if (
    cutoff !== undefined &&
    !(await env.DB.prepare(
      "SELECT id FROM canvases WHERE id=? AND version=? AND due<=?",
    )
      .bind(id, version, cutoff)
      .first())
  )
    return;
  await advanceState(env, state, source, emit);
  await commit(env.DB, state, version);
  emit({ type: "complete", progress: state.progress });
}
