import { getCloudflareContext } from "@opennextjs/cloudflare";
import { load } from "@/lib/db/queries";
import type { CloudflareEnv } from "@/types/state";
import { advance, commit, record } from "@/lib/agent/state-machine";
import { driveNextTask } from "@/lib/agent/tasks";
import { planNext } from "@/lib/agent/planner";
import { download } from "@/lib/export/markdown";
import type { Intent } from "@/types/state";

const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const validId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const text = (x: unknown, max: number) =>
  typeof x === "string" ? x.trim().slice(0, max) : "";

export const api = (action: string) => async (request: Request) => {
  try {
    let body: Record<string, unknown> = {};
    if (request.method === "POST") {
      const reader = request.body?.getReader();
      if (!reader) return reply({ error: "缺少请求内容。" }, 400);
      const decoder = new TextDecoder();
      let raw = "",
        bytes = 0;
      while (true) {
        const data = await reader.read();
        if (data.done) break;
        bytes += data.value.length;
        if (bytes > 128000) {
          await reader.cancel();
          return reply({ error: "请求内容过长。" }, 413);
        }
        raw += decoder.decode(data.value, { stream: true });
      }
      try {
        body = JSON.parse(raw + decoder.decode());
        if (!body || typeof body !== "object" || Array.isArray(body))
          throw new Error();
      } catch {
        return reply({ error: "请求格式无效。" }, 400);
      }
    }
    const url = new URL(request.url);
    const id =
      request.headers.get("X-ClassCanvas-Session") ||
      url.searchParams.get("sessionId") ||
      "";
    if (!validId.test(id)) return reply({ error: "无效的工作台会话。" }, 400);
    const env = getCloudflareContext().env as CloudflareEnv;
    const { state, version } = await load(env.DB, id);
    if (action === "state") return reply(state);
    if (action === "history")
      return reply({
        events: state.events,
        artifacts: state.artifacts.map(
          ({ id, title, type, week, createdAt }) => ({
            id,
            title,
            type,
            week,
            createdAt,
          }),
        ),
      });
    if (action === "plan")
      return reply(
        state.progress.completed >= state.intent.weeks
          ? { complete: true }
          : planNext(state.intent, state.progress, state.feedback),
      );
    if (action === "tasks") {
      if (request.method === "GET")
        return reply({
          tasks: state.tasks || [],
          progress: state.progress,
          intent: state.intent,
        });
      try {
        const result = await driveNextTask(env, state);
        await commit(env.DB, state, version);
        return reply({ state, ...result });
      } catch (error) {
        console.error(
          "task_drive_failed",
          error instanceof Error ? error.name : "unknown",
        );
        try {
          await commit(env.DB, state, version);
        } catch {
          /* 保留失败状态即可 */
        }
        return reply(
          { error: "Agent 任务执行未完成，请稍后重试。", state },
          500,
        );
      }
    }
    if (action === "export")
      return await download(
        env,
        state,
        url.searchParams.get("format") || "md",
        version,
      );
    if (action === "generate") {
      if (state.progress.completed >= state.intent.weeks)
        return reply({ error: "所有阶段已生成。" }, 409);
      const encoder = new TextEncoder();
      let cancelled = false;
      const stream = new ReadableStream({
        start(controller) {
          const emit = (event: object) => {
            if (!cancelled)
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
              );
          };
          return advance(
            env,
            id,
            body.simulate === true ? "模拟推进" : "手动生成",
            emit,
          )
            .catch((error) => {
              console.error(
                "generation_failed",
                error instanceof Error ? error.name : "unknown",
              );
              emit({ type: "error", text: "生成未完成，请刷新工作台后重试。" });
            })
            .finally(() => {
              if (!cancelled) controller.close();
            });
        },
        cancel() {
          cancelled = true;
        },
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-store, no-transform",
        },
      });
    }
    if (action === "intent") {
      if (!body.intent || typeof body.intent !== "object")
        return reply({ error: "请填写教学意图。" }, 400);
      const data = body.intent as Record<string, unknown>;
      const intent: Intent = {
        subject: text(data.subject, 80),
        grade: text(data.grade, 80),
        topic: text(data.topic, 120),
        goals: text(data.goals, 2000),
        weeks: Number(data.weeks),
        difficulty: text(data.difficulty, 100),
        style: text(data.style, 100),
        constraints: text(data.constraints, 1000),
        automatic: data.automatic === true,
      };
      if (
        !intent.subject ||
        !intent.grade ||
        !intent.topic ||
        !intent.goals.split(/[；;\n]+/).some((x) => x.trim()) ||
        !Number.isInteger(intent.weeks) ||
        intent.weeks < 1 ||
        intent.weeks > 52 ||
        intent.weeks < state.progress.completed
      )
        return reply(
          {
            error:
              "请填写学科、学段、主题和目标；周期须为 1–52 周，且不少于已生成周数。",
          },
          400,
        );
      state.intent = intent;
      record(
        state,
        "意图调整",
        "已保存教学意图并重新对齐后续计划，保留已生成材料。",
      );
    } else if (action === "feedback") {
      const feedback = text(body.feedback, 2000);
      if (!feedback) return reply({ error: "请填写学情反馈。" }, 400);
      state.feedback = feedback;
      record(state, "学情反馈", `已纳入反馈：${feedback}`);
    } else if (action === "revise") {
      const card = state.artifacts.find((a) => a.id === body.artifactId);
      if (!card) return reply({ error: "未找到材料。" }, 404);
      if (body.operation === "restore") {
        if (!card.previous) return reply({ error: "暂无可恢复版本。" }, 409);
        Object.assign(card, card.previous, {
          previous: undefined,
          confirmed: false,
        });
      } else if (body.operation === "confirm") card.confirmed = true;
      else {
        const title = text(body.title, 180);
        const content =
          Array.isArray(body.content) && body.content.length <= 30
            ? body.content.map((item) => ({
                heading: text(item?.heading, 180),
                detail: text(item?.detail, 4000),
                ...(Array.isArray(item?.bullets) && item.bullets.length
                  ? {
                      bullets: item.bullets
                        .slice(0, 10)
                        .map((bullet: unknown) => text(bullet, 400))
                        .filter(Boolean),
                    }
                  : {}),
                ...(text(item?.note, 1200)
                  ? { note: text(item?.note, 1200) }
                  : {}),
              }))
            : [];
        if (
          !title ||
          !content.length ||
          content.some((item) => !item.heading || !item.detail)
        )
          return reply({ error: "请填写标题和卡片内容。" }, 400);
        card.previous = { title: card.title, content: card.content };
        Object.assign(card, { title, content, confirmed: false });
      }
      record(
        state,
        "材料版本",
        `${body.operation === "restore" ? "已回退" : body.operation === "confirm" ? "已确认" : "已修改"}「${card.title}」。`,
      );
    }
    await commit(
      env.DB,
      state,
      version,
      action === "revise" || action === "feedback",
    );
    return reply({
      message:
        action === "feedback"
          ? "已根据反馈更新下一阶段计划，现有材料保持不变。"
          : "已保存。",
      state,
    });
  } catch (error) {
    console.error(
      "api_failed",
      action,
      error instanceof Error ? `${error.name}: ${error.message}` : "unknown",
    );
    return reply(
      {
        error: "操作未完成。请刷新后重试；若持续失败，请检查数据库迁移和绑定。",
      },
      500,
    );
  }
};
