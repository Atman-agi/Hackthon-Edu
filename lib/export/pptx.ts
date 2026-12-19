import PptxGenJS from "pptxgenjs";
import type { Artifact, CardItem, Intent } from "@/types/state";

const FONT = "Microsoft YaHei";
type Slide = ReturnType<PptxGenJS["addSlide"]>;

const C = {
  ink: "14213D",
  deep: "101D35",
  navy: "183153",
  blue: "2F6BFF",
  blueDark: "214FC9",
  sky: "EAF2FF",
  cyan: "66D6E2",
  teal: "0F9D8A",
  tealDark: "0B7568",
  mint: "EAF7F3",
  paper: "F7F8FA",
  white: "FFFFFF",
  cream: "F6F4EE",
  line: "DEE5EF",
  text: "26354D",
  muted: "6C7A90",
  gold: "F2B755",
  amber: "FFF2D8",
  coral: "EC7D62",
  rose: "FFE8E2",
  purple: "6E5BE8",
  lilac: "EEE9FF",
  paleLine: "D3DCE8",
};
const ACCENTS = [C.blue, C.teal, C.purple, C.coral, C.gold, C.blueDark];
const TYPE_ORDER = ["知识结构", "课件大纲", "活动设计", "练习清单"];

const clean = (value: unknown, max = 1000) =>
  String(value ?? "")
    .trim()
    .slice(0, max);
const stripLead = (value: unknown) =>
  clean(value)
    .replace(/^第\s*\d+\s*页\s*[｜|:：\-—]?\s*/, "")
    .replace(/^第\s*\d+\s*课时\s*[｜|:：\-—]?\s*/, "")
    .replace(/^环节\s*\d+\s*[｜|:：\-—]?\s*/, "")
    .trim();
const shorten = (value: unknown, max: number) => {
  const text = clean(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};
const sentenceItems = (item: CardItem) => {
  if (item.bullets?.length) return item.bullets.slice(0, 6);
  const sentences =
    clean(item.detail).match(/[^。！？；\n]+[。！？；]?/g) || [];
  const bullets = sentences
    .map((part) => part.trim())
    .filter((part) => part.length > 3);
  return bullets.length ? bullets.slice(0, 4) : [clean(item.detail, 120)];
};

function goalList(goals: string) {
  const list = goals
    .split(/[；;\n]+/)
    .map((goal) => goal.trim())
    .filter(Boolean);
  return list.length ? list : ["围绕单元主题建立核心理解并完成迁移应用"];
}

export function buildPresentation(intent: Intent, artifacts: Artifact[]) {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "ClassCanvas";
  pptx.company = "ClassCanvas";
  pptx.subject = `${intent.subject} · ${intent.grade}`;
  pptx.title = intent.topic;
  pptx.theme = {
    headFontFace: FONT,
    bodyFontFace: FONT,
  };

  const ordered = [...artifacts].sort(
    (a, b) =>
      a.week - b.week ||
      TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type),
  );
  const weeks = [...new Set(ordered.map((artifact) => artifact.week))].sort(
    (a, b) => a - b,
  );
  const goals = goalList(intent.goals || "");
  let page = 0;

  const newSlide = (background = C.paper) => {
    const slide = pptx.addSlide();
    slide.background = { color: background };
    page += 1;
    return slide;
  };
  const rect = (
    slide: Slide,
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    options: { rounded?: boolean; line?: string; lineWidth?: number } = {},
  ) => {
    slide.addShape(
      options.rounded ? pptx.ShapeType.roundRect : pptx.ShapeType.rect,
      {
        x,
        y,
        w,
        h,
        fill: { color },
        line: options.line
          ? { color: options.line, width: options.lineWidth ?? 1 }
          : { color, width: 0 },
        ...(options.rounded ? { rectRadius: 0.08 } : {}),
      },
    );
  };
  const circle = (
    slide: Slide,
    x: number,
    y: number,
    size: number,
    color: string,
    line?: string,
  ) => {
    slide.addShape(pptx.ShapeType.ellipse, {
      x,
      y,
      w: size,
      h: size,
      fill: { color },
      line: line ? { color: line, width: 1 } : { color, width: 0 },
    });
  };
  const text = (
    slide: Slide,
    value: unknown,
    x: number,
    y: number,
    w: number,
    h: number,
    options: {
      size?: number;
      color?: string;
      bold?: boolean;
      align?: "left" | "center" | "right";
      valign?: "top" | "middle" | "bottom";
      margin?: number;
      spacing?: number;
      line?: number;
    } = {},
  ) => {
    slide.addText(clean(value, 8000), {
      x,
      y,
      w,
      h,
      fontFace: FONT,
      fontSize: options.size ?? 14,
      color: options.color ?? C.text,
      bold: options.bold ?? false,
      align: options.align ?? "left",
      valign: options.valign ?? "top",
      margin: options.margin ?? 0,
      fit: "shrink",
      ...(options.spacing ? { charSpacing: options.spacing } : {}),
      ...(options.line ? { lineSpacingMultiple: options.line } : {}),
    });
  };
  const tag = (
    slide: Slide,
    label: string,
    x: number,
    y: number,
    w: number,
    fill: string,
    color: string,
    size = 10.5,
  ) => {
    rect(slide, x, y, w, 0.32, fill, { rounded: true });
    text(slide, label, x, y + 0.02, w, 0.27, {
      size,
      color,
      bold: true,
      align: "center",
      valign: "middle",
    });
  };
  const footer = (slide: Slide, label: string, dark = false) => {
    rect(slide, 0.65, 7.06, 12.03, 0.012, dark ? "2C446C" : C.line);
    text(slide, "CLASSCANVAS", 0.65, 7.13, 2.2, 0.2, {
      size: 8,
      color: dark ? "8FA6CC" : C.muted,
      bold: true,
      spacing: 1,
    });
    text(slide, `${intent.subject} · ${intent.grade}`, 3.1, 7.13, 6.5, 0.2, {
      size: 8,
      color: dark ? "8FA6CC" : C.muted,
      align: "center",
    });
    text(
      slide,
      `${label ? `${label} · ` : ""}${String(page).padStart(2, "0")}`,
      9.5,
      7.13,
      3.18,
      0.2,
      {
        size: 8,
        color: dark ? "8FA6CC" : C.muted,
        align: "right",
      },
    );
  };
  const header = (
    slide: Slide,
    eyebrow: string,
    title: string,
    dark = false,
    accent = C.blue,
  ) => {
    rect(slide, 0.65, 0.52, 0.38, 0.055, accent);
    text(slide, eyebrow, 1.15, 0.43, 9.8, 0.26, {
      size: 9.5,
      color: dark ? C.cyan : accent,
      bold: true,
      spacing: 1.2,
    });
    text(slide, title, 0.65, 0.8, 11.95, 0.75, {
      size: 26,
      color: dark ? C.white : C.ink,
      bold: true,
      line: 1.05,
    });
  };

  // 1. Cover
  const cover = newSlide(C.deep);
  circle(cover, 8.4, -2.35, 7.7, "1A3158");
  circle(cover, 10.4, -0.3, 5.4, "224173");
  circle(cover, 11.55, 0.55, 3.5, C.blue);
  circle(cover, 12.7, 0.45, 1.1, C.cyan);
  rect(cover, 0, 6.42, 13.333, 0.055, C.cyan);
  rect(cover, 0, 6.48, 13.333, 0.03, C.purple);
  text(cover, "CLASSCANVAS  ·  INSTRUCTIONAL DESIGN", 0.85, 0.85, 7.4, 0.3, {
    size: 10.5,
    color: C.cyan,
    bold: true,
    spacing: 1.8,
  });
  rect(cover, 0.85, 1.33, 0.6, 0.06, C.gold);
  text(cover, intent.topic, 0.85, 1.65, 7.85, 1.85, {
    size: 40,
    color: C.white,
    bold: true,
    line: 1.12,
  });
  text(cover, shorten(intent.goals, 105), 0.88, 3.75, 7.15, 1.05, {
    size: 15,
    color: "C9D8F0",
    line: 1.35,
  });
  const coverTags = [
    intent.subject,
    intent.grade,
    `${intent.weeks} 周单元`,
    intent.style || "探究式",
  ].filter(Boolean);
  let tagX = 0.88;
  coverTags.forEach((label, i) => {
    const width = Math.min(2.15, 0.31 + label.length * 0.14);
    tag(
      cover,
      label,
      tagX,
      5.25,
      width,
      "223D67",
      i === 0 ? C.cyan : "E3ECFA",
      10.5,
    );
    tagX += width + 0.13;
  });
  text(
    cover,
    `难度：${intent.difficulty || "适中"}    ·    ${intent.constraints || "按周推进"}`,
    0.88,
    5.92,
    7.2,
    0.3,
    {
      size: 10.5,
      color: "9FB5D5",
    },
  );
  circle(cover, 9.63, 2.2, 2.55, "254A88", "4A76B9");
  text(cover, String(intent.weeks), 9.63, 2.48, 2.55, 1.15, {
    size: 56,
    color: C.white,
    bold: true,
    align: "center",
    valign: "middle",
  });
  text(cover, "WEEKS · 周单元", 9.63, 3.75, 2.55, 0.35, {
    size: 10,
    color: C.cyan,
    bold: true,
    align: "center",
    spacing: 1.4,
  });
  text(cover, `包含 ${ordered.length} 份教学设计材料`, 8.05, 6.75, 4.4, 0.25, {
    size: 9.5,
    color: "8FA6CC",
    align: "right",
  });
  cover.addNotes(
    `《${intent.topic}》教学设计\n${intent.subject} · ${intent.grade} · ${intent.weeks} 周\n单元目标：${intent.goals}`,
  );

  // 2. Overview
  const overview = newSlide(C.cream);
  header(overview, "UNIT OVERVIEW  ·  单元总览", "教学设计总览");
  text(overview, "单元目标", 0.65, 1.72, 4, 0.35, {
    size: 15,
    bold: true,
    color: C.ink,
  });
  const displayedGoals = goals.slice(0, 5);
  const goalHeight = Math.min(0.86, 3.82 / displayedGoals.length - 0.1);
  displayedGoals.forEach((goal, index) => {
    const y = 2.15 + index * (goalHeight + 0.12);
    rect(overview, 0.65, y, 7.25, goalHeight, C.white, {
      rounded: true,
      line: C.line,
    });
    circle(
      overview,
      0.87,
      y + (goalHeight - 0.38) / 2,
      0.38,
      index === 0 ? C.blue : C.sky,
    );
    text(
      overview,
      String(index + 1),
      0.87,
      y + (goalHeight - 0.32) / 2 + 0.01,
      0.38,
      0.28,
      {
        size: 11,
        bold: true,
        align: "center",
        valign: "middle",
        color: index === 0 ? C.white : C.blue,
      },
    );
    text(overview, goal, 1.46, y + 0.11, 6.15, goalHeight - 0.18, {
      size: 13.2,
      color: C.text,
      valign: "middle",
      line: 1.25,
    });
  });
  rect(overview, 8.28, 1.7, 4.4, 4.98, C.navy, { rounded: true });
  text(overview, "教学信息", 8.63, 2.02, 3.7, 0.38, {
    size: 16,
    bold: true,
    color: C.white,
  });
  rect(overview, 8.63, 2.48, 0.5, 0.045, C.cyan);
  const info = [
    ["学科", intent.subject],
    ["学段 / 年级", intent.grade],
    ["单元周期", `${intent.weeks} 周`],
    ["教学风格", intent.style || "探究式"],
    ["难度", intent.difficulty || "适中"],
    ["课堂约束", intent.constraints || "按周推进"],
  ];
  info.forEach(([label, value], index) => {
    const y = 2.77 + index * 0.58;
    text(overview, label, 8.63, y, 1.2, 0.25, { size: 9.5, color: "8FA6CC" });
    text(overview, shorten(value, 24), 9.78, y - 0.02, 2.55, 0.45, {
      size: 11.5,
      color: C.white,
      bold: true,
    });
    if (index < info.length - 1)
      rect(overview, 8.63, y + 0.43, 3.7, 0.009, "2B4269");
  });
  text(
    overview,
    `已生成 ${weeks.length} 周 · ${ordered.length} 份材料`,
    8.63,
    6.22,
    3.7,
    0.28,
    {
      size: 9.5,
      color: C.cyan,
    },
  );
  footer(overview, "单元总览");
  overview.addNotes(
    `单元目标：\n${goals.map((goal, index) => `${index + 1}. ${goal}`).join("\n")}`,
  );

  // 3. Roadmap
  if (weeks.length) {
    const roadmap = newSlide(C.paper);
    header(roadmap, "LEARNING ROADMAP  ·  进度路线", "学习路线图 · 按周推进");
    const total = Math.min(intent.weeks, 10);
    const cols = total <= 4 ? total : total <= 6 ? 3 : total <= 8 ? 4 : 5;
    const rows = Math.ceil(total / cols);
    const gap = 0.18;
    const cardW = (12.03 - gap * (cols - 1)) / cols;
    const cardH = rows === 1 ? 3.45 : 2.04;
    for (let i = 0; i < total; i++) {
      const week = i + 1;
      const row = Math.floor(i / cols);
      const col = i % cols;
      const x = 0.65 + col * (cardW + gap);
      const y = 1.95 + row * (cardH + 0.23);
      const done = weeks.includes(week);
      const accent = ACCENTS[i % ACCENTS.length];
      rect(roadmap, x, y, cardW, cardH, C.white, {
        rounded: true,
        line: done ? accent : C.line,
        lineWidth: done ? 1.4 : 1,
      });
      rect(roadmap, x + 0.18, y + 0.18, 0.44, 0.045, accent);
      text(
        roadmap,
        `W${String(week).padStart(2, "0")}`,
        x + 0.18,
        y + 0.33,
        1.3,
        0.34,
        {
          size: 15,
          bold: true,
          color: accent,
          spacing: 0.5,
        },
      );
      tag(
        roadmap,
        done ? "已生成" : "待推进",
        x + cardW - 0.95,
        y + 0.25,
        0.77,
        done ? C.mint : C.amber,
        done ? C.tealDark : "9A6518",
        8.5,
      );
      const goal =
        goals[
          Math.min(
            goals.length - 1,
            Math.floor((i * goals.length) / Math.max(total, 1)),
          )
        ];
      text(roadmap, `第 ${week} 周`, x + 0.18, y + 0.84, cardW - 0.36, 0.28, {
        size: 12,
        bold: true,
        color: C.ink,
      });
      text(
        roadmap,
        shorten(goal, rows === 1 ? 64 : 48),
        x + 0.18,
        y + 1.18,
        cardW - 0.36,
        cardH - 1.35,
        {
          size: rows === 1 ? 12 : 10.8,
          color: C.muted,
          line: 1.28,
        },
      );
    }
    if (intent.weeks > total)
      text(
        roadmap,
        `其余 ${intent.weeks - total} 周可由教师继续通过对话生成`,
        0.65,
        6.57,
        11.9,
        0.25,
        {
          size: 10,
          color: C.muted,
          align: "right",
        },
      );
    footer(roadmap, "学习路线");
    roadmap.addNotes(
      weeks
        .map(
          (week) =>
            `第 ${week} 周：已生成 ${ordered.filter((item) => item.week === week).length} 份材料`,
        )
        .join("\n"),
    );
  }

  weeks.forEach((week, weekIndex) => {
    const weekArtifacts = ordered.filter((artifact) => artifact.week === week);
    const outlineCard = weekArtifacts.find(
      (artifact) => artifact.type === "课件大纲",
    );
    const outlineTitle = outlineCard ? stripLead(outlineCard.title) : "";
    const weekTitle =
      !outlineTitle || outlineTitle === "课件大纲"
        ? `${intent.topic} · 第 ${week} 周`
        : outlineTitle;
    const accent = ACCENTS[weekIndex % ACCENTS.length];

    // Divider
    const divider = newSlide(C.navy);
    circle(divider, 9.85, -1.7, 5.0, "213F73");
    circle(divider, 11.28, 1.2, 2.65, "2A5192");
    text(divider, `W${String(week).padStart(2, "0")}`, 8.15, 0.85, 4.4, 2.05, {
      size: 108,
      bold: true,
      color: "25467C",
      align: "right",
    });
    rect(divider, 0.85, 1.72, 0.58, 0.055, C.cyan);
    text(
      divider,
      `WEEK ${String(week).padStart(2, "0")}  ·  第 ${week} 周`,
      1.6,
      1.58,
      7.7,
      0.34,
      {
        size: 11,
        bold: true,
        color: C.cyan,
        spacing: 1.5,
      },
    );
    text(divider, weekTitle, 0.85, 2.18, 9.82, 1.5, {
      size: 34,
      bold: true,
      color: C.white,
      line: 1.12,
    });
    text(
      divider,
      `本周包含 ${weekArtifacts.length} 份教学材料，围绕「${shorten(goals[Math.min(goals.length - 1, weekIndex)], 72)}」展开。`,
      0.88,
      3.95,
      8.75,
      0.65,
      {
        size: 14,
        color: "C6D6EE",
        line: 1.3,
      },
    );
    let typeX = 0.87;
    weekArtifacts.forEach((artifact, index) => {
      tag(
        divider,
        artifact.type,
        typeX,
        5.18,
        1.35,
        "244271",
        index === 0 ? C.cyan : "D6E4F7",
        10,
      );
      typeX += 1.49;
    });
    footer(divider, `第 ${week} 周`, true);
    divider.addNotes(
      `第 ${week} 周：${weekTitle}\n本周目标：${goals[Math.min(goals.length - 1, weekIndex)]}`,
    );

    // Knowledge structure
    const knowledgeCards = weekArtifacts.filter(
      (artifact) => artifact.type === "知识结构",
    );
    knowledgeCards.forEach((artifact, cardIndex) => {
      const chunks: CardItem[][] = [];
      for (let i = 0; i < artifact.content.length; i += 4)
        chunks.push(artifact.content.slice(i, i + 4));
      chunks.forEach((items, chunkIndex) => {
        const slide = newSlide(C.paper);
        header(
          slide,
          `KNOWLEDGE MAP  ·  第 ${week} 周 · 知识结构${chunks.length > 1 ? ` ${chunkIndex + 1}/${chunks.length}` : ""}`,
          cardIndex > 0 || chunkIndex > 0
            ? `${stripLead(artifact.title)}（续）`
            : stripLead(artifact.title),
        );
        const count = items.length;
        const cols = count <= 2 ? count : 2;
        const rows = Math.ceil(count / cols);
        const gap = 0.2;
        const cardW = (12.03 - gap * (cols - 1)) / cols;
        const cardH = rows === 1 ? 3.85 : 2.25;
        items.forEach((item, index) => {
          const row = Math.floor(index / cols);
          const col = index % cols;
          const x = 0.65 + col * (cardW + gap);
          const y = 1.78 + row * (cardH + 0.2);
          const color = ACCENTS[index % ACCENTS.length];
          rect(slide, x, y, cardW, cardH, C.white, {
            rounded: true,
            line: C.line,
          });
          rect(slide, x + 0.2, y + 0.2, 0.42, 0.045, color);
          circle(slide, x + cardW - 0.68, y + 0.18, 0.38, C.paper);
          text(
            slide,
            String(chunkIndex * 4 + index + 1).padStart(2, "0"),
            x + cardW - 0.68,
            y + 0.24,
            0.38,
            0.24,
            {
              size: 9.5,
              bold: true,
              align: "center",
              color,
            },
          );
          text(
            slide,
            shorten(stripLead(item.heading), 24),
            x + 0.2,
            y + 0.72,
            cardW - 0.4,
            0.38,
            {
              size: 15.5,
              bold: true,
              color: C.ink,
            },
          );
          text(
            slide,
            rows === 1 ? item.detail : shorten(item.detail, 105),
            x + 0.2,
            y + 1.2,
            cardW - 0.4,
            cardH - 1.34,
            {
              size: rows === 1 ? 13.5 : 12.1,
              color: C.muted,
              line: 1.34,
            },
          );
        });
        footer(slide, `第 ${week} 周 · 知识结构`);
        slide.addNotes(
          items
            .map(
              (item) =>
                `${item.heading}\n${item.detail}${item.bullets?.length ? `\n${item.bullets.map((b) => `• ${b}`).join("\n")}` : ""}${item.note ? `\n讲解提示：${item.note}` : ""}`,
            )
            .join("\n\n"),
        );
      });
    });

    // Courseware outline
    const outlineCards = weekArtifacts.filter(
      (artifact) => artifact.type === "课件大纲",
    );
    outlineCards.forEach((artifact) => {
      artifact.content.forEach((item, index) => {
        const title = stripLead(item.heading);
        const bullets = sentenceItems(item);
        const variant = index % 4;
        if (variant === 0) {
          const slide = newSlide(C.paper);
          header(
            slide,
            `WEEK ${String(week).padStart(2, "0")}  ·  SLIDE ${String(index + 1).padStart(2, "0")}`,
            title,
          );
          rect(slide, 0.65, 1.75, 7.65, 1.26, C.sky, { rounded: true });
          rect(slide, 0.65, 1.75, 0.075, 1.26, C.blue);
          text(slide, item.detail, 0.92, 1.94, 7.12, 0.92, {
            size: 13.2,
            color: C.text,
            line: 1.38,
          });
          const count = Math.min(bullets.length, 5);
          const rowGap = 0.14;
          const rowH = (3.2 - rowGap * (count - 1)) / count;
          bullets.slice(0, 5).forEach((bullet, bulletIndex) => {
            const y = 3.25 + bulletIndex * (rowH + rowGap);
            circle(
              slide,
              0.7,
              y + (rowH - 0.31) / 2,
              0.31,
              bulletIndex === 0 ? C.blue : C.sky,
            );
            text(
              slide,
              String(bulletIndex + 1),
              0.7,
              y + (rowH - 0.26) / 2 + 0.01,
              0.31,
              0.23,
              {
                size: 9,
                bold: true,
                color: bulletIndex === 0 ? C.white : C.blue,
                align: "center",
              },
            );
            text(slide, bullet, 1.17, y + 0.02, 7.02, rowH - 0.04, {
              size: 13.2,
              color: C.text,
              valign: "middle",
              line: 1.28,
            });
          });
          rect(slide, 8.61, 1.75, 4.07, 4.78, C.navy, { rounded: true });
          text(slide, "教师讲解提示", 8.94, 2.06, 3.42, 0.32, {
            size: 14,
            bold: true,
            color: C.white,
          });
          rect(slide, 8.94, 2.49, 0.48, 0.045, C.cyan);
          text(
            slide,
            item.note ||
              "结合本页要点组织提问，先让学生预测，再呈现解释，并请学生用证据说明理由。",
            8.94,
            2.78,
            3.4,
            3.2,
            {
              size: 12.8,
              color: "D3E0F4",
              line: 1.42,
            },
          );
          tag(slide, "教学展开", 8.94, 5.97, 1.15, "244271", C.cyan, 9);
          footer(slide, `第 ${week} 周 · 课件大纲`);
          slide.addNotes(
            `${title}\n\n${item.detail}\n\n讲解提示：${item.note || "围绕要点组织提问与互动。"}\n\n要点：\n${bullets.map((b) => `• ${b}`).join("\n")}`,
          );
        } else if (variant === 1) {
          const slide = newSlide(C.paper);
          header(
            slide,
            `WEEK ${String(week).padStart(2, "0")}  ·  SLIDE ${String(index + 1).padStart(2, "0")}`,
            title,
          );
          text(slide, item.detail, 0.65, 1.78, 12.03, 0.88, {
            size: 13.5,
            color: C.text,
            line: 1.35,
          });
          const shown = bullets.slice(0, 6);
          const cols =
            shown.length <= 3
              ? Math.max(shown.length, 1)
              : shown.length === 4
                ? 2
                : 3;
          const rows = Math.ceil(shown.length / cols);
          const gap = 0.2;
          const cardW = (12.03 - gap * (cols - 1)) / cols;
          const cardH = rows === 1 ? 2.95 : 1.78;
          shown.forEach((bullet, bulletIndex) => {
            const row = Math.floor(bulletIndex / cols);
            const col = bulletIndex % cols;
            const x = 0.65 + col * (cardW + gap);
            const y = 2.86 + row * (cardH + 0.19);
            const color = ACCENTS[bulletIndex % ACCENTS.length];
            rect(slide, x, y, cardW, cardH, C.white, {
              rounded: true,
              line: C.line,
            });
            rect(slide, x, y, cardW, 0.065, color);
            text(
              slide,
              String(bulletIndex + 1).padStart(2, "0"),
              x + 0.2,
              y + 0.22,
              0.8,
              0.3,
              {
                size: 12,
                bold: true,
                color,
              },
            );
            text(slide, bullet, x + 0.2, y + 0.66, cardW - 0.4, cardH - 0.85, {
              size: rows === 1 ? 13.5 : 12.2,
              color: C.text,
              line: 1.32,
            });
          });
          footer(slide, `第 ${week} 周 · 课件大纲`);
          slide.addNotes(
            `${title}\n\n${item.detail}\n\n讲解提示：${item.note || "请学生逐条说明观点并补充证据。"}\n\n要点：\n${bullets.map((b) => `• ${b}`).join("\n")}`,
          );
        } else if (variant === 2) {
          const slide = newSlide(C.paper);
          header(
            slide,
            `WEEK ${String(week).padStart(2, "0")}  ·  SLIDE ${String(index + 1).padStart(2, "0")}`,
            title,
          );
          rect(slide, 0.65, 1.78, 4.23, item.note ? 2.72 : 4.78, C.mint, {
            rounded: true,
          });
          rect(slide, 0.65, 1.78, 0.075, item.note ? 2.72 : 4.78, C.teal);
          text(slide, "本页教学情境", 0.94, 2.02, 3.5, 0.28, {
            size: 10,
            bold: true,
            color: C.tealDark,
            spacing: 0.6,
          });
          text(slide, item.detail, 0.94, 2.42, 3.62, item.note ? 1.86 : 3.78, {
            size: 12.5,
            color: "24433E",
            line: 1.42,
          });
          if (item.note) {
            rect(slide, 0.65, 4.68, 4.23, 1.88, C.white, {
              rounded: true,
              line: C.line,
            });
            text(slide, "讲解提示", 0.94, 4.9, 3.5, 0.26, {
              size: 10,
              bold: true,
              color: C.purple,
              spacing: 0.6,
            });
            text(slide, item.note, 0.94, 5.25, 3.62, 1.06, {
              size: 11.2,
              color: C.muted,
              line: 1.35,
            });
          }
          const shown = bullets.slice(0, 5);
          const rowGap = 0.16;
          const startY = 1.85;
          const rowH = (4.7 - rowGap * (shown.length - 1)) / shown.length;
          rect(slide, 5.4, startY + rowH / 2, 0.025, 4.7 - rowH, "DCE4F0");
          shown.forEach((bullet, bulletIndex) => {
            const y = startY + bulletIndex * (rowH + rowGap);
            const color = ACCENTS[bulletIndex % ACCENTS.length];
            circle(slide, 5.26, y + (rowH - 0.32) / 2, 0.32, color);
            text(
              slide,
              String(bulletIndex + 1),
              5.26,
              y + (rowH - 0.27) / 2 + 0.01,
              0.32,
              0.24,
              {
                size: 9.5,
                bold: true,
                color: C.white,
                align: "center",
              },
            );
            rect(slide, 5.83, y, 6.85, rowH, C.white, {
              rounded: true,
              line: C.line,
            });
            text(slide, bullet, 6.07, y + 0.07, 6.37, rowH - 0.14, {
              size: 13,
              color: C.text,
              valign: "middle",
              line: 1.3,
            });
          });
          footer(slide, `第 ${week} 周 · 课件大纲`);
          slide.addNotes(
            `${title}\n\n${item.detail}\n\n讲解提示：${item.note || "按照右侧步骤逐层推进，并邀请学生补充证据。"}\n\n流程要点：\n${bullets.map((b) => `• ${b}`).join("\n")}`,
          );
        } else {
          const slide = newSlide(C.navy);
          header(
            slide,
            `WEEK ${String(week).padStart(2, "0")}  ·  SLIDE ${String(index + 1).padStart(2, "0")}`,
            title,
            true,
            C.cyan,
          );
          text(slide, item.detail, 0.65, 1.83, 11.85, 1.18, {
            size: 15,
            color: "D5E2F5",
            line: 1.42,
          });
          const shown = bullets.slice(0, 5);
          const gap = 0.18;
          const cardW = (12.03 - gap * (shown.length - 1)) / shown.length;
          shown.forEach((bullet, bulletIndex) => {
            const x = 0.65 + bulletIndex * (cardW + gap);
            const color = ACCENTS[bulletIndex % ACCENTS.length];
            rect(slide, x, 3.3, cardW, 2.98, "20365C", {
              rounded: true,
              line: "2D4A78",
            });
            rect(slide, x + 0.2, 3.52, 0.4, 0.055, color);
            text(
              slide,
              String(bulletIndex + 1).padStart(2, "0"),
              x + 0.2,
              3.77,
              0.75,
              0.28,
              {
                size: 11,
                bold: true,
                color: C.cyan,
              },
            );
            text(slide, bullet, x + 0.2, 4.22, cardW - 0.4, 1.8, {
              size: 13,
              color: C.white,
              line: 1.35,
            });
          });
          footer(slide, `第 ${week} 周 · 课件大纲`, true);
          slide.addNotes(
            `${title}\n\n${item.detail}\n\n讲解提示：${item.note || "先独立思考再小组交流，请用证据说明观点。"}\n\n要点：\n${bullets.map((b) => `• ${b}`).join("\n")}`,
          );
        }
      });
    });

    // Activities
    const activityCards = weekArtifacts.filter(
      (artifact) => artifact.type === "活动设计",
    );
    activityCards.forEach((artifact) => {
      if (!artifact.content.length) return;
      const overviewSlide = newSlide(C.mint);
      header(
        overviewSlide,
        `LEARNING EXPERIENCE  ·  第 ${week} 周 · 活动设计`,
        stripLead(artifact.title),
        false,
        C.teal,
      );
      const items = artifact.content.slice(0, 8);
      const cols =
        items.length <= 3
          ? items.length
          : items.length <= 4
            ? 2
            : items.length <= 6
              ? 3
              : 4;
      const rows = Math.ceil(items.length / cols);
      const gap = 0.18;
      const cardW = (12.03 - gap * (cols - 1)) / cols;
      const cardH = rows === 1 ? 3.55 : rows === 2 ? 2.15 : 1.43;
      items.forEach((item, index) => {
        const row = Math.floor(index / cols);
        const col = index % cols;
        const x = 0.65 + col * (cardW + gap);
        const y = 1.78 + row * (cardH + 0.18);
        const color = ACCENTS[index % ACCENTS.length];
        rect(overviewSlide, x, y, cardW, cardH, C.white, {
          rounded: true,
          line: "D5E8E2",
        });
        circle(overviewSlide, x + 0.18, y + 0.18, 0.43, color);
        text(overviewSlide, String(index + 1), x + 0.18, y + 0.25, 0.43, 0.28, {
          size: 10.5,
          bold: true,
          color: C.white,
          align: "center",
        });
        text(
          overviewSlide,
          stripLead(item.heading),
          x + 0.72,
          y + 0.21,
          cardW - 0.9,
          0.48,
          {
            size: rows >= 3 ? 11.2 : 13,
            bold: true,
            color: C.ink,
          },
        );
        text(
          overviewSlide,
          shorten(item.detail, rows === 1 ? 150 : rows === 2 ? 82 : 48),
          x + 0.18,
          y + 0.85,
          cardW - 0.36,
          cardH - 1.02,
          {
            size: rows === 1 ? 12.5 : rows === 2 ? 11 : 9.5,
            color: C.muted,
            line: 1.32,
          },
        );
      });
      footer(overviewSlide, `第 ${week} 周 · 活动设计`);
      overviewSlide.addNotes(
        items
          .map(
            (item, index) =>
              `环节 ${index + 1}：${item.heading}\n${item.detail}`,
          )
          .join("\n\n"),
      );

      for (let i = 0; i < artifact.content.length; i += 2) {
        const pair = artifact.content.slice(i, i + 2);
        const slide = newSlide(C.paper);
        header(
          slide,
          `ACTIVITY GUIDE  ·  第 ${week} 周 · 活动实施`,
          `${stripLead(artifact.title)} · ${Math.floor(i / 2) + 1}/${Math.ceil(artifact.content.length / 2)}`,
          false,
          C.teal,
        );
        pair.forEach((item, pairIndex) => {
          const x = pairIndex === 0 ? 0.65 : 6.85;
          const w = pair.length === 1 ? 12.03 : 5.83;
          const color = ACCENTS[(i + pairIndex) % ACCENTS.length];
          rect(slide, x, 1.78, w, 4.78, C.white, {
            rounded: true,
            line: C.line,
          });
          rect(slide, x, 1.78, w, 0.07, color);
          tag(
            slide,
            `环节 ${i + pairIndex + 1}`,
            x + 0.24,
            2.02,
            0.84,
            C.paper,
            color,
            9,
          );
          text(slide, stripLead(item.heading), x + 0.24, 2.47, w - 0.48, 0.62, {
            size: 17,
            bold: true,
            color: C.ink,
          });
          text(
            slide,
            shorten(item.detail, 155),
            x + 0.24,
            3.16,
            w - 0.48,
            1.48,
            {
              size: 12,
              color: C.text,
              line: 1.34,
            },
          );
          const bullets = sentenceItems(item)
            .slice(0, 3)
            .map((bullet) => shorten(bullet, 58));
          text(
            slide,
            bullets.map((bullet) => `•  ${bullet}`).join("\n"),
            x + 0.24,
            4.78,
            w - 0.48,
            1.02,
            {
              size: 10.1,
              color: C.muted,
              line: 1.3,
            },
          );
          if (item.note)
            text(
              slide,
              `提示：${shorten(item.note, 66)}`,
              x + 0.24,
              5.9,
              w - 0.48,
              0.46,
              {
                size: 9.1,
                color: C.tealDark,
                line: 1.2,
              },
            );
        });
        footer(slide, `第 ${week} 周 · 活动设计`);
        slide.addNotes(
          pair
            .map(
              (item) =>
                `${item.heading}\n${item.detail}\n${(item.bullets || []).map((bullet) => `• ${bullet}`).join("\n")}\n提示：${item.note || ""}`,
            )
            .join("\n\n"),
        );
      }
    });

    // Practice
    const practiceCards = weekArtifacts.filter(
      (artifact) => artifact.type === "练习清单",
    );
    practiceCards.forEach((artifact) => {
      const items = artifact.content;
      for (let i = 0; i < items.length; i += 2) {
        const pair = items.slice(i, i + 2);
        const slide = newSlide(C.paper);
        header(
          slide,
          `PRACTICE & ASSESSMENT  ·  第 ${week} 周 · 练习清单`,
          `${stripLead(artifact.title)} · ${Math.floor(i / 2) + 1}/${Math.ceil(items.length / 2)}`,
          false,
          C.purple,
        );
        pair.forEach((item, pairIndex) => {
          const x = pairIndex === 0 ? 0.65 : 6.85;
          const w = pair.length === 1 ? 12.03 : 5.83;
          const color = ACCENTS[(i + pairIndex) % ACCENTS.length];
          rect(slide, x, 1.78, w, 4.78, C.white, {
            rounded: true,
            line: C.line,
          });
          rect(slide, x, 1.78, 0.075, 4.78, color);
          text(
            slide,
            `题目 ${String(i + pairIndex + 1).padStart(2, "0")}`,
            x + 0.25,
            2.0,
            1.2,
            0.24,
            {
              size: 9.5,
              bold: true,
              color,
              spacing: 0.5,
            },
          );
          text(slide, stripLead(item.heading), x + 0.25, 2.38, w - 0.5, 0.58, {
            size: 15.5,
            bold: true,
            color: C.ink,
          });
          text(slide, shorten(item.detail, 185), x + 0.25, 3.04, w - 0.5, 1.5, {
            size: 11.9,
            color: C.text,
            line: 1.36,
          });
          const bullets = sentenceItems(item)
            .slice(0, 3)
            .map((bullet) => shorten(bullet, 50));
          rect(slide, x + 0.24, 4.62, w - 0.48, 1.38, C.cream, {
            rounded: true,
          });
          text(slide, "参考要点与评价", x + 0.4, 4.72, w - 0.8, 0.2, {
            size: 8.8,
            bold: true,
            color: C.blueDark,
            spacing: 0.4,
          });
          text(
            slide,
            bullets.map((bullet) => `•  ${bullet}`).join("\n"),
            x + 0.4,
            4.97,
            w - 0.8,
            0.96,
            {
              size: 9.1,
              color: C.text,
              line: 1.22,
            },
          );
          if (item.note)
            text(
              slide,
              `使用建议：${shorten(item.note, 58)}`,
              x + 0.25,
              6.1,
              w - 0.5,
              0.32,
              {
                size: 8.4,
                color: C.muted,
                line: 1.15,
              },
            );
        });
        footer(slide, `第 ${week} 周 · 练习清单`);
        slide.addNotes(
          pair
            .map(
              (item) =>
                `${item.heading}\n${item.detail}\n${(item.bullets || []).map((bullet) => `• ${bullet}`).join("\n")}\n使用建议：${item.note || ""}`,
            )
            .join("\n\n"),
        );
      }
    });
  });

  // Closing
  const closing = newSlide(C.deep);
  circle(closing, 9.2, 1.3, 5.6, "1B3154");
  circle(closing, 10.8, 3.1, 3.2, C.blue);
  circle(closing, 12.25, 1.15, 0.82, C.cyan);
  rect(closing, 0.85, 1.16, 0.6, 0.06, C.gold);
  text(closing, "CLASS CANVAS  ·  教学设计", 0.88, 0.75, 6, 0.28, {
    size: 10,
    color: C.cyan,
    bold: true,
    spacing: 1.5,
  });
  text(closing, "让每一节课，都有清晰的设计逻辑。", 0.85, 1.68, 8.1, 1.5, {
    size: 34,
    bold: true,
    color: C.white,
    line: 1.2,
  });
  const highlights = [
    ["目标对齐", "从单元目标到每周活动与评价，保持一致性。"],
    ["证据驱动", "用可观察的学生产出判断理解与迁移。"],
    ["迭代优化", "根据学情反馈持续调整后续教学。"],
  ];
  highlights.forEach(([title, body], index) => {
    const x = 0.85 + index * 3.48;
    rect(closing, x, 4.02, 3.18, 1.72, "1E365D", {
      rounded: true,
      line: "2D4C79",
    });
    rect(closing, x + 0.22, 4.24, 0.34, 0.045, ACCENTS[index]);
    text(closing, title, x + 0.22, 4.5, 2.7, 0.34, {
      size: 14,
      bold: true,
      color: C.white,
    });
    text(closing, body, x + 0.22, 4.94, 2.7, 0.6, {
      size: 10.5,
      color: "AFC4E1",
      line: 1.32,
    });
  });
  text(
    closing,
    `${intent.topic}  ·  ${intent.subject}  ·  ${intent.grade}`,
    0.88,
    6.57,
    9.7,
    0.28,
    {
      size: 10,
      color: "8FA6CC",
    },
  );
  closing.addNotes(
    "感谢使用 ClassCanvas。根据课堂反馈继续通过对话迭代后续教学设计。",
  );

  return pptx;
}
