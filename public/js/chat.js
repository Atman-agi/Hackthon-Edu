import { esc as e, icon } from "./common/utils.js?v=4";

export function chatPanel(state) {
  const messages = state.chatMessages || [];
  return `<section class="chatbox" id="agent-chat"><div class="chathead"><span class="chatavatar">${icon("spark")}</span><div><strong>和 ClassCanvas 对话</strong><small>描述目标、上传课程材料，或直接告诉 Agent 下一步怎么做</small></div><span class="model-pill">DEEPSEEK · V4.1</span></div>
 <div class="chatmessages" id="chatmessages" aria-live="polite" aria-relevant="additions">${messages.length ? messages.map((m) => `<article class="message ${m.role === "user" ? "from-user" : "from-agent"}"><div class="message-label">${m.role === "user" ? "你" : "ClassCanvas"} <time>${new Date(m.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</time></div><div class="message-copy">${e(m.content)}</div>${m.files?.length ? `<div class="attachment-list">${m.files.map((f) => `<span class="file-chip">${icon(fileIcon(f.mime))}${e(f.name)}</span>`).join("")}</div>` : ""}${m.questions?.length ? `<div class="quick-prompts">${m.questions.map((q) => `<button type="button" data-go="ask:${encodeURIComponent(q)}">${e(q)} ${icon("next")}</button>`).join("")}</div>` : ""}</article>`).join("") : `<div class="chat-welcome"><div class="welcome-icon">${icon("spark")}</div><div><h2>你好，我是你的教学设计 Agent</h2><p>你可以用自然语言描述想做什么，不必先填写复杂表单。上传课标、教案或课堂资料，我会先读内容，再和你一起规划。</p></div><div class="chat-suggestions">${["帮我规划一个四周单元", "根据这份课标提炼学习目标", "学生对核心概念掌握不牢，帮我调整后续计划", "生成下一阶段的备课材料"].map((q, i) => `<button type="button" data-go="ask:${encodeURIComponent(q)}"><span>${icon(["calendar", "book", "activity", "spark"][i])}</span>${e(q)}${icon("next")}</button>`).join("")}</div></div>`}</div>
 <div class="pending-files" id="pending-files"></div><form class="composer" id="chat-form"><label class="attach-button" title="添加课标、教案、讲义或课堂资料"><input id="chat-files" type="file" class="file-input" aria-label="添加教学资料" multiple accept=".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/csv,image/png,image/jpeg,image/webp">${icon("plus")}<span>添加资料</span></label><textarea id="chat-input" name="message" rows="2" maxlength="4000" placeholder="例如：把这个单元拆成 4 周，每周 2 课时，先建立核心概念再做探究活动…"></textarea><button class="send-button" type="submit" title="发送消息">${icon("next")}</button></form><div class="composer-foot"><span>PDF、DOCX、TXT、MD、CSV，或 PNG / JPG 图片 · 最多 4 个文件</span><kbd>Enter 发送 · Shift + Enter 换行</kbd></div></section>`;
}
function fileIcon(mime) {
  return mime === "application/pdf"
    ? "paper"
    : mime.startsWith("image/")
      ? "activity"
      : mime.endsWith("wordprocessingml.document")
        ? "book"
        : "paper";
}
