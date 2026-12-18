import handler from './.open-next/worker.js';
import { advance } from './lib/agent/state-machine';

export default {
  fetch: handler.fetch,
  async scheduled(event,env) {
    const {results}=await env.DB.prepare('SELECT id FROM canvases WHERE due<=? ORDER BY due LIMIT 8').bind(event.scheduledTime).all();
    await Promise.all(results.map(async ({id})=>{
      try { await advance(env,id,'定时生成',undefined,event.scheduledTime); }
      catch { console.error('scheduled_generation_failed'); }
    }));
  }
};
