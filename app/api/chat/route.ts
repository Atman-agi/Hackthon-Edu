import { getCloudflareContext } from "@opennextjs/cloudflare";
import { load } from "@/lib/db/queries";
import { advanceState, commit, record } from "@/lib/agent/state-machine";
import {
  addTask,
  ensureTasks,
  failTask,
  finishTask,
  startTask,
} from "@/lib/agent/tasks";
import { chatStream } from "@/lib/agent/conversation";
import { prepareFiles } from "@/lib/agent/files";
import { NextResponse } from "next/server";
import type { AgentStep, CloudflareEnv } from "@/types/state";
export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const validId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const clip = (value: string, max = 46) =>
  value.length > max ? `${value.slice(0, max)}…` : value;

export async function POST(request: Request) {
  try {
    let body: { message?: unknown; files?: unknown };
    const reader = request.body?.getReader();
    if (!reader) return reply({ error: "消息内容为空。" }, 400);
    const decoder = new TextDecoder();
    let raw = "",
      size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > 12 * 1024 * 1024) {
        await reader.cancel();
        return reply({ error: "单条消息附件总大小不能超过 8 MB。" }, 413);
      }
      raw += decoder.decode(chunk.value, { stream: true });
    }
    try {
      body = JSON.parse(raw + decoder.decode());
    } catch {
      return reply({ error: "请求格式无效。" }, 400);
    }
    const id = request.headers.get("X-ClassCanvas-Session") || "";
    if (!validId.test(id)) return reply({ error: "无效的工作台会话。" }, 400);
    const message =
      typeof body.message === "string"
        ? body.message.trim().slice(0, 4000)
        : "";
    const files = await prepareFiles(body.files);
    if (!message && !files.length)
      return reply({ error: "请输入消息或添加附件。" }, 400);
    const env = getCloudflareContext().env as CloudflareEnv;
    const { state, version } = await load(env.DB, id);
    const chatMessages = (state.chatMessages ||= []);
    const userText = message || "请阅读附件，并结合当前教学单元给出建议。";
    const priorHistory = chatMessages
      .slice(-10)
      .map(({ role, content, files }) => ({
        role,
        content: `${content}${files?.length ? `\n附件摘要：${files.map((f) => `${f.name}：${f.excerpt || ""}`).join("\n")}` : ""}`,
      }));
    chatMessages.push({
      id: crypto.randomUUID(),
      role: "user",
      content: userText,
      files: files.map(({ name, mime, size, text }) => ({
        name,
        mime,
        size,
        excerpt: text?.slice(0, 1200),
      })),
      createdAt: new Date().toISOString(),
    });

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
        (async () => {
          const startedAt = Date.now();
          const steps: AgentStep[] = [];
          const startStep = (verb: string, label: string, detail?: string) => {
            const step: AgentStep = {
              id: crypto.randomUUID(),
              verb,
              label,
              detail,
              status: "running",
            };
            steps.push(step);
            emit({ type: "step", step: { ...step } });
            return step;
          };
          const updateStep = (step: AgentStep, patch: Partial<AgentStep>) => {
            Object.assign(step, patch);
            emit({ type: "step", step: { ...step } });
          };
          try {
            const read = startStep(
              "读取",
              files.length ? `教师消息与 ${files.length} 个附件` : "教师消息",
            );
            updateStep(read, { status: "done" });
            const think = startStep("思考", "分析教学任务与工作台状态");
            const result = await chatStream(
              env,
              state,
              userText,
              files,
              priorHistory,
              (event) => {
                if (event.type === "delta")
                  emit({ type: "delta", text: event.text });
              },
            );
            updateStep(think, { status: "done" });
            ensureTasks(state);
            const applied: string[] = [];

            const generateWeek = async (
              week: number,
              task: ReturnType<typeof addTask>,
              source: string,
            ) => {
              startTask(task);
              let generateStep: AgentStep | null = null;
              const ensureGenerateStep = () =>
                (generateStep ||= startStep(
                  "生成",
                  `第 ${week} 周教学材料`,
                ));
              try {
                await advanceState(env, state, source, (event) => {
                  const data = event as {
                    type?: string;
                    text?: string;
                    artifact?: {
                      type: string;
                      title: string;
                      content?: unknown[];
                    };
                  };
                  if (data.type === "analysis" && data.text) {
                    const sub = startStep(
                      "分析",
                      "学情与教学进度",
                      data.text,
                    );
                    updateStep(sub, { status: "done" });
                  } else if (data.type === "plan" && data.text) {
                    const sub = startStep("规划", clip(data.text), data.text);
                    updateStep(sub, { status: "done" });
                    ensureGenerateStep();
                  } else if (data.type === "artifact" && data.artifact) {
                    ensureGenerateStep();
                    const count = Array.isArray(data.artifact.content)
                      ? data.artifact.content.length
                      : 0;
                    const sub = startStep(
                      "写入",
                      data.artifact.type,
                      data.artifact.title,
                    );
                    updateStep(sub, { status: "done", added: count });
                  }
                });
                ensureGenerateStep();
                updateStep(generateStep!, { status: "done" });
                finishTask(task);
              } catch (error) {
                ensureGenerateStep();
                updateStep(generateStep!, {
                  status: "failed",
                  detail: "生成未完成，请稍后重试。",
                });
                failTask(task, "生成未完成，请稍后重试。");
                throw error;
              }
            };

            for (const action of result.actions.slice(0, 3)) {
              if (
                action.type === "intent" &&
                action.intent &&
                typeof action.intent === "object"
              ) {
                const patch = action.intent;
                const intent = { ...state.intent, ...patch };
                const topic = intent.topic || state.intent.topic || "教学单元";
                const task = addTask(state, {
                  title: `明确教学意图：${topic}`,
                  detail: [
                    intent.subject,
                    intent.grade,
                    intent.weeks ? `${intent.weeks} 周` : "",
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  kind: "intent",
                  status: "pending",
                });
                const step = startStep("调整", `教学意图「${topic}」`);
                if (
                  typeof intent.weeks !== "number" ||
                  !Number.isInteger(intent.weeks)
                )
                  intent.weeks = state.intent.weeks;
                if (
                  intent.weeks < state.progress.completed ||
                  intent.weeks > 52 ||
                  intent.weeks < 1
                ) {
                  intent.weeks = state.intent.weeks;
                  applied.push("为保护已生成内容，未应用不兼容的周期修改。");
                  failTask(task, "周期与已生成内容不兼容，未应用修改。");
                  updateStep(step, {
                    status: "failed",
                    detail: "周期与已生成内容不兼容，未应用修改。",
                  });
                } else {
                  state.intent = intent;
                  applied.push(`已调整单元意图：「${intent.topic}」。`);
                  record(
                    state,
                    "对话调整",
                    `通过 Agent 对话调整了「${intent.topic}」的教学意图。`,
                  );
                  finishTask(task);
                  updateStep(step, { status: "done", added: 1 });
                }
              } else if (
                action.type === "feedback" &&
                typeof action.feedback === "string"
              ) {
                const task = addTask(state, {
                  title: "纳入学情反馈并调整后续规划",
                  detail: action.feedback.trim().slice(0, 120),
                  kind: "feedback",
                  status: "pending",
                });
                const step = startStep("更新", "学情反馈与后续规划");
                state.feedback = action.feedback.trim().slice(0, 2000);
                applied.push("已将课堂反馈加入后续规划。");
                record(
                  state,
                  "对话反馈",
                  `Agent 已纳入课堂反馈：${state.feedback.slice(0, 180)}`,
                );
                finishTask(task);
                updateStep(step, { status: "done", added: 1 });
              } else if (action.type === "generate") {
                if (state.progress.completed >= state.intent.weeks) {
                  applied.push("整个单元已生成完毕，没有重复推进。");
                  continue;
                }
                const source = action.simulate
                  ? "对话模拟推进"
                  : "对话生成";
                if (action.scope === "all") {
                  const firstWeek = state.progress.completed + 1;
                  const batchLimit = Math.min(
                    state.intent.weeks,
                    state.progress.completed + 4,
                  );
                  const tasks = new Map<
                    number,
                    ReturnType<typeof addTask>
                  >();
                  for (
                    let week = firstWeek;
                    week <= state.intent.weeks;
                    week++
                  )
                    tasks.set(
                      week,
                      addTask(state, {
                        title: `生成第 ${week} 周教学材料`,
                        detail: "知识结构 · 课件大纲 · 活动设计 · 练习清单",
                        kind: "generate",
                        week,
                        status: "pending",
                      }),
                    );
                  while (state.progress.completed < batchLimit) {
                    const week = state.progress.completed + 1;
                    const task = tasks.get(week);
                    if (task) await generateWeek(week, task, source);
                  }
                  const lastWeek = state.progress.completed;
                  applied.push(
                    firstWeek === lastWeek
                      ? `已生成第 ${lastWeek} 周的知识结构、课件大纲、活动设计与练习清单。`
                      : `已自动完成第 ${firstWeek}—${lastWeek} 周的知识结构、课件大纲、活动设计与练习清单。`,
                  );
                  if (state.progress.completed < state.intent.weeks)
                    result.questions.push(
                      `继续生成剩余 ${state.intent.weeks - state.progress.completed} 周`,
                    );
                } else {
                  const week = state.progress.completed + 1;
                  const task = addTask(state, {
                    title: `生成第 ${week} 周教学材料`,
                    detail: "知识结构 · 课件大纲 · 活动设计 · 练习清单",
                    kind: "generate",
                    week,
                    status: "pending",
                  });
                  await generateWeek(week, task, source);
                  applied.push(
                    `已生成第 ${state.progress.completed} 周的知识结构、课件大纲、活动设计与练习清单。`,
                  );
                }
              }
            }
            if (applied.length) {
              const addition = `\n\n${applied.join("\n")}`;
              result.reply += addition;
              emit({ type: "delta", text: addition });
            }
            const assistantId = crypto.randomUUID();
            chatMessages.push({
              id: assistantId,
              role: "assistant",
              content: result.reply,
              actions: applied,
              questions: result.questions,
              steps: steps.map((step) => ({ ...step })),
              durationMs: Date.now() - startedAt,
              createdAt: new Date().toISOString(),
            });
            state.chatMessages = chatMessages.slice(-32);
            if (state.events.length > 60) state.events = state.events.slice(0, 60);
            await commit(env.DB, state, version, true);
            emit({
              type: "done",
              state,
              reply: result.reply,
              questions: result.questions,
              actions: applied,
              messageId: assistantId,
            });
          } catch (error) {
            for (const step of steps)
              if (step.status === "running")
                updateStep(step, { status: "failed" });
            console.error(
              "chat_failed",
              error instanceof Error
                ? `${error.name}: ${error.message}`
                : "unknown",
            );
            const invalidInput =
              error instanceof Error &&
              /附件|上传|PDF|超过|不支持|空|格式|编码|页，请拆分/.test(
                error.message,
              );
            emit({
              type: "error",
              text: invalidInput ? error.message : "对话未完成，请重试。",
            });
          } finally {
            if (!cancelled) controller.close();
          }
        })();
      },
      cancel() {
        cancelled = true;
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store, no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error(
      "chat_failed",
      error instanceof Error ? `${error.name}: ${error.message}` : "unknown",
    );
    const invalidInput =
      error instanceof Error &&
      /附件|上传|PDF|超过|不支持|空|格式|编码|页，请拆分/.test(error.message);
    const message = invalidInput ? error.message : "对话未完成，请重试。";
    return reply({ error: message }, invalidInput ? 400 : 500);
  }
}
