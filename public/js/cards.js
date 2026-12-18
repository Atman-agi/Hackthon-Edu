import { chatPanel } from "./chat.js?v=4";
import { esc as e, icon, types, badge } from "./common/utils.js";
export const button = (go, label, style = "", symbol = "") =>
  `<button type="button" data-go="${go}" class="${style}">${symbol ? icon(symbol) : ""}${e(label)}</button>`;
export const unitRow = (u, i) =>
  `<button type="button" class="unit" data-go="switch:${i}">${badge(i % 4)}<span class="grow"><strong class="cut">${e(u.topic)}</strong><small>${e(u.grade)} · ${e(u.subject)} · 最近查看 ${u.completed}/${u.weeks} 周</small></span>${icon("next")}</button>`;
export const samples = [
  [
    "水循环的六个关键环节",
    ["能量来源", "太阳辐射使地表的液态水蒸发，植物通过蒸腾释放水汽。"],
    [
      "从云到雨",
      "水汽随气流上升并冷却，凝结成小水滴。水滴碰并增大后形成降水。",
    ],
    [
      "回到地表",
      "一部分水下渗补给地下水，其余沿地表形成径流。画箭头表示它们的去向。",
    ],
  ],
  [
    "一滴水的旅行：从地面到云端",
    [
      "雨后，水去了哪里？",
      "昨天操场有一片积水，今天却不见了。除了蒸发，还有哪些可能？",
    ],
    [
      "对比观察",
      "将等量的水分别放在浅盘和湿布上。保持温度和风速相同，预测哪里会干得更快。",
    ],
    [
      "绘制路径",
      "从一滴雨水出发，画出两条回到海洋的不同路线。用蓝色标记水的运动，用橙色标记能量输入。",
    ],
    [
      "出口条",
      "为什么雨后的城市路面比林地更容易积水？请用“下渗”和“径流”解释。",
    ],
  ],
  [
    "小组探究：在袋中模拟水循环",
    [
      "准备 · 3 分钟",
      "每组领取透明密封袋、记号笔和少量水。在袋外画出海面和云层。",
    ],
    [
      "观察 · 15 分钟",
      "向袋内加入少量水，封口后贴到向阳窗边。每隔五分钟记录袋壁变化，若未出现水珠，延长观察至下一课。",
    ],
    [
      "讨论 · 5 分钟",
      "水珠来自哪里？哪些过程在袋中看不到？用观察证据和模型局限各写一句话。",
    ],
  ],
  [
    "水循环与天气 · 分层检测",
    [
      "理解",
      "冷饮瓶外的水珠来自哪里？参考：空气中的水汽遇冷凝结，并非从瓶内渗出。",
    ],
    [
      "应用",
      "同一场降雨后，草地与停车场的地表径流有何差异？参考：草地利于下渗，径流通常较少。",
    ],
    [
      "拓展",
      "一周连续下雨，能否说明当地气候变湿？参考：不能，需比较多年同期降水记录。",
    ],
  ],
].map(([title, ...rows], i) => ({
  title,
  type: types[i],
  week: 1,
  sample: true,
  content: rows.map(([heading, detail]) => ({ heading, detail })),
}));
export function materials(cards, view, library) {
  const { week, type, grid, status, query } = view;
  const weeks = [...new Set(cards.map((a) => a.week))];
  const displayed = cards
    .map((a, i) => ({ a, i }))
    .filter(
      ({ a }) =>
        (!week || week === a.week) &&
        (!type || a.type === type) &&
        (!status || Boolean(a.confirmed) === (status === "yes")) &&
        (!query || matches(a, query)),
    );
  return `<section class="box"><div class="between"><h2>${library ? "材料库" : "教学材料"} <small> ${cards[0]?.sample ? "示例预览" : displayed.length + " 份"}</small></h2><div class="tools">
 ${weeks.length > 1 ? `<select id="week" aria-label="选择周次"><option value="0">全部周次</option>${weeks.map((w) => `<option value="${w}" ${week === w ? "selected" : ""}>第 ${w} 周</option>`).join("")}</select>` : ""}
 <div class="switch">${["list", "home"].map((name, i) => `<button aria-label="${i ? "网格" : "列表"}视图" data-go="view:${i}" class="${Boolean(i) === grid ? "active" : ""}">${icon(name)}</button>`).join("")}</div></div></div>
 ${library ? `<div class="row" style="margin-top:16px"><input class="grow" id="query" placeholder="搜索标题与正文" value="${e(query)}"><select id="status" aria-label="确认状态"><option value="">全部状态</option><option value="yes" ${status === "yes" ? "selected" : ""}>已确认</option><option value="no" ${status === "no" ? "selected" : ""}>待确认</option></select></div>` : ""}
 <div class="tabs">${["", ...types].map((t, i) => button("filter:" + i, t || "全部", type === t ? "active" : "")).join("")}</div>
 <div class="cards ${grid ? "grid" : ""}">${displayed.map(({ a, i }) => `<button data-go="card:${i}" class="material">${badge(types.indexOf(a.type))}<span class="grow"><strong>${e(a.title)}</strong><small>${a.type}　·　第 ${a.week} 周　·　${a.content.length} ${a.type === "课件大纲" ? "页" : "项"}</small></span><span class="tag ${a.confirmed ? "ok" : ""}">${a.sample ? "示例" : a.confirmed ? "已确认" : "待确认"}</span>${icon("next")}</button>`).join("")}</div>
 ${!displayed.length ? `<div class="empty"><p>${cards.length ? "没有符合条件的材料" : "生成第一周后，知识结构、课件、活动与练习会出现在这里。"}</p>${button(cards.length ? "clear" : "generate", cards.length ? "重置筛选" : "生成第一周", "link")}</div>` : ""}</section>`;
}
export function matches(a, q) {
  return [a.title, a.type, ...a.content.flatMap((c) => [c.heading, c.detail])]
    .join(" ")
    .toLowerCase()
    .includes(q.trim().toLowerCase());
}
export function history(events) {
  return events.length
    ? events
        .map(
          (ev) =>
            `<div class="event"><div class="between"><strong>${e(ev.kind)}</strong><small>${new Date(ev.createdAt).toLocaleString("zh-CN")}</small></div><p>${e(ev.message)}</p></div>`,
        )
        .join("")
    : '<p class="empty">保存意图、生成或修改材料后，操作会记录在这里。</p>';
}
export function roadmap({ progress: p, intent: t, artifacts }) {
  const pct = Math.round((p.completed * 100) / p.total);
  const goals = t.goals
    .split(/[；;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return `<section class="box"><div class="between"><h2>单元进度</h2>${button("intent", t.automatic ? "自动推进" : "手动推进", "link", "calendar")}</div>
 <div class="row stats"><div class="ring" style="--pct:${pct}%"><strong>${pct}%</strong></div><div><b>${p.completed === p.total ? "已完成" : `第 ${p.week} 周`} <small>/ 共 ${p.total} 周</small></b><p>已生成 ${p.completed} 周 · ${artifacts.length} 份材料</p></div></div>
 <div class="milestones">${Array.from({ length: p.total }, (_, i) => {
   const w = i + 1,
     done = w <= p.completed,
     now = w === p.completed + 1;
   const goal =
     goals.length > 1
       ? goals[Math.floor((i * goals.length) / p.total)]
       : i === 0
         ? "核心概念建构"
         : w === p.total
           ? "综合迁移与评价"
           : `探究深化 ${i}`;
   return `<button class="${done ? "done" : now ? "now" : ""}" data-go="${done ? "week:" + w : "plan:" + w}"><i>${done ? icon("check") : ""}</i>第 ${w} 周<span class="cut grow">${e(goal)}</span><small>${done ? "已生成" : now ? "下一步" : "待推进"}</small></button>`;
 }).join("")}</div></section>`;
}
export function dashboard(state, cards, view) {
  const { intent: t, progress: p, events } = state,
    complete = p.completed === p.total;
  return `<section class="hero"><div class="row"><span>${e(t.subject)}</span>${e(t.grade)}　·　${t.weeks} 周单元　·　${e(t.style || "自主设计")}</div><h1>${e(t.topic)}</h1><p>${e(t.goals.slice(0, 85))}${t.goals.length > 85 ? "…" : ""}</p><div class="tools">${complete ? button("export", "导出单元", "", "download") : button("generate", "生成第 " + p.week + " 周", "", "spark")}${button("intent", "编辑意图", "", "edit")}</div></section>${chatPanel(state)}
 <div class="columns"><div>${materials(cards, view, false)}<section class="box"><div class="between"><h2>最近动态</h2>${button("history", "查看全部", "link")}</div>${history(events.slice(0, 3))}</section></div>
 <div>${roadmap(state)}<section class="box agent"><h2 class="row">${icon("spark")}智能备课助手</h2><p>${complete ? "单元材料已生成，可以逐项确认，或进入课件放映。" : cards[0]?.sample ? "先预览左侧的水循环示例，或编辑意图换成你的单元。生成第一周后，就能根据课堂反馈调整后续设计。" : e(p.nextTask || t.goals)}</p>${button("feedback", "反馈学情", "", "chat")}</section>${complete ? "" : button("simulate", "模拟推进一周", "link", "play")}</div></div>`;
}
