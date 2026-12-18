import { request, sessionId } from "./common/api.js?v=2";
import { icon, esc as e, types } from "./common/utils.js";
import {
  button,
  unitRow,
  history,
  materials,
  dashboard,
  samples,
  matches,
} from "./cards.js?v=4";
import {
  show,
  form,
  input,
  intent,
  details,
  editCard,
  present,
  feedback,
} from "./intent.js";
import { generate } from "./stream.js";
const $ = (id) => document.getElementById(id),
  panel = $("panel");
const pages = {
  home: "教学工作台",
  units: "我的单元",
  library: "教学材料",
  history: "活动记录",
};
const commands = {
  new: "新建单元",
  intent: "编辑意图",
  generate: "生成下一阶段",
  feedback: "反馈学情",
  export: "导出单元",
  ...pages,
};
let state,
  units = [],
  page = "home",
  active,
  slide = 0,
  busy = false,
  timer;
let pendingFiles = [];
const view = { grid: localStorage.ccLayout === "grid" };
const clear = () =>
  Object.assign(view, { type: "", week: 0, query: "", status: "" });
clear();
for (const b of document.querySelectorAll("[data-icon]"))
  b.insertAdjacentHTML("afterbegin", icon(b.dataset.icon));
function notify(text) {
  clearTimeout(timer);
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = text;
  timer = setTimeout(() => (toast.textContent = ""), 3500);
}
function showPendingFiles() {
  const holder = $("pending-files");
  if (!holder) return;
  holder.innerHTML = pendingFiles
    .map(
      (file, i) =>
        `<span class="file-chip">${icon(fileIcon(file.type))}<span>${e(file.name)}</span><button type="button" data-go="removefile:${i}" aria-label="移除附件">×</button></span>`,
    )
    .join("");
}
function fileIcon(mime) {
  return mime?.startsWith("image/")
    ? "activity"
    : mime === "application/pdf"
      ? "paper"
      : "book";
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
async function encodeFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(
      ...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)),
    );
  return { name: file.name, mime: file.type, data: btoa(binary) };
}
async function sendChat(form) {
  const input = $("chat-input"),
    message = input.value.trim();
  if (!message && !pendingFiles.length) return;
  if (pendingFiles.length > 4) {
    notify("一次最多上传 4 个文件");
    return;
  }
  const files = pendingFiles.slice(),
    submit = form.querySelector(".send-button"),
    status = document.createElement("div");
  submit.disabled = true;
  submit.setAttribute("aria-label", "Agent 正在分析");
  status.className = "chat-status";
  status.innerHTML = `<span class="typing-dots"><i></i><i></i><i></i></span> 正在阅读资料并思考…`;
  $("chatmessages").append(status);
  $("chatmessages").scrollTop = $("chatmessages").scrollHeight;
  try {
    const encoded = await Promise.all(files.map(encodeFile));
    const response = await request("chat", { message, files: encoded });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "对话暂不可用");
    pendingFiles = [];
    view.scrollChat = true;
    accept(result.state);
    notify(
      result.actions?.length ? result.actions.join(" · ") : "Agent 已回复",
    );
  } finally {
    status.remove();
    if (submit) {
      submit.disabled = false;
      submit.removeAttribute("aria-label");
    }
  }
}
function remember(id, t, completed) {
  const saved = JSON.parse(localStorage.ccUnits || "[]");
  units = [
    {
      id,
      topic: t.topic,
      subject: t.subject,
      grade: t.grade,
      weeks: t.weeks,
      completed,
    },
    ...saved.filter((u) => u.id !== id),
  ];
  localStorage.ccUnits = JSON.stringify(units);
}
function accept(next) {
  state = next;
  remember(sessionId, state.intent, state.progress.completed);
  if (!view.week && state.progress.completed > 1 && page === "home")
    view.week = state.progress.completed;
  render();
  if (view.scrollChat) {
    view.scrollChat = false;
    requestAnimationFrame(() => {
      const messages = $("chatmessages");
      if (messages) messages.scrollTop = messages.scrollHeight;
    });
  }
}
const cards = () =>
  !state.artifacts.length &&
  !state.events.length &&
  state.intent.topic === "从水循环到气候变化"
    ? samples
    : state.artifacts;
function render() {
  document.body.classList.toggle("dense", localStorage.ccDensity === "compact");
  const name = localStorage.ccName || "教师";
  $("profile").innerHTML =
    `<strong>${e(Array.from(name)[0])}</strong><span class="cut">${e(name)} · 个人空间</span>`;
  $("crumb").textContent = pages[page];
  document
    .querySelectorAll("nav button")
    .forEach((b) => b.classList.toggle("active", b.dataset.go === page));
  $("recent").innerHTML = units
    .slice(0, 5)
    .map(
      (u, i) =>
        `<button data-go="switch:${i}"><span class="cut">${e(u.topic)}</span></button>`,
    )
    .join("");
  const heading = `<div class="page between"><h1>${pages[page]}</h1>${page === "units" ? button("new", "新建单元", "primary", "plus") : button("home", "返回单元", "outline", "back")}</div>`;
  $("app").innerHTML =
    page === "home"
      ? dashboard(state, cards(), view)
      : heading +
        (page === "library"
          ? materials(cards(), view, true)
          : page === "units"
            ? `<p>当前浏览器最近访问的单元 · 进度为最近查看时的记录</p><br>${units.map((u, i) => `<div class="box">${unitRow(u, i)}</div>`).join("")}`
            : `<section class="box"><h2>${e(state.intent.topic)}</h2>${history(state.events)}</section>`);
  const now = document.querySelector(".milestones .now");
  if (now)
    now.parentNode.scrollTop = now.offsetTop - now.parentNode.offsetTop - 78;
}
function navigate(target) {
  panel.close();
  clear();
  page = target;
  if (page === "home") view.week = state.progress.completed;
  render();
  window.scrollTo(0, 0);
}
function switchTo(id) {
  localStorage.setItem("classcanvas-session", id);
  location.replace(location.pathname + "?unit=active");
}
async function run(task) {
  if (busy) return;
  busy = true;
  panel.setAttribute("aria-busy", "true");
  try {
    await task();
  } catch (error) {
    if (panel.open && $("error")) {
      const bar = panel.querySelector(".loading");
      bar?.remove();
      $("error").textContent = error.message;
      $("error").scrollIntoView({ block: "nearest" });
    } else notify(error.message);
  } finally {
    busy = false;
    panel.removeAttribute("aria-busy");
  }
}
async function save(route, data, message) {
  const result = await (await request(route, data)).json();
  panel.close();
  accept(result.state);
  notify(message || result.message);
}
async function advance(simulate) {
  const week = state.progress.week;
  show(
    `第 ${week} 周 · 生成教学设计`,
    '<div class="loading"></div><div id="steps" aria-live="polite"></div>',
  );
  await generate(simulate, (text) =>
    $("steps").insertAdjacentHTML(
      "beforeend",
      `<div class="event">${e(text)}</div>`,
    ),
  );
  clear();
  view.week = week;
  page = "home";
  accept(await (await request("state")).json());
  panel.querySelector(".loading").remove();
  $("steps").insertAdjacentHTML(
    "beforeend",
    button("close", "查看本周材料", "primary"),
  );
  window.scrollTo(0, 0);
}
function search(q = "") {
  const rows = Object.entries(commands)
    .filter(
      ([k, v]) =>
        v.includes(q) &&
        (k !== "generate" || state.progress.completed < state.intent.weeks),
    )
    .map(([k, v]) => button(k, v, "unit", "next"));
  units.forEach((u, i) => {
    if (u.topic.includes(q))
      rows.push(button("switch:" + i, u.topic, "unit", "layers"));
  });
  cards().forEach((a, i) => {
    if (matches(a, q))
      rows.push(
        button("card:" + i, `第 ${a.week} 周 · ${a.title}`, "unit", "paper"),
      );
  });
  $("results").innerHTML = rows.join("") || "<p>没有匹配的命令、单元或材料</p>";
}
function exportsPanel() {
  show(
    "导出教学设计",
    `<h3>${e(state.intent.topic)}</h3><p>${state.progress.completed} 周材料 · ${state.artifacts.filter((a) => a.confirmed).length} 份已确认。导出包含所有已生成版本的当前内容，不包含示例。</p><br>${[
      ["pptx", "PowerPoint · 课件大纲逐页放映"],
      ["md", "Markdown · 完整教学设计"],
      ["txt", "纯文本 · 便于复制排版"],
      ["json", "JSON · 含反馈与历史记录"],
    ]
      .map(([fmt, text]) =>
        fmt === "pptx" && !state.artifacts.length
          ? ""
          : button("download:" + fmt, text, "unit", "download"),
      )
      .join("")}`,
  );
}
async function download(format) {
  const response = await request("export?format=" + format);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await response.blob());
  a.download = state.intent.topic + "." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  panel.close();
  notify("已开始下载");
}
function action(go, b) {
  const [k, x] = go.split(":"),
    i = Number(x);
  if (k === "menu") {
    document.body.classList.toggle("open");
    return;
  }
  document.body.classList.remove("open");
  if (k === "retry") return location.reload();
  if (k === "ask") {
    const input = $("chat-input");
    if (input) {
      input.value = decodeURIComponent(x);
      input.focus();
      input.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    return;
  }
  if (k === "removefile") {
    pendingFiles.splice(i, 1);
    showPendingFiles();
    return;
  }
  if (k === "close") return panel.close();
  if (!state) return;
  if (Object.hasOwn(pages, k)) return navigate(k);
  const t = state.intent,
    p = state.progress;
  switch (k) {
    case "switch":
      return units[i].id === sessionId
        ? navigate("home")
        : switchTo(units[i].id);
    case "new":
      return intent(
        {
          ...t,
          topic: "",
          goals: "",
          automatic: false,
          constraints: "",
          weeks: 4,
        },
        1,
        true,
      );
    case "intent":
      return intent(t, Math.max(1, p.completed), false);
    case "feedback":
      return feedback(state);
    case "hint": {
      const f = $("fields").elements.feedback;
      f.value += (f.value ? "；" : "") + b.textContent;
      f.focus();
      return;
    }
    case "search":
      show(
        "快速查找",
        '<input type="search" id="search" aria-label="搜索" placeholder="命令、单元名称或当前单元材料…"><div id="results"></div>',
      );
      $("search").focus();
      return search();
    case "generate":
      return advance(false);
    case "simulate":
      return show(
        "模拟推进一周",
        `<p>这将实际生成并保存第 ${p.week} 周材料，占用一次生成，自动推进时间也会随之更新。</p>`,
        button("advance", "确认推进", "primary"),
      );
    case "advance":
      return advance(true);
    case "plan":
      return show(
        `第 ${i} 周 · 计划预览`,
        `<p>${e(i === p.week ? p.nextTask : "本周将根据前序材料和最新反馈动态调整。")}</p><div class="note">单元目标：${e(t.goals)}</div>`,
        button("feedback", "反馈学情", "outline") +
          button("generate", `生成第 ${p.week} 周`, "primary"),
      );
    case "week":
      clear();
      view.week = i;
      page = "library";
      break;
    case "filter":
      view.type = types[i - 1] || "";
      break;
    case "view":
      view.grid = Boolean(i);
      localStorage.ccLayout = i ? "grid" : "list";
      break;
    case "clear":
      clear();
      break;
    case "card":
      active = cards()[i];
      return details(active);
    case "details":
      return details(active);
    case "edit":
      return editCard(active);
    case "confirm":
    case "restore":
      return save(
        "revise",
        { artifactId: active.id, operation: k },
        k === "confirm" ? "已确认版本" : "已回退上一版",
      );
    case "copy":
      return navigator.clipboard
        .writeText(
          [
            active.title,
            ...active.content.map((c) => c.heading + "\n" + c.detail),
          ].join("\n\n"),
        )
        .then(() => (b.textContent = "已复制"));
    case "play":
    case "next":
    case "prev":
      slide =
        k === "play"
          ? 0
          : Math.max(
              0,
              Math.min(
                active.content.length - 1,
                slide + (k === "next" ? 1 : -1),
              ),
            );
      return present(active, slide);
    case "export":
      return exportsPanel();
    case "download":
      return download(x);
    case "settings":
      return form(
        "settings",
        "偏好设置",
        input("name", "显示名称", localStorage.ccName || "教师", 20) +
          `<label><input type="checkbox" name="dense" ${localStorage.ccDensity === "compact" ? "checked" : ""}> 紧凑材料列表</label><p>偏好与单元入口保存在当前浏览器，清除网站数据后将丢失入口。</p>`,
        "保存设置",
        false,
      );
    case "help":
      return show(
        "使用指南",
        "<h3>01 · 建立单元</h3><p>新建单元，填写按分号分隔的目标和周期。勾选自动推进后，系统每周生成一组材料。</p><h3>02 · 备课与审阅</h3><p>点击已生成的周次查阅材料，打开卡片可编辑、确认或回退一版。打开课件大纲可使用方向键放映。</p><h3>03 · 学情调整</h3><p>提交反馈只影响后续计划。模拟推进会实际保存下一阶段。</p><h3>快捷操作</h3><p>Ctrl / ⌘ + K 查找命令，Esc 关闭面板。请定期导出备份。</p>",
      );
  }
  render();
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-go]");
  if (b) run(() => action(b.dataset.go, b));
});
panel.oncancel = (ev) => {
  if (busy) ev.preventDefault();
};
document.addEventListener("submit", (ev) => {
  if (ev.target.id === "chat-form") {
    ev.preventDefault();
    run(() => sendChat(ev.target));
  }
});
panel.onsubmit = (ev) => {
  ev.preventDefault();
  const f = ev.target,
    d = new FormData(f),
    obj = Object.fromEntries(d),
    k = f.dataset.action;
  run(async () => {
    if (k === "settings") {
      localStorage.ccName = obj.name.trim();
      localStorage.ccDensity = obj.dense ? "compact" : "normal";
      panel.close();
      return render();
    }
    if (k === "edit")
      return save(
        "revise",
        {
          artifactId: active.id,
          title: obj.title,
          content: d
            .getAll("heading")
            .map((heading, i) => ({ heading, detail: d.getAll("detail")[i] })),
        },
        "材料已更新，可回退上一版",
      );
    if (k === "feedback")
      return save(
        k,
        obj,
        state.progress.completed === state.intent.weeks
          ? "已记录反馈"
          : "下一阶段计划已更新",
      );
    obj.automatic = d.has("automatic");
    obj.weeks = Number(obj.weeks);
    if (k === "new") {
      const id = crypto.randomUUID();
      await request("intent", { intent: obj }, id);
      remember(id, obj, 0);
      switchTo(id);
      return;
    }
    await save("intent", { intent: obj });
  });
};
document.onchange = (ev) => {
  const f = ev.target;
  if (f.id === "chat-files") {
    const selected = [...f.files].map(normalizeFile);
    const next = [...pendingFiles];
    for (const file of selected) {
      const image = file.type.startsWith("image/");
      if (
        ![
          "application/pdf",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "text/plain",
          "text/markdown",
          "text/csv",
          "image/png",
          "image/jpeg",
          "image/webp",
        ].includes(file.type)
      ) {
        notify(`暂不支持 ${file.name}，请查看支持的文件格式`);
        continue;
      }
      if (file.size > (image ? 2 : 5) * 1024 * 1024) {
        notify(`${file.name} 超出大小限制`);
        continue;
      }
      if (
        next.length >= 4 ||
        next.reduce((sum, item) => sum + item.size, 0) + file.size >
          8 * 1024 * 1024
      ) {
        notify("最多 4 个附件，合计不超过 8 MB");
        break;
      }
      next.push(file);
    }
    pendingFiles = next;
    showPendingFiles();
    f.value = "";
    return;
  }
  if (f.id === "week" || f.id === "status") {
    view[f.id] = f.id === "week" ? Number(f.value) : f.value;
    render();
  }
};
document.oninput = (ev) => {
  const f = ev.target;
  if (f.id === "search") search(f.value);
  if (f.id === "query" && !ev.isComposing) {
    view.query = f.value;
    const pos = f.selectionStart;
    render();
    $("query").focus();
    $("query").setSelectionRange(pos, pos);
  }
};
document.onkeydown = (ev) => {
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") {
    ev.preventDefault();
    if (!panel.open) run(() => action("search"));
  }
  if (ev.key === "Escape") document.body.classList.remove("open");
  if (
    ev.key === "Enter" &&
    ev.target.id === "chat-input" &&
    !ev.shiftKey &&
    !ev.isComposing
  ) {
    ev.preventDefault();
    ev.target.form.requestSubmit();
  }
  if (ev.key === "Enter" && ev.target.id === "search" && !ev.isComposing)
    $("results").querySelector("button")?.click();
  if (
    panel.open &&
    panel.className === "slide" &&
    ["ArrowRight", "ArrowLeft"].includes(ev.key)
  )
    action(ev.key === "ArrowRight" ? "next" : "prev");
};
async function init() {
  try {
    accept(await (await request("state")).json());
    const target = {
      materials: "library",
      history: "history",
      export: "export",
      intent: "intent",
      demo: "simulate",
    }[location.hash.slice(1)];
    if (
      target &&
      Object.hasOwn(
        { library: 1, history: 1, export: 1, intent: 1, simulate: 1 },
        target,
      )
    )
      action(
        target === "simulate" && state.progress.completed === state.intent.weeks
          ? "history"
          : target,
      );
  } catch {
    $("app").innerHTML =
      `<div class="box empty">无法载入工作台，请检查连接。${button("retry", "重新加载", "link")}</div>`;
  }
}
init();
