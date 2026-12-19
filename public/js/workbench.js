import { request } from "./common/api.js?v=6";
import { esc as e, icon } from "./common/utils.js?v=6";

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
const phases = [
  "正在理解你的任务…",
  "正在规划教学阶段…",
  "正在生成结构化教学内容…",
  "正在打磨课件与练习设计…",
];

let currentId = localStorage.getItem(storageKey) || "";
if (!uuidPattern.test(currentId)) currentId = crypto.randomUUID();
localStorage.setItem(storageKey, currentId);

let state = null;
let sending = false;
let pending = null;
let pendingFiles = [];
let lastError = "";
let toastTimer = null;
let phaseTimer = null;
let selectedArtifactId = null;
let units = [];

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
const sendButton = $("send-button");
const pendingHolder = $("pending-files");
const micButton = $("mic-button");
const drawer = $("drawer");
const overlay = $("drawer-overlay");
const searchDialog = $("search-dialog");
const materialDialog = $("material-dialog");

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

function rememberUnit() {
  if (!state || (!state.chatMessages?.length && !state.artifacts?.length))
    return;
  const saved = readUnits();
  units = [
    {
      id: currentId,
      topic: state.intent?.topic || "新教学单元",
      subject: state.intent?.subject || "",
      grade: state.intent?.grade || "",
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
            `<button type="button" data-unit="${e(unit.id)}" class="${unit.id === currentId ? "active" : ""}">${icon("chat")}<span>${e(unit.topic || "未命名单元")}</span></button>`,
        )
        .join("")
    : '<p class="recent-empty">还没有历史单元。在下方输入你的教学任务开始第一次对话。</p>';
  const hasArtifacts = Boolean(state?.artifacts?.length);
  $("drawer-actions").hidden = !hasArtifacts;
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
  renderRecent();
}

function formatText(value) {
  return e(value)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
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
  return `<div class="msg-row from-assistant"><span class="assistant-mark">${icon("spark")}</span><div class="assistant-body"><div class="assistant-copy">${formatText(message.content)}</div>${actions}${questions}</div></div>`;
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
    html += `<div class="msg-row from-assistant"><span class="assistant-mark">${icon("spark")}</span><div class="assistant-body"><div class="thinking"><span class="thinking-ring"></span><span id="thinking-text">${e(pending.status)}</span></div></div></div>`;
  }
  thread.innerHTML = html;
  if (scroll)
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
}

function cleanHeading(value) {
  return String(value || "")
    .replace(/^第\s*\d+\s*页\s*[｜|:：\-—]?\s*/, "")
    .replace(/^第\s*\d+\s*课时\s*[｜|:：\-—]?\s*/, "")
    .trim();
}

function startPhaseTimer() {
  let index = 0;
  stopPhaseTimer();
  phaseTimer = setInterval(() => {
    if (!pending) return;
    index = (index + 1) % phases.length;
    pending.status = phases[index];
    const target = $("thinking-text");
    if (target) target.textContent = pending.status;
  }, 2600);
}

function stopPhaseTimer() {
  if (phaseTimer) clearInterval(phaseTimer);
  phaseTimer = null;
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
  sendButton.disabled = value;
  fileInput.disabled = value;
  micButton.disabled = value;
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
  if (sending || !state) return;
  const text = prompt.value.trim();
  const uploads = pendingFiles.slice();
  if (!text && !uploads.length) return;
  const message = text || "请阅读附件，并结合当前教学任务给出建议。";
  lastError = "";
  pending = {
    message,
    files: uploads.map((file) => ({ name: file.name, mime: file.type })),
    status: phases[0],
  };
  prompt.value = "";
  resizePrompt();
  pendingFiles = [];
  renderPendingFiles();
  setSending(true);
  setView("chat");
  startPhaseTimer();
  renderThread(true);
  try {
    const encoded = await Promise.all(uploads.map(encodeFile));
    const response = await request(
      "chat",
      { message, files: encoded },
      currentId,
    );
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "对话未完成，请重试。");
    state = result.state;
    pending = null;
    rememberUnit();
    renderThread(true);
    if (result.actions?.length) toast(result.actions.join(" · "));
    renderRecent();
  } catch (error) {
    pending = null;
    lastError = error.message || "对话未完成，请重试。";
    prompt.value = text;
    pendingFiles = uploads;
    renderPendingFiles();
    resizePrompt();
    renderThread(true);
  } finally {
    stopPhaseTimer();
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
    label: "新对话",
    meta: "开始新的教学任务",
  });
  for (const unit of readUnits()) {
    if (
      !q ||
      `${unit.topic} ${unit.subject || ""} ${unit.grade || ""}`
        .toLowerCase()
        .includes(q)
    )
      items.push({
        action: "unit",
        id: unit.id,
        icon: "chat",
        label: unit.topic || "未命名单元",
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

function openMic() {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) {
    toast("当前浏览器不支持语音输入，请使用文字输入");
    return;
  }
  if (micButton.dataset.active === "1") {
    micButton.__recognition?.stop();
    return;
  }
  const recognition = new Speech();
  recognition.lang = "zh-CN";
  recognition.interimResults = false;
  recognition.continuous = false;
  recognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || "";
    prompt.value = `${prompt.value}${prompt.value && transcript ? " " : ""}${transcript}`;
    resizePrompt();
    prompt.focus();
  };
  recognition.onerror = () => toast("语音输入未成功，请重试或直接输入文字");
  recognition.onend = () => {
    micButton.dataset.active = "0";
    micButton.classList.remove("active");
    micButton.__recognition = null;
  };
  micButton.dataset.active = "1";
  micButton.classList.add("active");
  micButton.__recognition = recognition;
  recognition.start();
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
micButton.addEventListener("click", openMic);

document
  .querySelectorAll(".landing-suggestions [data-prompt]")
  .forEach((button) => {
    button.addEventListener("click", () => fillPrompt(button.dataset.prompt));
  });

thread.addEventListener("click", (event) => {
  const fill = event.target.closest("[data-fill]");
  if (fill) return fillPrompt(decodeURIComponent(fill.dataset.fill));
  const open = event.target.closest("[data-open-week]");
  if (open) return openMaterials(Number(open.dataset.openWeek));
  if (event.target.closest("[data-export-pptx]")) download("pptx");
});

$("open-drawer").addEventListener("click", openDrawer);
overlay.addEventListener("click", closeDrawer);
document
  .querySelectorAll("[data-close-drawer]")
  .forEach((button) => button.addEventListener("click", closeDrawer));
$("new-chat").addEventListener("click", newChat);
$("recent-list").addEventListener("click", (event) => {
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
for (const dialog of [searchDialog, materialDialog]) {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openSearch();
  }
  if (event.key === "Escape") closeDrawer();
});

renderRecent();
loadState();
