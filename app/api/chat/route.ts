import { getCloudflareContext } from "@opennextjs/cloudflare";
import { load } from "@/lib/db/queries";
import { advanceState, commit, record } from "@/lib/agent/state-machine";
import { chat } from "@/lib/agent/conversation";
import { prepareFiles } from "@/lib/agent/files";
import { NextResponse } from "next/server";
import type { CloudflareEnv } from "@/types/state";
export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const validId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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
    state.chatMessages ||= [];
    const priorHistory = state.chatMessages
      .slice(-10)
      .map(({ role, content, files }) => ({
        role,
        content: `${content}${files?.length ? `\n附件摘要：${files.map((f) => `${f.name}：${f.excerpt || ""}`).join("\n")}` : ""}`,
      }));
    state.chatMessages.push({
      id: crypto.randomUUID(),
      role: "user",
      content: message || "请阅读附件，并结合当前教学单元给出建议。",
      files: files.map(({ name, mime, size, text }) => ({
        name,
        mime,
        size,
        excerpt: text?.slice(0, 1200),
      })),
      createdAt: new Date().toISOString(),
    });
    const result = await chat(
      env,
      state,
      message || "请阅读附件，并结合当前教学单元给出建议。",
      files,
      priorHistory,
    );
    const applied: string[] = [];
    for (const action of result.actions.slice(0, 3)) {
      if (
        action.type === "intent" &&
        action.intent &&
        typeof action.intent === "object"
      ) {
        const patch = action.intent;
        const intent = { ...state.intent, ...patch };
        if (typeof intent.weeks !== "number" || !Number.isInteger(intent.weeks))
          intent.weeks = state.intent.weeks;
        if (
          intent.weeks < state.progress.completed ||
          intent.weeks > 52 ||
          intent.weeks < 1
        ) {
          intent.weeks = state.intent.weeks;
          applied.push("为保护已生成内容，未应用不兼容的周期修改。");
        } else {
          state.intent = intent;
          applied.push(`已调整单元意图：「${intent.topic}」。`);
          record(
            state,
            "对话调整",
            `通过 Agent 对话调整了「${intent.topic}」的教学意图。`,
          );
        }
      } else if (
        action.type === "feedback" &&
        typeof action.feedback === "string"
      ) {
        state.feedback = action.feedback.trim().slice(0, 2000);
        applied.push("已将课堂反馈加入后续规划。");
        record(
          state,
          "对话反馈",
          `Agent 已纳入课堂反馈：${state.feedback.slice(0, 180)}`,
        );
      } else if (action.type === "generate") {
        if (state.progress.completed >= state.intent.weeks) {
          applied.push("整个单元已生成完毕，没有重复推进。");
          continue;
        }
        const source = action.simulate ? "对话模拟推进" : "对话生成";
        if (action.scope === "all") {
          const firstWeek = state.progress.completed + 1;
          const batchLimit = Math.min(
            state.intent.weeks,
            state.progress.completed + 4,
          );
          while (state.progress.completed < batchLimit)
            await advanceState(env, state, source);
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
          await advanceState(env, state, source);
          applied.push(
            `已生成第 ${state.progress.completed} 周的知识结构、课件大纲、活动设计与练习清单。`,
          );
        }
      }
    }
    if (applied.length) result.reply += `\n\n${applied.join("\n")}`;
    state.chatMessages.push({
      id: crypto.randomUUID(),
      role: "assistant",
      content: result.reply,
      actions: applied,
      questions: result.questions,
      createdAt: new Date().toISOString(),
    });
    state.chatMessages = state.chatMessages.slice(-32);
    if (state.events.length > 60) state.events = state.events.slice(0, 60);
    await commit(env.DB, state, version, true);
    return reply({
      state,
      reply: result.reply,
      questions: result.questions,
      actions: applied,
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
