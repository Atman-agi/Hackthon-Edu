import { request } from "./common/api.js?v=7";
import { esc as e, icon } from "./common/utils.js?v=7";

const $ = (id) => document.getElementById(id);
const storageKey = "classcanvas-session";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const typeOrder = ["知识结构", "课件大纲", "活动设计", "练习清单"];
const typeIcons = {
  知识结构: "map",
  课件大纲: "slides",
  活动设计: "activity",
  练习清单: "paper",
};
const allowedFiles = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/csv",
  "image/png",
  "image/jpeg",
  "image/webp",
]);
let currentId = localStorage.getItem(storageKey) || "";
if (!uuidPattern.test(currentId)) currentId = crypto.randomUUID();
localStorage.setItem(storageKey, currentId);

let state = null;
let sending = false;
let pending = null;
let pendingFiles = [];
let lastError = "";
let toastTimer = null;
let liveTimer = null;
let liveFrame = 0;
let selectedArtifactId = null;
let units = [];
let driving = false;

for (const el of document.querySelectorAll("[data-icon]")) {
  el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon));
}

const landing = $("landing");
const landingSlot = $("landing-slot");
const chatView = $("chat-view");
const thread = $("thread");
const dock = $("dock");
const dockSlot = $("dock-slot");
const composerShell = $("composer-shell");
const composer = $("composer");
const prompt = $("prompt");
const fileInput = $("file-input");
const attachButton = $("attach-button");
const pendingHolder = $("pending-files");
const drawer = $("drawer");
const overlay = $("drawer-overlay");
const searchDialog = $("search-dialog");
const materialDialog = $("material-dialog");
const progressDialog = $("progress-dialog");
const chatTitlePill = $("chat-title-pill");
const scrollBottom = $("scroll-bottom");

function readUnits() {
  try {
    const value = JSON.parse(localStorage.getItem("ccUnits") || "[]");
    return Array.isArray(value)
      ? value.filter((u) => u && typeof u.id === "string")
      : [];
  } catch {
    return [];
  }
}

function readState(id = currentId) {
  return request("state", undefined, id).then((response) => response.json());
}

function unitTitle(unit) {
  return unit?.customTitle || unit?.topic || "未命名单元";
}

function saveUnits(list) {
  units = list.slice(0, 30);
  localStorage.setItem("ccUnits", JSON.stringify(units));
}

function rememberUnit() {
  if (!state || (!state.chatMessages?.length && !state.artifacts?.length))
    return;
  const saved = readUnits();
  const existing = saved.find((unit) => unit.id === currentId);
  units = [
    {
      ...(existing || {}),
      id: currentId,
      topic: state.intent?.topic || existing?.topic || "新教学单元",
      subject: state.intent?.subject || existing?.subject || "",
      grade: state.intent?.grade || existing?.grade || "",
      updatedAt: Date.now(),
    },
    ...saved.filter((unit) => unit.id !== currentId),
  ].slice(0, 30);
  localStorage.setItem("ccUnits", JSON.stringify(units));
}

function renderRecent() {
  units = readUnits();
  $("recent-list").innerHTML = units.length
    ? units
        .slice(0, 14)
        .map(
          (unit) =>
            `<div class="recent-item ${unit.id === currentId ? "active" : ""}" data-unit-row="${e(unit.id)}"><button type="button" class="recent-open" data-unit="${e(unit.id)}"><span class="recent-name">${e(unitTitle(unit))}</span></button><span class="recent-actions"><button type="button" class="recent-action" data-rename-unit="${e(unit.id)}" aria-label="重命名" title="重命名">${icon("pen")}</button><button type="button" class="recent-action" data-delete-unit="${e(unit.id)}" aria-label="删除" title="删除">${icon("trash")}</button></span></div>`,
        )
        .join("")
    : '<p class="recent-empty">还没有历史对话。在下方输入你的教学任务开始第一次对话。</p>';
  renderProgressBadge();
}

function renameUnit(id, name) {
  const list = readUnits();
  const target = list.find((unit) => unit.id === id);
  if (!target) return renderRecent();
  if (name) {
    target.customTitle = name.slice(0, 60);
    target.updatedAt = Date.now();
    saveUnits(list);
    if (id === currentId) updateChatTitle();
    toast("已重命名对话");
  }
  renderRecent();
}

async function deleteUnit(id) {
  const list = readUnits();
  saveUnits(list.filter((unit) => unit.id !== id));
  toast("已删除对话");
  if (id === currentId) await newChat();
  else renderRecent();
}

function updateChatTitle() {
  const unit = readUnits().find((item) => item.id === currentId);
  const title = unitTitle(unit || state?.intent);
  const visible = !chatView.hidden && Boolean(title);
  chatTitlePill.textContent = title || "";
  chatTitlePill.hidden = !visible;
}

function setView(mode) {
  landing.hidden = mode !== "landing";
  chatView.hidden = mode !== "chat";
  dock.hidden = mode !== "chat";
  if (mode === "landing") {
    landingSlot.appendChild(composerShell);
    document.title = "ClassCanvas";
  } else if (mode === "chat") {
    dockSlot.appendChild(composerShell);
    renderThread(false);
    document.title = state?.intent?.topic
      ? `${state.intent.topic} · ClassCanvas`
      : "ClassCanvas";
  }
  updateChatTitle();
  renderRecent();
}

function renderInline(value) {
  return e(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
    );
}

function renderMarkdown(source) {
  const lines = String(source || "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const html = [];
  let paragraph = [];
  const flush = () => {
    if (!paragraph.length) return;
    html.push(`<p>${paragraph.map(renderInline).join("<br>")}</p>`);
    paragraph = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s*```\s*([\w#+.-]*)\s*$/);
    if (fence) {
      flush();
      const lang = fence[1] || "";
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i]))
        code.push(lines[i++]);
      i++;
      const label =
        lang && !/^(text|txt|plaintext|plain)$/i.test(lang) ? lang : "文本";
      html.push(
        `<div class="md-code"><div class="md-code-head"><span>${icon("list")}${e(label)}</span><button type="button" class="md-copy" data-copy-code aria-label="复制代码" title="复制">${icon("copy")}</button></div><pre><code>${e(code.join("\n"))}</code></pre></div>`,
      );
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flush();
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      i++;
      continue;
    }
    const boldHeading = line.match(/^\s*\*\*([^*]{2,70})\*\*\s*$/);
    if (
      boldHeading &&
      /^(\d+[.、)]|[一二三四五六七八九十]+、)/.test(boldHeading[1])
    ) {
      flush();
      html.push(`<h3>${renderInline(boldHeading[1])}</h3>`);
      i++;
      continue;
    }
    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) {
      flush();
      html.push("<hr>");
      i++;
      continue;
    }
    const item = line.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
    if (item) {
      flush();
      const ordered = /\d/.test(item[1]);
      const tag = ordered ? "ol" : "ul";
      const items = [];
      while (i < lines.length) {
        const match = lines[i].match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
        if (!match || /\d/.test(match[1]) !== ordered) break;
        items.push(`<li>${renderInline(match[2])}</li>`);
        i++;
      }
      html.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }
    const quote = line.match(/^\s*>\s?(.*)$/);
    if (quote) {
      flush();
      const parts = [];
      while (i < lines.length) {
        const match = lines[i].match(/^\s*>\s?(.*)$/);
        if (!match) break;
        parts.push(renderInline(match[1]));
        i++;
      }
      html.push(`<blockquote>${parts.join("<br>")}</blockquote>`);
      continue;
    }
    if (!line.trim()) {
      flush();
      i++;
      continue;
    }
    paragraph.push(line.trim());
    i++;
  }
  flush();
  return html.join("");
}

function attachmentName(mime) {
  return mime?.startsWith("image/")
    ? "activity"
    : mime === "application/pdf"
      ? "paper"
      : "book";
}

function fileChips(files, removable = false) {
  if (!files?.length) return "";
  return files
    .map(
      (file, index) =>
        `<span class="file-pill">${icon(attachmentName(file.mime || file.type))}<span>${e(file.name)}</span>${removable ? `<button type="button" data-remove-file="${index}" aria-label="移除 ${e(file.name)}">×</button>` : ""}</span>`,
    )
    .join("");
}

function renderPendingFiles() {
  pendingHolder.innerHTML = fileChips(
    pendingFiles.map((file) => ({ name: file.name, mime: file.type })),
    true,
  );
}

function resizePrompt() {
  prompt.style.height = "auto";
  prompt.style.height = `${Math.min(prompt.scrollHeight, 136)}px`;
}

function fillPrompt(text) {
  prompt.value = text;
  resizePrompt();
  prompt.focus();
  prompt.setSelectionRange(prompt.value.length, prompt.value.length);
}

function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 3600);
}

function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  if (total < 60) return `${total}秒`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes < 60)
    return seconds ? `${minutes}分${seconds}秒` : `${minutes}分`;
  return `${Math.floor(minutes / 60)}小时${minutes % 60}分`;
}

function renderTraceStep(step) {
  const added = step.added ? `<span class="trace-add">+${step.added}</span>` : "";
  const removed = step.removed
    ? `<span class="trace-del">−${step.removed}</span>`
    : "";
  return `<div class="trace-step ${e(step.status || "done")}"${step.detail ? ` title="${e(step.detail)}"` : ""}><span class="trace-step-label">${e(step.verb)} ${e(step.label)}</span>${added}${removed}${step.status === "running" ? '<span class="trace-spin" aria-hidden="true"></span>' : ""}</div>`;
}

function renderTrace(steps, options = {}) {
  const {
    running = false,
    durationMs = 0,
    startedAt = Date.now(),
    collapsed = false,
  } = options;
  const added = steps.reduce((sum, step) => sum + (step.added || 0), 0);
  const removed = steps.reduce((sum, step) => sum + (step.removed || 0), 0);
  const elapsed = running ? Math.max(0, Date.now() - startedAt) : durationMs;
  const diff = `${added ? `<span class="trace-add">+${added}</span>` : ""}${removed ? `<span class="trace-del">−${removed}</span>` : ""}`;
  return `<div class="trace${collapsed ? " collapsed" : ""}" data-trace><button type="button" class="trace-head" data-trace-toggle aria-expanded="${collapsed ? "false" : "true"}"><span class="trace-chevron">${icon("chevron")}</span><span class="trace-title"><span data-trace-label>${running ? "思考中" : "思考了"}</span> <span data-trace-time>${e(formatDuration(elapsed))}</span></span>${diff ? `<span class="trace-diff">${diff}</span>` : ""}${running ? '<span class="trace-spin trace-head-spin" aria-hidden="true"></span>' : ""}</button><div class="trace-steps">${steps.map(renderTraceStep).join("")}</div></div>`;
}

function messageHtml(message) {
  if (message.role === "user") {
    return `<div class="msg-row from-user"><div class="user-bubble">${e(message.content)}${
      message.files?.length
        ? `<div class="msg-attachments">${fileChips(message.files)}</div>`
        : ""
    }</div></div>`;
  }
  const actions = message.actions?.length
    ? `<div class="action-list">${message.actions.map((action) => `<span>${icon("check")}${e(action)}</span>`).join("")}</div>`
    : "";
  const questions = message.questions?.length
    ? `<div class="thread-prompts">${message.questions
        .map(
          (question) =>
            `<button type="button" data-fill="${e(encodeURIComponent(question))}">${icon("pen")}${e(question)}</button>`,
        )
        .join("")}</div>`
    : "";
  return `<div class="msg-row from-assistant"><span class="assistant-mark">${icon("spark")}</span><div class="assistant-body"><div class="assistant-copy markdown">${renderMarkdown(message.content)}</div>${actions}${questions}</div></div>`;
}

function renderResults() {
  if (!state?.artifacts?.length) return "";
  const weeks = [
    ...new Set(state.artifacts.map((artifact) => artifact.week)),
  ].sort((a, b) => a - b);
  const cards = weeks
    .map((week) => {
      const items = state.artifacts.filter(
        (artifact) => artifact.week === week,
      );
      const outline =
        items.find((artifact) => artifact.type === "课件大纲") || items[0];
      const types = [...new Set(items.map((artifact) => artifact.type))].sort(
        (a, b) => typeOrder.indexOf(a) - typeOrder.indexOf(b),
      );
      const title = cleanHeading(outline.title);
      const weekLabel =
        title.includes(`第 ${week} 周`) || title.includes(`第${week}周`)
          ? title
          : `第 ${week} 周 · ${title}`;
      return `<div class="result-card"><span class="result-icon">${icon("slides")}</span><div class="result-copy"><strong>${e(weekLabel)}</strong><small>${e(types.join(" · "))} · 共 ${items.length} 份</small></div><div class="result-actions"><button type="button" class="soft-button" data-open-week="${week}">查看</button></div></div>`;
    })
    .join("");
  return `<div class="result-block"><div class="result-label"><span>教学成果 · 已生成 ${weeks.length}/${state.intent.weeks} 周</span><button type="button" data-export-pptx>导出 PPT</button></div>${cards}</div>`;
}

function renderThread(scroll = true) {
  if (!state) return;
  const messages = [...(state.chatMessages || [])];
  if (!messages.length && state.artifacts?.length) {
    messages.push({
      role: "assistant",
      content: `这个单元已经生成了 ${state.artifacts.length} 份教学材料。你可以继续告诉我需要调整或补充的内容，也可以直接查看成果并导出 PPT。`,
    });
  }
  let html = messages.map(messageHtml).join("");
  html += renderResults();
  if (lastError) {
    html += `<div class="msg-row from-assistant"><span class="assistant-mark">${icon("spark")}</span><div class="assistant-body"><div class="assistant-copy error-copy">${e(lastError)}</div></div></div>`;
  }
  if (pending) {
    html += `<div class="msg-row from-user"><div class="user-bubble">${e(pending.message)}${
      pending.files?.length
        ? `<div class="msg-attachments">${fileChips(pending.files)}</div>`
        : ""
    }</div></div>`;
    html += `<div class="msg-row from-assistant" data-live-row><span class="assistant-mark">${icon("spark")}</span><div class="assistant-body"><div id="live-trace">${renderTrace(pending.steps, { running: true, startedAt: pending.startedAt, collapsed: pending.collapsed })}</div><div id="live-copy" class="assistant-copy markdown">${renderMarkdown(pending.reply)}</div></div></div>`;
  }
  if (driving) {
    html += `<div class="msg-row from-assistant"><span class="assistant-mark">${icon("spark")}</span><div class="assistant-body"><div class="thinking"><span class="thinking-ring"></span><span>Agent 正在自动推进任务…</span></div></div></div>`;
  }
  thread.innerHTML = html;
  updateChatTitle();
  if (scroll)
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
}

function cleanHeading(value) {
  return String(value || "")
    .replace(/^第\s*\d+\s*页\s*[｜|:：\-—]?\s*/, "")
    .replace(/^第\s*\d+\s*课时\s*[｜|:：\-—]?\s*/, "")
    .trim();
}

function startLiveTimer() {
  stopLiveTimer();
  liveTimer = setInterval(() => {
    if (!pending) return;
    const target = document.querySelector("#live-trace [data-trace-time]");
    if (target)
      target.textContent = formatDuration(Date.now() - pending.startedAt);
  }, 500);
}

function stopLiveTimer() {
  if (liveTimer) clearInterval(liveTimer);
  liveTimer = null;
}

function nearBottom() {
  return (
    window.scrollY + window.innerHeight >= document.body.scrollHeight - 200
  );
}

function updateLiveTrace(scroll = true) {
  if (!pending) return;
  const target = $("live-trace");
  if (!target) {
    if (!chatView.hidden) renderThread(scroll);
    return;
  }
  const stick = scroll && nearBottom();
  target.innerHTML = renderTrace(pending.steps, {
    running: true,
    startedAt: pending.startedAt,
    collapsed: pending.collapsed,
  });
  if (stick) window.scrollTo({ top: document.body.scrollHeight });
}

function updateLiveCopy() {
  if (!pending) return;
  const target = $("live-copy");
  if (!target) {
    if (!chatView.hidden) renderThread(false);
    return;
  }
  const stick = nearBottom();
  target.innerHTML = renderMarkdown(pending.reply);
  if (stick) window.scrollTo({ top: document.body.scrollHeight });
}

function scheduleLiveCopy() {
  if (liveFrame) return;
  liveFrame = requestAnimationFrame(() => {
    liveFrame = 0;
    updateLiveCopy();
  });
}

function upsertLiveStep(step) {
  if (!pending || !step?.id) return;
  const index = pending.steps.findIndex((item) => item.id === step.id);
  if (index >= 0) pending.steps[index] = step;
  else pending.steps.push(step);
  updateLiveTrace(true);
}

async function readEventStream(response, onEvent) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("当前环境不支持流式响应。");
  const decoder = new TextDecoder();
  let buffer = "";
  const flush = () => {
    let index = -1;
    while ((index = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      const payload = block
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (!payload) continue;
      let event;
      try {
        event = JSON.parse(payload);
      } catch {
        continue;
      }
      onEvent(event);
    }
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    flush();
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    buffer += "\n\n";
    flush();
  }
}

const taskStatus = {
  pending: { label: "等待执行", icon: "clock" },
  running: { label: "执行中", icon: "activity" },
  done: { label: "已完成", icon: "check" },
  failed: { label: "未完成", icon: "close" },
};

function renderProgressBadge() {
  const badge = $("progress-badge");
  if (!badge) return;
  const active = (state?.tasks || []).filter(
    (task) => task.status === "pending" || task.status === "running",
  ).length;
  badge.hidden = active === 0;
  badge.textContent = String(active);
}

function renderProgressDialog() {
  if (!state) {
    $("progress-summary").innerHTML = "";
    $("progress-tasks").innerHTML =
      '<p class="recent-empty">还没有教学进度。在对话中描述教学任务后，Agent 会自动创建并驱动任务执行。</p>';
    return;
  }
  const tasks = state.tasks || [];
  const done = tasks.filter((task) => task.status === "done").length;
  const progress = state.progress || {};
  const weeks = state.intent?.weeks || 0;
  const percent = weeks
    ? Math.min(100, Math.round(((progress.completed || 0) / weeks) * 100))
    : 0;
  $("progress-summary").innerHTML = `<div class="progress-meter"><div class="progress-meter-top"><strong>${e(state.intent?.topic || "当前教学单元")}</strong><span>${e(progress.stage || "进行中")}</span></div><div class="progress-bar"><i style="width:${percent}%"></i></div><small>已生成 ${progress.completed || 0}/${weeks} 周 · 任务 ${done}/${tasks.length} 完成${progress.nextTask ? ` · 下一步：${e(progress.nextTask)}` : ""}</small></div>`;
  $("progress-tasks").innerHTML = tasks.length
    ? tasks
        .map((task) => {
          const meta = taskStatus[task.status] || taskStatus.pending;
          return `<div class="task-item ${e(task.status)}"><span class="task-status">${task.status === "running" ? '<span class="task-spin"></span>' : icon(meta.icon)}</span><div class="task-copy"><strong>${e(task.title)}</strong>${task.detail ? `<small>${e(task.detail)}</small>` : ""}</div><span class="task-state">${meta.label}</span></div>`;
        })
        .join("")
    : '<p class="recent-empty">还没有 Agent 任务。在对话中描述教学任务后，Agent 会自动创建并驱动任务执行。</p>';
}

function openProgress() {
  closeDrawer();
  renderProgressDialog();
  if (!progressDialog.open) progressDialog.showModal();
  if ((state?.tasks || []).some((task) => task.status === "pending"))
    drivePendingTasks();
}

async function drivePendingTasks() {
  if (driving || !state) return;
  const hasPending = () =>
    (state?.tasks || []).some((task) => task.status === "pending");
  if (!hasPending()) return;
  const wasSending = sending;
  driving = true;
  if (!wasSending) setSending(true);
  if (!chatView.hidden) renderThread(false);
  renderProgressBadge();
  if (progressDialog.open) renderProgressDialog();
  try {
    toast("Agent 正在自动推进任务…");
    while (hasPending()) {
      const response = await request("tasks", { drive: true }, currentId);
      const result = await response.json();
      if (result.state) state = result.state;
      rememberUnit();
      renderProgressBadge();
      if (progressDialog.open) renderProgressDialog();
      renderRecent();
      if (!chatView.hidden) renderThread(false);
      if (result.task?.status === "failed") break;
    }
    if (progressDialog.open) toast("Agent 任务已全部完成");
  } catch (error) {
    toast(error.message || "Agent 任务推进中断，请稍后重试");
  } finally {
    driving = false;
    if (!wasSending) setSending(false);
    renderProgressBadge();
    if (progressDialog.open) renderProgressDialog();
    if (!chatView.hidden) renderThread(false);
  }
}

async function loadState(options = {}) {
  const { landingView = false } = options;
  lastError = "";
  try {
    state = await readState();
    rememberUnit();
    pending = null;
    const hasConversation = Boolean(
      state.chatMessages?.length || state.artifacts?.length,
    );
    if (landingView || !hasConversation) {
      setView("landing");
      window.scrollTo(0, 0);
    } else {
      setView("chat");
      requestAnimationFrame(() =>
        window.scrollTo(0, document.body.scrollHeight),
      );
    }
    renderProgressBadge();
    if ((state.tasks || []).some((task) => task.status === "pending"))
      drivePendingTasks();
  } catch (error) {
    state = null;
    chatView.hidden = false;
    landing.hidden = true;
    dock.hidden = true;
    thread.innerHTML = `<div class="msg-row from-assistant"><span class="assistant-mark">${icon("spark")}</span><div class="assistant-body"><div class="assistant-copy">${e(error.message || "无法载入工作台，请刷新重试。")}</div></div></div>`;
  }
}

function setSending(value) {
  sending = value;
  prompt.disabled = value;
  attachButton.disabled = value;
  fileInput.disabled = value;
  composer.classList.toggle("sending", value);
}

function normalizeFile(file) {
  if (file.type) return file;
  const ext = file.name.split(".").pop().toLowerCase();
  const types = {
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    txt: "text/plain",
    md: "text/markdown",
    csv: "text/csv",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
  };
  return new File([file], file.name, {
    type: types[ext] || "application/octet-stream",
  });
}

function addFiles(selected) {
  const next = [...pendingFiles];
  for (const raw of selected) {
    const file = normalizeFile(raw);
    if (!allowedFiles.has(file.type)) {
      toast(`暂不支持 ${file.name}，请上传 PDF、DOCX、TXT、MD、CSV 或图片`);
      continue;
    }
    const limit = file.type.startsWith("image/")
      ? 2 * 1024 * 1024
      : 5 * 1024 * 1024;
    if (file.size > limit) {
      toast(`${file.name} 超出大小限制`);
      continue;
    }
    const total = next.reduce((sum, item) => sum + item.size, 0);
    if (next.length >= 4 || total + file.size > 8 * 1024 * 1024) {
      toast("最多上传 4 个附件，合计不超过 8 MB");
      break;
    }
    next.push(file);
  }
  pendingFiles = next;
  renderPendingFiles();
}

async function encodeFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(
      ...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)),
    );
  }
  return { name: file.name, mime: file.type, data: btoa(binary) };
}

async function submitMessage() {
  if (sending || driving || !state) return;
  const text = prompt.value.trim();
  const uploads = pendingFiles.slice();
  if (!text && !uploads.length) return;
  const message = text || "请阅读附件，并结合当前教学任务给出建议。";
  lastError = "";
  pending = {
    message,
    files: uploads.map((file) => ({ name: file.name, mime: file.type })),
    steps: [],
    reply: "",
    startedAt: Date.now(),
    collapsed: false,
  };
  prompt.value = "";
  resizePrompt();
  pendingFiles = [];
  renderPendingFiles();
  setSending(true);
  setView("chat");
  startLiveTimer();
  renderThread(true);
  let finished = false;
  const applyResult = (nextState, result) => {
    finished = true;
    pending = null;
    state = nextState;
    rememberUnit();
    lastError = "";
    renderThread(true);
    if (result?.actions?.length) toast(result.actions.join(" · "));
    renderRecent();
  };
  try {
    const encoded = await Promise.all(uploads.map(encodeFile));
    const response = await fetch("/api/chat", {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-ClassCanvas-Session": currentId,
      },
      body: JSON.stringify({ message, files: encoded }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || "对话未完成，请重试。");
    }
    if (
      !(response.headers.get("content-type") || "").includes(
        "text/event-stream",
      )
    ) {
      const result = await response.json();
      applyResult(result.state, result);
    } else {
      let failure = null;
      await readEventStream(response, (event) => {
        if (!pending && event.type !== "done") return;
        if (event.type === "delta" && typeof event.text === "string") {
          pending.reply += event.text;
          scheduleLiveCopy();
        } else if (event.type === "step" && event.step) {
          upsertLiveStep(event.step);
        } else if (event.type === "done") {
          applyResult(event.state, event);
        } else if (event.type === "error") {
          failure = new Error(event.text || "对话未完成，请重试。");
        }
      });
      if (!finished)
        throw failure || new Error("对话未完成，请重试。");
    }
    if ((state.tasks || []).some((task) => task.status === "pending"))
      await drivePendingTasks();
  } catch (error) {
    pending = null;
    lastError = error.message || "对话未完成，请重试。";
    prompt.value = text;
    pendingFiles = uploads;
    renderPendingFiles();
    resizePrompt();
    renderThread(true);
  } finally {
    stopLiveTimer();
    if (liveFrame) {
      cancelAnimationFrame(liveFrame);
      liveFrame = 0;
    }
    setSending(false);
    prompt.focus();
  }
}

function openDrawer() {
  drawer.classList.add("open");
  overlay.classList.add("open");
  renderRecent();
}

function closeDrawer() {
  drawer.classList.remove("open");
  overlay.classList.remove("open");
}

async function newChat() {
  currentId = crypto.randomUUID();
  localStorage.setItem(storageKey, currentId);
  pendingFiles = [];
  pending = null;
  lastError = "";
  renderPendingFiles();
  closeDrawer();
  await loadState({ landingView: true });
  prompt.focus();
}

async function switchUnit(id) {
  if (!uuidPattern.test(id)) return;
  closeDrawer();
  currentId = id;
  localStorage.setItem(storageKey, id);
  pendingFiles = [];
  pending = null;
  lastError = "";
  renderPendingFiles();
  await loadState();
}

function openSearch() {
  if (!searchDialog.open) searchDialog.showModal();
  $("search-input").value = "";
  renderSearch("");
  $("search-input").focus();
}

function renderSearch(query) {
  const q = query.trim().toLowerCase();
  const items = [];
  items.push({
    action: "new",
    icon: "plus",
    label: "新建聊天",
    meta: "开始新的教学任务",
  });
  for (const unit of readUnits()) {
    if (
      !q ||
      `${unitTitle(unit)} ${unit.subject || ""} ${unit.grade || ""}`
        .toLowerCase()
        .includes(q)
    )
      items.push({
        action: "unit",
        id: unit.id,
        icon: "chat",
        label: unitTitle(unit),
        meta: "最近单元",
      });
  }
  if (state?.artifacts) {
    for (const artifact of state.artifacts) {
      if (
        !q ||
        `${artifact.type} ${artifact.title} ${artifact.content.map((c) => `${c.heading} ${c.detail}`).join(" ")}`
          .toLowerCase()
          .includes(q)
      )
        items.push({
          action: "artifact",
          id: artifact.id,
          icon: typeIcons[artifact.type] || "paper",
          label: `${artifact.type} · ${cleanHeading(artifact.title)}`,
          meta: `第 ${artifact.week} 周`,
        });
    }
  }
  if (state?.chatMessages) {
    for (const message of state.chatMessages.slice().reverse()) {
      if (q && message.content.toLowerCase().includes(q))
        items.push({
          action: "chat",
          icon: "chat",
          label: message.content.slice(0, 58),
          meta: message.role === "user" ? "你的消息" : "Agent 回复",
        });
    }
  }
  $("search-results").innerHTML = items.length
    ? items
        .slice(0, 14)
        .map(
          (item) =>
            `<button type="button" data-search-action="${item.action}" ${item.id ? `data-search-id="${e(item.id)}"` : ""}>${icon(item.icon)}<span>${e(item.label)}</span><small>${e(item.meta)}</small></button>`,
        )
        .join("")
    : '<p class="search-empty">没有找到匹配的对话、单元或材料</p>';
}

function sortedArtifacts() {
  return [...(state?.artifacts || [])].sort(
    (a, b) =>
      a.week - b.week || typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type),
  );
}

function renderMaterialList() {
  const artifacts = sortedArtifacts();
  let currentWeek = 0;
  const html = artifacts
    .map((artifact) => {
      let heading = "";
      if (artifact.week !== currentWeek) {
        currentWeek = artifact.week;
        heading = `<div class="material-week">第 ${artifact.week} 周</div>`;
      }
      return `${heading}<button type="button" data-artifact="${e(artifact.id)}" class="${artifact.id === selectedArtifactId ? "active" : ""}"><span class="material-type-icon">${icon(typeIcons[artifact.type] || "paper")}</span><span class="material-list-copy"><strong>${e(cleanHeading(artifact.title))}</strong><small>${e(artifact.type)}</small></span></button>`;
    })
    .join("");
  $("material-list").innerHTML =
    html || '<p class="recent-empty">还没有教学成果</p>';
}

function renderMaterialContent(artifact) {
  const items = (artifact.content || [])
    .map(
      (item, index) =>
        `<section class="rich-item"><span class="rich-index">${String(index + 1).padStart(2, "0")}</span><div><h3>${e(cleanHeading(item.heading))}</h3><p>${e(item.detail)}</p>${
          item.bullets?.length
            ? `<ul>${item.bullets.map((bullet) => `<li>${e(bullet)}</li>`).join("")}</ul>`
            : ""
        }${item.note ? `<div class="rich-note"><strong>讲解提示</strong>${e(item.note)}</div>` : ""}</div></section>`,
    )
    .join("");
  const rationale = artifact.rationale
    ? `<div class="rich-note" style="margin-top:20px"><strong>设计理由</strong>${e(artifact.rationale)}</div>`
    : "";
  $("material-content").innerHTML =
    `<h1>${e(cleanHeading(artifact.title))}</h1><div class="material-meta"><span>第 ${artifact.week} 周</span><span>${e(artifact.type)}</span><span>${artifact.content?.length || 0} 个部分</span></div>${items}${rationale}`;
  $("material-content").scrollTop = 0;
}

function openMaterials(week = null) {
  if (!state?.artifacts?.length) {
    toast("还没有可查看的教学成果");
    return;
  }
  const artifacts = sortedArtifacts();
  let target = null;
  if (week !== null) {
    const weekArtifacts = artifacts.filter(
      (artifact) => artifact.week === week,
    );
    target =
      weekArtifacts.find((artifact) => artifact.type === "课件大纲") ||
      weekArtifacts[0];
  }
  if (!target) {
    const latestWeek = Math.max(...artifacts.map((artifact) => artifact.week));
    const latest = artifacts.filter((artifact) => artifact.week === latestWeek);
    target =
      latest.find((artifact) => artifact.type === "课件大纲") || latest[0];
  }
  selectedArtifactId = target.id;
  $("material-heading").textContent = state.intent.topic || "教学设计";
  renderMaterialList();
  renderMaterialContent(target);
  if (!materialDialog.open) materialDialog.showModal();
}

async function download(format = "pptx") {
  if (!state?.artifacts?.length) {
    toast("还没有可导出的教学成果");
    return;
  }
  try {
    toast(format === "pptx" ? "正在生成 PPT…" : "正在准备导出文件…");
    const response = await request(
      `export?format=${format}`,
      undefined,
      currentId,
    );
    const url = URL.createObjectURL(await response.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(state.intent.topic || "classcanvas").replace(/[\\/:*?"<>|]/g, "_")}.${format}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(format === "pptx" ? "PPT 已开始下载" : "文件已开始下载");
  } catch (error) {
    toast(error.message || "导出失败，请重试");
  }
}

composer.addEventListener("submit", (event) => {
  event.preventDefault();
  submitMessage();
});

prompt.addEventListener("input", resizePrompt);
prompt.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    submitMessage();
  }
});

attachButton.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  addFiles([...fileInput.files]);
  fileInput.value = "";
});
pendingHolder.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-file]");
  if (!button) return;
  pendingFiles.splice(Number(button.dataset.removeFile), 1);
  renderPendingFiles();
});

document
  .querySelectorAll(".landing-suggestions [data-prompt]")
  .forEach((button) => {
    button.addEventListener("click", () => fillPrompt(button.dataset.prompt));
  });

thread.addEventListener("click", (event) => {
  const toggle = event.target.closest("[data-trace-toggle]");
  if (toggle) {
    const trace = toggle.closest(".trace");
    if (trace) {
      const collapsed = trace.classList.toggle("collapsed");
      toggle.setAttribute("aria-expanded", String(!collapsed));
      if (trace.closest("[data-live-row]") && pending)
        pending.collapsed = collapsed;
    }
    return;
  }
  const copy = event.target.closest("[data-copy-code]");
  if (copy) {
    const code = copy.closest(".md-code")?.querySelector("code")?.textContent || "";
    const done = () => toast("已复制代码");
    if (navigator.clipboard?.writeText)
      navigator.clipboard.writeText(code).then(done, () => toast("复制失败"));
    else toast("当前环境不支持自动复制");
    return;
  }
  const fill = event.target.closest("[data-fill]");
  if (fill) return fillPrompt(decodeURIComponent(fill.dataset.fill));
  const open = event.target.closest("[data-open-week]");
  if (open) return openMaterials(Number(open.dataset.openWeek));
  if (event.target.closest("[data-export-pptx]")) download("pptx");
});

$("open-drawer").addEventListener("click", openDrawer);
$("drawer-search").addEventListener("click", () => {
  closeDrawer();
  openSearch();
});
overlay.addEventListener("click", closeDrawer);
document
  .querySelectorAll("[data-close-drawer]")
  .forEach((button) => button.addEventListener("click", closeDrawer));
$("new-chat").addEventListener("click", newChat);
$("drawer-progress").addEventListener("click", openProgress);

function startRename(id) {
  const row = $("recent-list").querySelector(`[data-unit-row="${id}"]`);
  const name = row?.querySelector(".recent-name");
  if (!name) return;
  const unit = readUnits().find((item) => item.id === id);
  const input = document.createElement("input");
  input.className = "recent-rename-input";
  input.value = unitTitle(unit);
  input.maxLength = 60;
  name.replaceWith(input);
  input.focus();
  input.select();
  let finished = false;
  const finish = (save) => {
    if (finished) return;
    finished = true;
    if (save) renameUnit(id, input.value.trim());
    else renderRecent();
  };
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      finish(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      finish(false);
    }
  });
  input.addEventListener("blur", () => finish(true));
  input.addEventListener("click", (event) => event.stopPropagation());
}

$("recent-list").addEventListener("click", (event) => {
  const rename = event.target.closest("[data-rename-unit]");
  if (rename) return startRename(rename.dataset.renameUnit);
  const remove = event.target.closest("[data-delete-unit]");
  if (remove) return deleteUnit(remove.dataset.deleteUnit);
  const button = event.target.closest("[data-unit]");
  if (button) switchUnit(button.dataset.unit);
});
$("drawer-materials").addEventListener("click", () => {
  closeDrawer();
  openMaterials();
});
$("drawer-export").addEventListener("click", () => {
  closeDrawer();
  download("pptx");
});

$("open-search").addEventListener("click", openSearch);
$("search-input").addEventListener("input", (event) =>
  renderSearch(event.target.value),
);
$("search-input").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    $("search-results").querySelector("button")?.click();
  }
});
$("search-results").addEventListener("click", (event) => {
  const button = event.target.closest("[data-search-action]");
  if (!button) return;
  const action = button.dataset.searchAction;
  searchDialog.close();
  if (action === "new") newChat();
  else if (action === "unit") switchUnit(button.dataset.searchId);
  else if (action === "artifact") {
    const artifact = state?.artifacts?.find(
      (item) => item.id === button.dataset.searchId,
    );
    if (artifact) openMaterials(artifact.week);
  } else if (action === "chat") {
    chatView.scrollIntoView({ behavior: "smooth" });
  }
});

$("material-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-artifact]");
  if (!button) return;
  const artifact = state?.artifacts?.find(
    (item) => item.id === button.dataset.artifactId,
  );
  if (!artifact) return;
  selectedArtifactId = artifact.id;
  renderMaterialList();
  renderMaterialContent(artifact);
});
$("export-pptx").addEventListener("click", () => download("pptx"));
$("export-md").addEventListener("click", () => download("md"));

document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog")?.close());
});
for (const dialog of [searchDialog, materialDialog, progressDialog]) {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

scrollBottom.addEventListener("click", () =>
  window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }),
);
window.addEventListener("scroll", () => {
  const scrolledUp =
    !chatView.hidden &&
    window.scrollY + window.innerHeight < document.body.scrollHeight - 260;
  scrollBottom.hidden = !scrolledUp;
});

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openSearch();
  }
  if (event.key === "Escape") closeDrawer();
});

renderRecent();
loadState();
