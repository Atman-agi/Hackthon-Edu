import PptxGenJS from 'pptxgenjs';
import type { CloudflareEnv, SessionState } from '@/types/state';

export async function download(env:CloudflareEnv,state:SessionState,format:string,version:number) {
  const {intent,artifacts}=state;
  const types:Record<string,string>={md:'text/markdown; charset=utf-8',txt:'text/plain; charset=utf-8',json:'application/json; charset=utf-8',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
  if (!Object.hasOwn(types,format)) return Response.json({error:'不支持的导出格式。'},{status:400});
  const headers={'Content-Type':types[format],'Content-Disposition':`attachment; filename="classcanvas.${format}"`,'Cache-Control':'no-store'};
  const markdown = [`# ${intent.topic}`,`${intent.subject} · ${intent.grade}`,`## 单元目标`,intent.goals,...[...artifacts].sort((a,b)=>a.week-b.week).flatMap(a=>[`## 第 ${a.week} 周 · ${a.type} · ${a.title}`,...a.content.map(c=>`### ${c.heading}\n${c.detail}`),`设计理由：${a.rationale}`])].join('\n\n');
  if(format==='md') return new Response(markdown,{headers});
  if(format==='txt') return new Response(markdown.replace(/^#{1,3} /gm,''),{headers});
  if(format==='json') return new Response(JSON.stringify({intent,progress:state.progress,artifacts,feedback:state.feedback,events:state.events},null,2),{headers});
  const key=`classcanvas/exports/v1/${state.sessionId}/${version}.pptx`;
  if(version){ const hit=await env.STORAGE.get(key); if(hit) return new Response(hit.body as ReadableStream,{headers}); }
  const pptx=new PptxGenJS(); pptx.layout='LAYOUT_WIDE'; pptx.title=intent.topic;
  const slide = (title:string,body:string) => {
    const page=pptx.addSlide(); page.background={color:'F1F5EE'};
    page.addText(title,{x:0.6,y:0.45,w:12,h:1.05,fontSize:27,bold:true,color:'153F34',fit:'shrink'});
    page.addText(body,{x:0.65,y:1.65,w:12,h:5.2,fontSize:22,color:'173830',valign:'top',fit:'shrink'});
  };
  slide(intent.topic,`${intent.subject} · ${intent.grade}\n\n单元目标\n${intent.goals}`);
  for(const card of [...artifacts].filter(a=>a.type==='课件大纲').sort((a,b)=>a.week-b.week)) for(const item of card.content) slide(`第 ${card.week} 周 · ${item.heading}`,item.detail);
  const bytes=await pptx.write({outputType:'arraybuffer'}) as ArrayBuffer;
  if(version) await env.STORAGE.put(key,bytes,{httpMetadata:{contentType:types.pptx}});
  return new Response(bytes,{headers});
}
