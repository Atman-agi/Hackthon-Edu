import type { CloudflareEnv, SessionState } from '@/types/state';
import { generateArtifacts, planNext } from './planner';

type GeneratedCard = { title: string; rationale: string; content: { heading: string; detail: string }[] };

async function callDeepSeek(env: CloudflareEnv, payload: unknown) {
  const key = env.DEEPSEEK_API_KEY || env.AI_API_KEY;
  const base = (env.AI_BASE_URL || env.AI_GATEWAY_URL || 'https://api.deepseek.com').replace(/\/$/, '');
  const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        signal: AbortSignal.timeout(45000),
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!response.ok) throw new Error(`DeepSeek HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
      const result = await response.json() as { choices?: { message?: { content?: string } }[] };
      const content = result.choices?.[0]?.message?.content?.trim();
      if (!content) throw new Error('DeepSeek returned empty content');
      return content;
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 300));
    }
  }
  throw lastError;
}

export async function generate(env: CloudflareEnv, state: SessionState, plan: ReturnType<typeof planNext>) {
  const cards = generateArtifacts(state.intent, plan);
  const key = env.DEEPSEEK_API_KEY || env.AI_API_KEY;
  if (!key) return cards;
  const model = env.AI_MODEL || 'deepseek-flash';
  const system = `你是 ClassCanvas 的教学设计助手。根据教师意图、当前周次计划、学情反馈和往周材料，生成可直接执行的中文结构化教学材料。
只输出 JSON 对象，格式示例：
{"cards":[{"title":"卡片标题","rationale":"简要设计理由","content":[{"heading":"要点标题","detail":"具体可执行内容"}]}]}
cards 必须恰好有 4 项，顺序固定：知识结构、课件大纲、活动设计、练习清单。每张卡片 content 有 2 至 6 项。结合学段、学科、难度、风格、约束、学情反馈与往周进度，避免空泛。rationale 仅给简明设计依据，不输出内部思考过程。`;
  const content = await callDeepSeek(env, {
    model,
    response_format: { type: 'json_object' },
    max_tokens: 6000,
    thinking: { type: 'disabled' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: JSON.stringify({ intent: state.intent, plan, feedback: state.feedback, previous: state.artifacts.slice(0, 8).map(a => ({ week: a.week, type: a.type, title: a.title })) }) }
    ]
  });
  let parsed: { cards?: Partial<GeneratedCard>[] };
  try { parsed = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, '')); }
  catch { throw new Error('模型返回的 JSON 无法解析，请重试。'); }
  if (!Array.isArray(parsed.cards) || parsed.cards.length !== cards.length) throw new Error('模型返回的材料数量无效。');
  return cards.map((card, i) => {
    const { title, rationale, content: items } = parsed.cards![i] || {};
    if (typeof title !== 'string' || typeof rationale !== 'string' || !Array.isArray(items) || !items.length || items.length > 12 || !items.every(item => typeof item?.heading === 'string' && typeof item?.detail === 'string')) throw new Error('模型返回的卡片格式无效。');
    return { ...card, title: title.slice(0, 180), rationale: rationale.slice(0, 1000), content: items.map(item => ({ heading: item.heading.slice(0, 180), detail: item.detail.slice(0, 2000) })) };
  });
}
