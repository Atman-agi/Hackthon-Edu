import { request } from "./common/api.js";
export async function generate(simulate, notify) {
  const response = await request("generate", { simulate });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "",
    complete = false;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const frames = (buffer + value).split("\n\n");
    buffer = frames.pop();
    for (const frame of frames) {
      if (!frame.startsWith("data: ")) continue;
      const event = JSON.parse(frame.slice(6));
      if (event.type === "error") throw new Error(event.text);
      if (event.type === "complete") complete = true;
      else notify(event.text || `已生成：${event.artifact.title}`);
    }
  }
  if (!complete) throw new Error("连接中断，请刷新确认进度后再试。");
}
