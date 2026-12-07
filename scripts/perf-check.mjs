// Đo khựng: mở Chrome headless, giảm CPU, bấm chuyển trang, đếm long-animation-frame, rồi giả lập Trợ lý trả lời
// (chặn fetch /agent/chat, phát luồng SSE giả) để đo lúc chữ chảy về ở trang Trợ lý và ở khung trượt trên Hôm nay.
// Chạy: node scripts/perf-check.mjs <đường dẫn chrome.exe> <BASE_URL> [CPU rate=4]
// Ví dụ: npm run build && npm run preview  →  node scripts/perf-check.mjs ".../chrome.exe" http://127.0.0.1:4174 4
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:4174';
const RATE = Number(process.argv[4] || 4);
const PORT = 9333;
// Thử nghiệm: PERF_CSS chèn thêm CSS (vd tắt một lớp hiệu ứng để so), PERF_ONLY=routes bỏ phần Trợ lý.
const EXTRA_CSS = process.env.PERF_CSS || '';
const ONLY = process.env.PERF_ONLY || '';
const dir = mkdtempSync(join(tmpdir(), 'nhipperf-'));
const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, '--window-size=1440,900', '--enable-gpu-rasterization', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 40; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    const page = list.find((t) => t.type === 'page');
    if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
  } catch {}
  await sleep(250);
}
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const wait = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text };
  return r.result?.result?.value;
};

// Trợ lý giả: mỗi lượt 2 bước, ~300 mẩu chữ cách nhau 12 ms, một thẻ đề xuất 6 mục rồi câu cuối.
const fakeAgent = `(()=>{const of=window.fetch.bind(window);let turn=0;
const enc=new TextEncoder();
const words='Mình đã xem lịch của bạn . Chiều nay còn trống từ 14 : 00 đến 17 : 00 nên mình đề xuất xếp **Ôn chương 4 Giải tích** vào 14 : 30 , còn **Đặt lịch khám răng** để sau bữa tối . Ngày mai bạn có buổi thuyết trình nên mình để buổi sáng nhẹ hơn .'.split(' ');
function body(){turn++;const d=new Date();const iso=d.toISOString().slice(0,10);const evs=[];
evs.push(['step',{tool:'get_tasks',phase:'start'}]);evs.push(['step',{tool:'get_tasks',phase:'end',ok:true}]);
evs.push(['step',{tool:'find_free_slots',phase:'start'}]);evs.push(['step',{tool:'find_free_slots',phase:'end',ok:true}]);
let full='';for(let i=0;i<300;i++){const w=(i%40===39?'\\n- ':'')+words[i%words.length]+' ';full+=w;evs.push(['token',{text:w}]);}
const ops=[4,6,7,8,5,3].map((n,i)=>({id:'op'+turn+'_'+i,type:'schedule',args:{task_id:'t'+n,date:iso,start:840+i*60,duration:45},preview:'Xếp việc '+n+' vào '+(14+i)+':00',risk:'low'}));
evs.push(['proposal',{thread_id:'th'+turn,ops}]);
evs.push(['final',{text:full,thread_id:'th'+turn,tokens:900,ms:4000,pending:true}]);
return new ReadableStream({start(c){let i=0;const tick=()=>{if(i>=evs.length){c.close();return}const [e,dt]=evs[i++];c.enqueue(enc.encode('event: '+e+'\\ndata: '+JSON.stringify(dt)+'\\n\\n'));setTimeout(tick,12)};tick()}})}
window.fetch=(u,o)=>{const s=String(u&&u.url||u);if(s.includes('/agent/chat'))return Promise.resolve(new Response(body(),{status:200,headers:{'content-type':'text/event-stream'}}));
if(s.includes('/agent/')||s.endsWith('/health'))return Promise.resolve(new Response('{}',{status:200,headers:{'content-type':'application/json'}}));return of(u,o)};})();`;

await send('Page.enable'); await send('Runtime.enable'); await send('Performance.enable');
// thời gian main thread cộng dồn (ms) theo loại: script, tính style, layout, cả task
const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map((m) => [m.name, m.value]));
const delta = (a, b) => ({ scriptMs: Math.round((b.ScriptDuration - a.ScriptDuration) * 1000), styleMs: Math.round((b.RecalcStyleDuration - a.RecalcStyleDuration) * 1000), layoutMs: Math.round((b.LayoutDuration - a.LayoutDuration) * 1000), taskMs: Math.round((b.TaskDuration - a.TaskDuration) * 1000) });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x')}catch{};
${fakeAgent}
${EXTRA_CSS ? `document.addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent=${JSON.stringify(EXTRA_CSS)};document.head.appendChild(st)});` : ''}
window.__lf=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lf.push({t:e.startTime,d:e.duration,b:e.blockingDuration,
 sl:e.styleAndLayoutStart?e.startTime+e.duration-e.styleAndLayoutStart:0,
 js:(e.scripts||[]).reduce((a,s)=>a+s.duration,0),
 s:(e.scripts||[]).slice(0,3).map(s=>(s.sourceFunctionName||s.invoker||'')+'@'+(s.sourceURL||'').split('/').pop()+':'+Math.round(s.duration))})}).observe({type:'long-animation-frame',buffered:true});` });
await send('Page.navigate', { url: BASE + '/hom-nay' });
await sleep(6000);
if (process.env.PERF_FONTS) console.error('fonts', await ev(`(async()=>{const fs=[...document.fonts];await Promise.allSettled(fs.map(f=>f.load()));await new Promise(r=>setTimeout(r,1500));return fs.length+' faces, '+fs.filter(f=>f.status==='loaded').length+' loaded'})()`));
await send('Emulation.setCPUThrottlingRate', { rate: RATE });

const fps = (ms) => `new Promise(r=>{const t=[];const s=performance.now();function f(ts){t.push(ts);if(ts-s<${ms})requestAnimationFrame(f);else{const d=t.slice(1).map((x,i)=>x-t[i]).sort((a,b)=>a-b);r({fps:+(t.length/(${ms}/1000)).toFixed(1),p95:+(d[Math.floor(d.length*.95)]||0).toFixed(0),max:+(d[d.length-1]||0).toFixed(0)})}}requestAnimationFrame(f)})`;
const lfSummary = `(t0)=>{const lf=window.__lf.filter(e=>e.t>=t0-5);return {longFrames:lf.length,blockedMs:Math.round(lf.reduce((s,e)=>s+e.b,0)),worstMs:Math.round(Math.max(0,...lf.map(e=>e.d))),jsMs:Math.round(lf.reduce((s,e)=>s+e.js,0)),styleLayoutMs:Math.round(lf.reduce((s,e)=>s+e.sl,0)),top:lf.sort((a,b)=>b.d-a.d)[0]?.s}}`;
const out = {};
{ const m0 = await metrics(); out['idle /hom-nay'] = { ...(await ev(fps(3000))), ...delta(m0, await metrics()) }; }
if (ONLY === 'idle') {
  for (let k = 2; k <= 3; k++) { const m0 = await metrics(); out[`idle /hom-nay #${k}`] = { ...(await ev(fps(3000))), ...delta(m0, await metrics()) }; }
  console.log(JSON.stringify(out, null, 1));
  proc.kill();
  process.exit(0);
}
const routes = ['/hop-viec', '/lich', '/muc-tieu', '/nhat-ky', '/tro-ly', '/thong-ke', '/hom-nay', '/hop-viec', '/lich', '/nhat-ky', '/hom-nay', '/tro-ly'];
for (const [i, p] of routes.entries()) {
  const m0 = await metrics();
  const r = await ev(`(async()=>{window.__lf=[];const a=document.querySelector('a[href="${p}"]');if(!a)return 'no link';const t0=performance.now();a.click();
   const f=await ${fps(1500)};return {frames:f,...(${lfSummary})(t0)}})()`);
  out[`${i + 1}. -> ${p}`] = typeof r === 'object' ? { ...r, ...delta(m0, await metrics()) } : r;
  await sleep(800);
}
out['idle /tro-ly'] = await ev(fps(3000));
if (ONLY !== 'routes') {

// Trợ lý: gửi một câu rồi đo trong lúc chữ chảy về. Câu thứ ba đo khi cuộc trò chuyện đã có hai lượt trước.
const askAndMeasure = (q) => `(async()=>{const ta=document.querySelector('textarea[aria-label="Câu hỏi cho Trợ lý"]');if(!ta)return 'no composer';
 const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;set.call(ta,${JSON.stringify(q)});ta.dispatchEvent(new Event('input',{bubbles:true}));
 await new Promise(r=>setTimeout(r,50));window.__lf=[];const btn=document.querySelector('.send-btn');if(!btn)return 'no send';const t0=performance.now();btn.click();
 const fr=${fps(2500)};let n=0;while(!document.querySelector('.stop-btn')&&n++<40)await new Promise(r=>setTimeout(r,25));
 n=0;while(document.querySelector('.stop-btn')&&n++<600)await new Promise(r=>setTimeout(r,50));
 const total=performance.now()-t0;return {frames:await fr,streamMs:Math.round(total),...(${lfSummary})(t0)}})()`;
for (let k = 1; k <= 3; k++) out[`/tro-ly stream #${k}`] = await ev(askAndMeasure(`Xếp giúp mình chiều nay (${k})`));

// Khung trượt trên Hôm nay (cảnh động phía sau)
await ev(`(async()=>{document.querySelector('a[href="/hom-nay"]')?.click();await new Promise(r=>setTimeout(r,1500));})()`);
await ev(`(async()=>{document.querySelector('.agent-fab')?.click();await new Promise(r=>setTimeout(r,1500));})()`);
out['idle /hom-nay + panel'] = await ev(fps(3000));
for (let k = 1; k <= 2; k++) out[`panel stream #${k}`] = await ev(askAndMeasure(`Còn gì chưa xếp? (${k})`));
}

const flat = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, typeof v === 'object' && v ? { ...(v.frames ?? {}), ...Object.fromEntries(Object.entries(v).filter(([kk]) => kk !== 'frames')) } : v]));
console.log(JSON.stringify(flat, null, 1));
proc.kill();
process.exit(0);
