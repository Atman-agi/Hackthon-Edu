import type { CloudflareEnv, CardItem, SessionState } from "@/types/state";
import { generateArtifacts, planNext } from "./planner";

type GeneratedItem = {
  heading?: unknown;
  detail?: unknown;
  bullets?: unknown;
  note?: unknown;
};
type GeneratedCard = {
  title?: unknown;
  rationale?: unknown;
  content?: GeneratedItem[];
};

async function callDeepSeek(env: CloudflareEnv, payload: unknown) {
  const key = env.DEEPSEEK_API_KEY || env.AI_API_KEY;
  const base = (
    env.AI_BASE_URL ||
    env.AI_GATEWAY_URL ||
    "https://api.deepseek.com"
  ).replace(/\/$/, "");
  const url = base.endsWith("/chat/completions")
    ? base
    : `${base}/chat/completions`;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(120000),
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok)
        throw new Error(
          `DeepSeek HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`,
        );
      const result = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const content = result.choices?.[0]?.message?.content?.trim();
      if (!content) throw new Error("DeepSeek returned empty content");
      return content;
    } catch (error) {
      lastError = error;
      if (attempt === 0)
        await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
  throw lastError;
}

function cleanBullets(value: unknown) {
  const list = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/\r?\n|[；;]/)
      : [];
  const bullets = list
    .filter((item): item is string => typeof item === "string")
    .map((item) =>
      item
        .replace(/^[-•·\d.、)\s]+/, "")
        .trim()
        .slice(0, 360),
    )
    .filter(Boolean)
    .slice(0, 10);
  return bullets.length ? bullets : undefined;
}

export async function generate(
  env: CloudflareEnv,
  state: SessionState,
  plan: ReturnType<typeof planNext>,
) {
  const cards = generateArtifacts(state.intent, plan);
  const key = env.DEEPSEEK_API_KEY || env.AI_API_KEY;
  if (!key) return cards;
  const model = env.AI_MODEL || "deepseek-flash";
  const system = `你是 ClassCanvas 的资深教学设计专家，负责把教师意图转化为可直接落地的详案和可直接放映的课件。输出必须具体、丰富、可执行，拒绝空泛套话和占位式短句。

只输出一个 JSON 对象，不要 Markdown 代码块，格式如下：
{"cards":[{"title":"材料标题","rationale":"设计理由","content":[{"heading":"要点标题","detail":"具体段落","bullets":["要点1","要点2","要点3"],"note":"教师讲解提示或使用建议"}]}]}

cards 必须恰好 4 项，顺序固定：知识结构、课件大纲、活动设计、练习清单。内容密度必须满足：
1. 知识结构：6—8 个知识节点。每个 detail 90—180 个中文字符，说明概念内涵、关系或可观察例证；bullets 恰好 3 条，分别给出教学要点、例子或辨析；note 40—90 字，说明如何讲清或诊断该节点。
2. 课件大纲：10—14 页完整课件。heading 统一为“第 N 页｜页面主题”；每页 detail 100—180 字，交代本页教学情境与推进逻辑；bullets 3—5 条，必须包含具体的讲解要点、案例/数据/提问或活动指令，每条 20—50 字；note 50—120 字，写教师讲解提示、过渡语或互动安排。页面之间要有导入、建构、探究、迁移、总结的清晰递进。
3. 活动设计：6—8 个课堂环节。heading 统一为“环节 N｜环节名称（X 分钟）”；detail 120—200 字，写清活动目标、组织方式、教师动作和学生动作；bullets 3 条，涵盖活动形式、材料/条件、可观察学生产出；note 40—100 字，写差异化或课堂管理建议。总时长与 intent.constraints 一致。
4. 练习清单：8—12 道/项分层练习。heading 使用“一、层次｜题型”式命名；detail 80—180 字，写完整题干或任务情境与设问；bullets 3 条，写参考答案/评分要点、常见错误、使用建议；note 40—100 字，写讲评或分层安排。

每张卡片的 title 必须包含单元主题和用途，例如“水循环与气候变化 · 第 1 周课件大纲”，不能只写“课件大纲”等类型名。每张卡片的 rationale 为 100—180 字，说明设计意图、与学情和前后周的联系。所有内容必须紧扣给定的学科、学段、主题、目标、难度、风格、课堂约束和学情反馈；优先设计真实本地情境、具体问题、数据/材料、师生活动和评价证据。不要重复往周已生成内容，不要输出隐藏思考过程。`;

  const content = await callDeepSeek(env, {
    model,
    response_format: { type: "json_object" },
    max_tokens: 12000,
    thinking: { type: "disabled" },
    messages: [
      { role: "system", content: system },
      {
        role: "user",
        content: JSON.stringify({
          intent: state.intent,
          plan,
          feedback: state.feedback,
          previous: state.artifacts.slice(0, 12).map((artifact) => ({
            week: artifact.week,
            type: artifact.type,
            title: artifact.title,
          })),
        }),
      },
    ],
  });
  let parsed: { cards?: Partial<GeneratedCard>[] };
  try {
    parsed = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new Error("模型返回的 JSON 无法解析，请重试。");
  }
  if (!Array.isArray(parsed.cards) || parsed.cards.length !== cards.length)
    throw new Error("模型返回的材料数量无效。");

  return cards.map((card, i) => {
    const generated = parsed.cards![i] || {};
    const title = generated.title;
    const rationale = generated.rationale;
    const items = generated.content;
    if (
      typeof title !== "string" ||
      !title.trim() ||
      typeof rationale !== "string" ||
      !rationale.trim() ||
      !Array.isArray(items) ||
      !items.length ||
      items.length > 24
    )
      throw new Error("模型返回的卡片格式无效。");
    const content: CardItem[] = items.map((item) => {
      const heading =
        typeof item?.heading === "string" ? item.heading.trim() : "";
      const detail = typeof item?.detail === "string" ? item.detail.trim() : "";
      if (!heading || !detail) throw new Error("模型返回的知识条目格式无效。");
      const result: CardItem = {
        heading: heading.slice(0, 240),
        detail: detail.slice(0, 4000),
      };
      const bullets = cleanBullets(item?.bullets);
      if (bullets) result.bullets = bullets;
      if (typeof item?.note === "string" && item.note.trim())
        result.note = item.note.trim().slice(0, 1500);
      return result;
    });
    return {
      ...card,
      title:
        title.trim() === card.type ||
        title.trim().length <= card.type.length + 1
          ? card.title
          : title.trim().includes(state.intent.topic)
            ? title.trim().slice(0, 180)
            : `${state.intent.topic} · ${title.trim()}`.slice(0, 180),
      rationale: rationale.trim().slice(0, 1500),
      content,
    };
  });
}
