import type { Intent, Progress, Artifact } from '@/types/state';

export function planNext(intent: Intent, progress: Progress, feedback = '') {
  const week = Math.min(progress.completed + 1, intent.weeks);
  const goals = intent.goals.split(/[；;\n]+/).filter(Boolean);
  const goal = goals[Math.min(goals.length - 1, Math.floor((week - 1) * goals.length / intent.weeks))];
  const stage = week === 1 ? '概念建构' : week === intent.weeks ? '迁移与评价' : '探究深化';
  const focus = feedback ? `先回应学情：${feedback.slice(0, 140)}；再推进：${goal}` : `${stage}：${goal}`;
  return { week, stage, focus, objective: goal, reason: `已生成 ${progress.completed}/${intent.weeks} 周；本阶段安排「${goal}」，采用${intent.style || '讲练结合'}，难度${intent.difficulty || '适中'}。` };
}

export function generateArtifacts(intent: Intent, plan: ReturnType<typeof planNext>): Artifact[] {
  const make = (type: string, title: string, rows: [string,string][], rationale: string): Artifact => ({id:crypto.randomUUID(),week:plan.week,type,title, content: rows.map(([heading,detail])=>({heading,detail})), rationale, createdAt:new Date().toISOString()});
  return [
    make('知识结构', `${intent.topic}：知识地图`, [['核心目标',plan.objective],['概念联系',`围绕「${intent.topic}」整理先备概念、核心概念和可观察的例证。用带有关系词的箭头连接。`]], '用可观察的例证检查概念之间的关系。'),
    make('课件大纲', `${intent.topic} · 第 ${plan.week} 周`, [['第 1 页｜导入',`为${intent.grade}学生呈现「${intent.topic}」相关情境，先收集初始解释。`],['第 2 页｜聚焦',plan.focus],['第 3 页｜建模',`按${intent.style || '讲练结合'}组织解释，标注依据与待验证假设。`],['第 4 页｜出口条',`用一个不同的情境检查目标：${plan.objective}`]], '先诊断，再提供学习支架，最后检查独立迁移。'),
    make('活动设计', '从证据到解释', [['课堂任务',plan.focus],['时间安排','独立预测 3 分钟、小组对照例证 12 分钟、共享与质询 10 分钟、个人修订 5 分钟。'],['材料和条件',intent.constraints || '使用板书、纸笔与现有教材'],['可观察产出','提交一张包含主张、证据、解释与修订记录的小组海报。']], '同时保留个人理解证据和小组讨论产出。'),
    make('练习清单', '分层练习与学情检测', [['诊断',`围绕「${plan.objective}」设置一个正例与反例，请学生辨析。`],['基础','在半完成的关系图中补上缺失的概念与证据。'],['迁移',`以${intent.difficulty || '适中'}难度安排新情境，解释结论并指出证据的局限。`]], '对照错误类型，决定下一节课是补救还是进阶。')
  ];
}
