import { esc as e, icon } from "./common/utils.js";
import { button } from "./cards.js";
const panel = document.querySelector("#panel");
export function show(title, body, actions = "", style = "") {
  panel.className = style;
  panel.innerHTML = `<div class="bar between"><h2 id="dialogTitle">${e(title)}</h2><button type="button" data-go="close" aria-label="关闭">${icon("close")}</button></div><div class="body">${body}<div id="error" role="alert"></div></div>${actions ? `<div class="bottom tools">${actions}</div>` : ""}`;
  panel.setAttribute("aria-labelledby", "dialogTitle");
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  (
    panel.querySelector("input:not([type=checkbox]),textarea") ||
    panel.querySelector("button")
  ).focus({ preventScroll: true });
}
export function form(action, title, fields, submit, drawer = true) {
  show(
    title,
    `<form id="fields" data-action="${action}">${fields}</form>`,
    `${button("close", "取消", "outline")}<button form="fields" class="primary">${submit}</button>`,
    drawer ? "drawer" : "",
  );
}
export const input = (
  name,
  label,
  value,
  max = 80,
  area = false,
  required = true,
) =>
  `<label>${label}${area ? `<textarea name="${name}" maxlength="${max}" ${required ? "required" : ""}>${e(value)}</textarea>` : `<input name="${name}" maxlength="${max}" value="${e(value)}" ${required ? "required" : ""}>`}</label>`;
export function intent(t, min, create) {
  form(
    create ? "new" : "intent",
    create ? "新建教学单元" : "编辑教学意图",
    `
 ${input("topic", "单元主题", t.topic, 120)}<div class="pair">${input("subject", "学科", t.subject)}${input("grade", "学段 / 年级", t.grade)}</div>
 ${input("goals", "单元目标 · 多项目标用分号分隔", t.goals, 2000, true)}
 <div class="pair"><label>周期（周）<input type="number" name="weeks" min="${min}" max="52" value="${t.weeks}" required></label>${input("difficulty", "难度", t.difficulty, 100, false, false)}</div>
 ${input("style", "教学风格", t.style, 100, false, false)}${input("constraints", "课程安排与特殊约束", t.constraints, 1000, true, false)}
 <label><input type="checkbox" name="automatic" ${t.automatic ? "checked" : ""}> 每周自动生成下一阶段</label><p>启用后从保存起约 7 天生成下一周，完成全部阶段后停止。修改意图不会覆盖已有材料。</p>`,
    create ? "创建单元" : "保存并重新规划",
  );
}
export function details(a) {
  show(
    a.type + " · 第 " + a.week + " 周",
    `<h2>${e(a.title)}</h2>${a.sample ? '<div class="note">这是示例材料，不计入单元进度和导出。</div>' : ""}${a.content.map((c) => `<h3>${e(c.heading)}</h3><p>${e(c.detail)}</p>`).join("")}${a.rationale ? `<div class="note"><b>设计理由</b><p>${e(a.rationale)}</p></div>` : ""}`,
    `${button("copy", "复制", "outline")}${a.type === "课件大纲" ? button("play", "放映", "outline", "play") : ""}${a.sample ? button("generate", "生成第一周", "primary") : `${a.previous ? button("restore", "回退上一版", "outline") : ""}${button("edit", "编辑", "outline", "edit")}${a.confirmed ? '<span class="tag ok">已确认</span>' : button("confirm", "确认版本", "primary", "check")}`}`,
    "drawer",
  );
}
export function editCard(a) {
  form(
    "edit",
    "编辑材料",
    input("title", "标题", a.title, 180) +
      a.content
        .map(
          (c, i) =>
            `<section>${input("heading", `第 ${i + 1} 项`, c.heading, 180)}${input("detail", "正文", c.detail, 2000, true)}</section>`,
        )
        .join(""),
    "保存修改",
  );
}
export function present(a, i) {
  const page = a.content[i];
  show(
    `${a.title} · ${i + 1} / ${a.content.length}`,
    `<article><h1>${e(page.heading)}</h1><p>${e(page.detail)}</p></article>`,
    `${button("details", "结束放映", "outline")}${i ? button("prev", "上一页", "outline", "back") : ""}${i < a.content.length - 1 ? button("next", "下一页", "primary", "next") : ""}`,
    "slide",
  );
}
export function feedback(state) {
  form(
    "feedback",
    "反馈学情",
    `${state.feedback ? `<div class="note">上次反馈：${e(state.feedback)}</div>` : ""}<p>写下学生的困难和实际进度，下一阶段将以本次反馈为准。请勿填写学生姓名等个人信息。</p><br>${input("feedback", "课堂观察与调整建议", "", 2000, true)}<div class="tools">${["增加分层练习", "放慢进度，巩固基础", "提高挑战难度", "增加可视化讲解"].map((t) => button("hint", t, "outline")).join("")}</div>`,
    state.progress.completed === state.intent.weeks
      ? "记录反馈"
      : "提交并重规划",
    false,
  );
}
