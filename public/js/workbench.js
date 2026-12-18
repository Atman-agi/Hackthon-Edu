import { request, sessionId } from './common/api.js';
const el = id => document.getElementById(id);
const node = (tag, text) => Object.assign(document.createElement(tag), {textContent:text});
let state, active, busy = false;
function render() {
  const {intent, progress, events, artifacts} = state;
  el('topic').textContent = intent.topic;
  el('stage').textContent = `第 ${progress.week} 周 · ${progress.stage} · 已生成 ${progress.completed}/${progress.total} 阶段`;
  Object.assign(el('progress'), {max:progress.total, value:progress.completed});
  el('next').textContent = progress.nextTask || '单元设计已完成';
  el('events').replaceChildren(...events.map(e => node('li', `${new Date(e.createdAt).toLocaleString()} · ${e.message}`)));
  const filter = el('filter').value;
  el('cards').replaceChildren(...artifacts.filter(a => filter === '全部' || a.type === filter).map(a => {
    const card = node('article', '');
    const details = node('dl', '');
    for (const item of a.content) details.append(node('dt', item.heading), node('dd', item.detail));
    const revise = node('button', '局部修改'); revise.className = 'secondary'; revise.onclick = () => openEditor(a);
    const confirm = node('button', a.confirmed ? '已确认' : '确认版本'); confirm.className = 'secondary'; confirm.disabled = Boolean(a.confirmed); confirm.onclick = () => run(async () => { await request('revise', {artifactId:a.id,operation:'confirm'}); await refresh(); return '已确认当前版本。'; });
    const restore = node('button', '回退上一版'); restore.className = 'secondary'; restore.disabled = !a.previous; restore.onclick = () => run(async () => { await request('revise', {artifactId:a.id,operation:'restore'}); await refresh(); return '已回退到上一版本。'; });
    card.append(node('small', `第 ${a.week} 周 / ${a.type}`), node('h3', a.title), details, node('p', `设计理由：${a.rationale}`), revise, confirm, restore);
    return card;
  }));
  if (!el('cards').children.length) el('cards').append(node('p', '暂无材料。生成下一阶段后，材料会显示在这里。'));
  for (const id of ['generate','simulate']) el(id).disabled = busy || progress.completed >= progress.total;
}
async function refresh(fill = false) {
  state = await (await request('state')).json();
  if (fill) for (const [name, value] of Object.entries(state.intent)) {
    const field = el('intent').elements.namedItem(name);
    if (field?.type === 'checkbox') field.checked = Boolean(value);
    else if (field) field.value = value;
  }
  render();
}
async function run(task) {
  if (busy) return;
  busy = true; if (state) render(); el('message').textContent = '正在处理…';
  try { el('message').textContent = await task() || ''; }
  catch (e) { el('message').textContent = e.message; }
  finally { busy = false; if (state) render(); }
}
function openEditor(artifact) {
  active = artifact; el('revision').elements.title.value = artifact.title;
  el('fields').replaceChildren(...artifact.content.map(item => {
    const label = node('label', item.heading); const input = node('textarea', '');
    input.required = true; input.maxLength = 2000; input.value = item.detail; label.append(input); return label;
  })); el('editor').showModal();
}
el('close-editor').onclick = () => el('editor').close();
el('revision').onsubmit = e => { e.preventDefault(); run(async () => {
  const content = [...el('fields').querySelectorAll('textarea')].map((field, i) => ({heading:active.content[i].heading, detail:field.value}));
  await request('revise', {artifactId:active.id, title:e.target.elements.title.value, content});
  el('editor').close(); await refresh(); return '已保存此卡片，其他材料未改动。';
}); };
el('intent').onsubmit = e => { e.preventDefault(); run(async () => {
  const intent = Object.fromEntries(new FormData(e.target)); intent.weeks = Number(intent.weeks); intent.automatic = e.target.elements.automatic.checked;
  await request('intent', {intent}); await refresh(true); return '教学意图已保存，下一阶段已对齐。';
}); };
el('feedback').onsubmit = e => { e.preventDefault(); run(async () => {
  const result = await (await request('feedback', {feedback:e.target.elements.feedback.value})).json();
  await refresh(); e.target.reset(); return result.message;
}); };
async function generate(simulate) {
  el('steps').replaceChildren();
  const response = await request('generate', {simulate});
  let buffer = '', complete = false;
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const frame = buffer.slice(0,end); buffer = buffer.slice(end+2);
      if (!frame.startsWith('data: ')) continue;
      const event = JSON.parse(frame.slice(6));
      if (event.type === 'error') throw new Error(event.text);
      if (event.text) el('steps').append(node('li', event.text));
      if (event.type === 'artifact') el('steps').append(node('li', `已生成：${event.artifact.title}`));
      if (event.type === 'complete') complete = true;
    }
  }
  if (!complete) throw new Error('生成连接提前结束，请刷新查看最新状态。');
  await refresh(); return simulate ? '已模拟推进一周。' : '下一阶段材料已保存。';
}
el('generate').onclick = () => run(() => generate(false));
el('simulate').onclick = () => run(() => generate(true));
el('filter').onchange = () => state && render();
el('reset-demo').onclick = () => { localStorage.setItem('classcanvas-session', crypto.randomUUID()); location.reload(); };
for (const button of document.querySelectorAll('[data-format]')) button.onclick = () => {
  location.href = `/api/export?sessionId=${sessionId}&format=${button.dataset.format}`;
};
run(() => refresh(true));
