const paths = {
  home: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  layers: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  folder: "M2 6q0-2 2-2h5l2 3h9q2 0 2 2v9q0 2-2 2H4q-2 0-2-2zM2 10h20",
  clock: "M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9M12 7v5l3 2",
  plus: "M5 12h14M12 5v14",
  menu: "M3 5h18M3 12h18M3 19h18",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
  download: "M12 2v13m-5-5 5 5 5-5M3 15v5h18v-5",
  settings: "M3 7h6m4 0h8M3 17h10m4 0h4M9 4h4v6H9zM13 14h4v6h-4z",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3l-1 2m0 3h.01",
  spark: "M10 3Q10 12 2 13q8 0 8 9 1-9 9-9-8-1-9-10ZM19 2v6m-3-3h6",
  edit: "M4 16 16 4l4 4L8 20l-5 1zM13 7l4 4",
  next: "m9 5 7 7-7 7",
  close: "m6 6 12 12M18 6 6 18",
  check: "m4 12 5 5L20 6",
  list: "M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1",
  slides: "M2 4h20M4 4v12h16V4M12 16v3m-4 3 4-3 4 3M9 12l3-4 3 2",
  map: "M9 2h6v5H9zM2 17h6v5H2zM16 17h6v5h-6zM12 7v5m-7 5v-5h14v5",
  activity:
    "M15 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21v-2q0-5 8-5t8 5v2M18 5q5 3 0 6m2 4 2 4",
  paper: "M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h4",
  chat: "M3 5h18v13H9l-6 4zM8 10h8m-8 4h5",
  play: "M6 3v18l14-9z",
  calendar: "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14",
  back: "m15 5-7 7 7 7",
  sidebar: "M3 4h18v16H3zM9 4v16",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8",
  chevron: "m6 9 6 6 6-6",
  pen: "m4 20 4-1L19 8l-4-4L4 15zM13 5l4 4M12 20h8",
  link: "m9 15 6-6M8 8l-2 2a3 3 0 0 0 4 4l2-2M16 16l2-2a3 3 0 0 0-4-4l-2 2",
  trash: "M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13M10 11v6m4-6v6",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  arrowDown: "M12 5v14m-6-6 6 6 6-6",
};
export const icon = (name) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
export const esc = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export const types = ["知识结构", "课件大纲", "活动设计", "练习清单"];
export const badge = (i) =>
  `<span class="badge t${i}">${icon(["map", "slides", "activity", "paper"][i])}</span>`;
