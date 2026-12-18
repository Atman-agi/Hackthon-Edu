import type { D1Database } from '@cloudflare/workers-types';
import type { SessionState } from '@/types/state';
export function seedState(sessionId: string): SessionState {
  return {sessionId, intent:{subject:'科学',grade:'八年级',topic:'从水循环到气候变化',goals:'用本地天气数据解释水循环与气候的联系',weeks:4,difficulty:'适中',style:'探究式',constraints:'每周两课时',automatic:false}, progress:{week:1,total:4,completed:0,stage:'等待生成',nextTask:'保存单元意图或用示例开始'},artifacts:[],events:[],feedback:''};
}
export async function load(db: D1Database, id: string) {
  const row = await db.prepare('SELECT snapshot, version FROM canvases WHERE id = ?').bind(id).first<{snapshot:string;version:number}>();
  return {state: row ? JSON.parse(row.snapshot) as SessionState : seedState(id), version:row?.version ?? 0};
}
export async function save(db: D1Database, state: SessionState, version: number, due: number | null) {
  const json = JSON.stringify(state);
  const statement = version ? db.prepare('UPDATE canvases SET snapshot=?,version=version+1,due=? WHERE id=? AND version=?').bind(json,due,state.sessionId,version) : db.prepare('INSERT OR IGNORE INTO canvases(snapshot,due,id,version) VALUES (?,?,?,1)').bind(json,due,state.sessionId);
  if (!(await statement.run()).meta.changes) throw new Error('工作台已在另一任务中更新，请刷新后重试。');
}
