import type { CloudflareEnv, SessionState } from "@/types/state";
import { buildPresentation } from "./pptx";

export async function download(
  env: CloudflareEnv,
  state: SessionState,
  format: string,
  version: number,
) {
  const { intent, artifacts } = state;
  const ordered = [...artifacts].sort((a, b) => a.week - b.week);
  const types: Record<string, string> = {
    md: "text/markdown; charset=utf-8",
    txt: "text/plain; charset=utf-8",
    json: "application/json; charset=utf-8",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  };
  if (!Object.hasOwn(types, format))
    return Response.json({ error: "不支持的导出格式。" }, { status: 400 });
  const headers = {
    "Content-Type": types[format],
    "Content-Disposition": `attachment; filename="classcanvas.${format}"`,
    "Cache-Control": "no-store",
  };
  const markdown = [
    `# ${intent.topic}`,
    `${intent.subject} · ${intent.grade}`,
    "## 单元目标",
    intent.goals,
    ...ordered.flatMap((artifact) => [
      `## 第 ${artifact.week} 周 · ${artifact.type} · ${artifact.title}`,
      ...artifact.content.map(
        (item) =>
          `### ${item.heading}\n${item.detail}${item.bullets?.length ? `\n${item.bullets.map((bullet) => `- ${bullet}`).join("\n")}` : ""}${item.note ? `\n> 讲解提示：${item.note}` : ""}`,
      ),
      `设计理由：${artifact.rationale}`,
    ]),
  ].join("\n\n");
  if (format === "md") return new Response(markdown, { headers });
  if (format === "txt")
    return new Response(markdown.replace(/^#{1,3} /gm, ""), { headers });
  if (format === "json")
    return new Response(
      JSON.stringify(
        {
          intent,
          progress: state.progress,
          artifacts,
          feedback: state.feedback,
          events: state.events,
        },
        null,
        2,
      ),
      { headers },
    );
  const key = `classcanvas/exports/v3/${state.sessionId}/${version}.pptx`;
  if (version) {
    const hit = await env.STORAGE.get(key);
    if (hit) return new Response(hit.body as ReadableStream, { headers });
  }
  const pptx = buildPresentation(intent, ordered);
  const bytes = (await pptx.write({
    outputType: "arraybuffer",
  })) as ArrayBuffer;
  if (version)
    await env.STORAGE.put(key, bytes, {
      httpMetadata: { contentType: types.pptx },
    });
  return new Response(bytes, { headers });
}
