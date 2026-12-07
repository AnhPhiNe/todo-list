// Quét khựng toàn app: mở Chrome headless (giảm CPU), dữ liệu mẫu + thêm việc / chuỗi lặp, rồi đo từng tình huống:
// đứng yên ở mỗi trang, chuyển trang theo thứ tự thanh bên (lần đầu và lần sau), mở/đóng hộp thoại, cuộn danh sách dài,
// gõ chữ, tích việc/thói quen, Trợ lý giả trả lời (chặn fetch /agent/chat, phát luồng SSE) khi đã có ~20 lượt trước.
// Mỗi tình huống ghi: khung hình tệ nhất (long-animation-frame, ms), tổng ms của các khung > 50 ms, fps, p95 khoảng cách khung.
//
// Chạy (bản dựng thật): npm run build && npm run preview   rồi
//   node scripts/perf-sweep.mjs <chrome.exe> http://127.0.0.1:4174 [rate=4] [desktop|mobile] > ket-qua.json
// Bảng tóm tắt in ra stderr. Chrome chạy không khóa theo vsync của màn hình (khung 60 Hz cố định), nên tắt màn hình hay
// khóa máy giữa chừng không làm số đo sai.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:4174';
const RATE = Number(process.argv[4] || 4);
const MODE = process.argv[5] || 'desktop';
const MOBILE = MODE === 'mobile';
const ONLY = process.env.PERF_ONLY ? new RegExp(process.env.PERF_ONLY) : null;
const PORT = 9340 + (MOBILE ? 1 : 0);
const dir = mkdtempSync(join(tmpdir(), 'nhipsweep-'));
const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, '--window-size=1440,900', '--enable-gpu-rasterization', '--disable-gpu-vsync', '--disable-frame-rate-limit', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 60; i++) {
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
// lệnh nào treo quá 90 giây (trang kẹt, Chrome chết) thì trả lỗi để cả lượt đo không đứng im mãi
const send = (method, params = {}) =>
  new Promise((r) => {
    const i = ++id;
    const t = setTimeout(() => { wait.delete(i); r({ result: { exceptionDetails: { text: `timeout ${method}` } } }); }, 90000);
    wait.set(i, (m) => { clearTimeout(t); r(m); });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
ws.addEventListener('close', () => { console.error('Chrome đã đóng kết nối'); process.exit(1); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) return { error: (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text || '').slice(0, 200) };
  return r.result?.result?.value;
};

// ---------- trong trang: Trợ lý giả, đo khung hình, tiện ích ----------
const INIT = String.raw`
try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-install-dismissed','1')}catch{}
window.__agent={delay:12,tokens:400,ops:6};
(()=>{const of=window.fetch.bind(window);let turn=0;const enc=new TextEncoder();
const words='Mình đã xem lịch của bạn . Chiều nay còn trống từ 14:00 đến 17:00 nên mình đề xuất xếp **Ôn chương 4 Giải tích** vào 14:30 , còn **Đặt lịch khám răng** để sau bữa tối . Ngày mai bạn có buổi thuyết trình nên mình để buổi sáng nhẹ hơn .'.split(' ');
function body(){turn++;const cfg=window.__agent;const iso=new Date().toISOString().slice(0,10);const evs=[];
 evs.push(['step',{tool:'get_tasks',phase:'start'}],['step',{tool:'get_tasks',phase:'end',ok:true}],['step',{tool:'find_free_slots',phase:'start'}],['step',{tool:'find_free_slots',phase:'end',ok:true}]);
 let full='';for(let i=0;i<cfg.tokens;i++){const w=(i%40===39?'\n- ':'')+words[i%words.length]+' ';full+=w;evs.push(['token',{text:w}]);}
 const ids=[4,6,7,8,5,3,2,1,25,20,21,27,28];
 const ops=Array.from({length:cfg.ops},(_,i)=>({id:'op'+turn+'_'+i,type:'schedule',args:{task_id:'t'+ids[i%ids.length],date:iso,start:480+i*45,duration:40},preview:'Xếp việc '+i+' vào '+(8+i)+':00',risk:'low'}));
 if(cfg.ops)evs.push(['proposal',{thread_id:'th'+turn,ops}]);
 evs.push(['final',{text:full,thread_id:'th'+turn,tokens:900,ms:4000,pending:cfg.ops>0}]);
 return new ReadableStream({start(c){let i=0;const tick=()=>{if(i>=evs.length){c.close();return}
   if(cfg.delay===0){let s='';while(i<evs.length){const [e,d]=evs[i++];s+='event: '+e+'\ndata: '+JSON.stringify(d)+'\n\n'}c.enqueue(enc.encode(s));c.close();return}
   const [e,d]=evs[i++];c.enqueue(enc.encode('event: '+e+'\ndata: '+JSON.stringify(d)+'\n\n'));setTimeout(tick,cfg.delay)};tick()}})}
window.fetch=(u,o)=>{const s=String(u&&u.url||u);if(s.includes('/agent/chat'))return Promise.resolve(new Response(body(),{status:200,headers:{'content-type':'text/event-stream'}}));
 if(s.includes('/agent/')||s.endsWith('/health'))return Promise.resolve(new Response('{}',{status:200,headers:{'content-type':'application/json'}}));return of(u,o)};})();
window.__lf=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lf.push({t:e.startTime,d:e.duration,
 sl:e.styleAndLayoutStart?e.startTime+e.duration-e.styleAndLayoutStart:0,js:(e.scripts||[]).reduce((a,s)=>a+s.duration,0)})}).observe({type:'long-animation-frame',buffered:true});
window.__sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
window.__fps=(ms)=>new Promise(r=>{const t=[];const s=performance.now();function f(ts){t.push(ts);if(ts-s<ms)requestAnimationFrame(f);else{const d=t.slice(1).map((x,i)=>x-t[i]).sort((a,b)=>a-b);r({fps:+(t.length/(ms/1000)).toFixed(0),p95:Math.round(d[Math.floor(d.length*.95)]||0)})}}requestAnimationFrame(f)});
window.__measure=async(fn,ms)=>{window.__lf=[];const t0=performance.now();const fr=window.__fps(ms);let note;try{note=await fn()}catch(e){note='ERR '+e.message}const f=await fr;
 const lf=window.__lf.filter(e=>e.t>=t0-5);return {worst:Math.round(Math.max(0,...lf.map(e=>e.d))),longMs:Math.round(lf.reduce((a,e)=>a+e.d,0)),n:lf.length,
 js:Math.round(lf.reduce((a,e)=>a+e.js,0)),sl:Math.round(lf.reduce((a,e)=>a+e.sl,0)),...f,...(note?{note}:{})}};
window.__vis=(el)=>{if(!el)return false;const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(el).visibility!=='hidden'};
window.__find=(re,sel)=>[...document.querySelectorAll(sel||'button,a,[role=button],[role=menuitem],summary,label')].find(el=>window.__vis(el)&&(re.test((el.getAttribute('aria-label')||'')+' '+(el.textContent||'').trim())));
window.__go=(p)=>{const a=[...document.querySelectorAll('a[href="'+p+'"]')].find(window.__vis);if(a){a.click();return 'link'}
 const tab=[...document.querySelectorAll('.m-tab')].find(b=>b.textContent.trim()===({'/hom-nay':'Hôm nay','/hop-viec':'Hộp việc','/lich':'Lịch','/tro-ly':'Trợ lý'})[p]);if(tab){tab.click();return 'tab'}
 history.pushState({},'',p);dispatchEvent(new PopStateEvent('popstate'));return 'push'};
window.__scrollable=()=>[...document.querySelectorAll('*')].filter(el=>{if(!window.__vis(el))return false;const s=getComputedStyle(el);return /(auto|scroll)/.test(s.overflowY)&&el.scrollHeight-el.clientHeight>120}).sort((a,b)=>b.clientHeight*b.clientWidth-a.clientHeight*a.clientWidth)[0]||(document.scrollingElement.scrollHeight-innerHeight>120?document.scrollingElement:null);
window.__key=(key,opt={})=>{(document.activeElement||document.body).dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...opt}))};
window.__ask=async(q)=>{const ta=document.querySelector('[aria-label="Câu hỏi cho Trợ lý"]');if(!ta)return 'no composer';
 const proto=ta.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(ta,q);ta.dispatchEvent(new Event('input',{bubbles:true}));
 await window.__sleep(30);ta.form.requestSubmit();let n=0;while(!window.__find(/^\s*Dừng$/)&&n++<40)await window.__sleep(25);n=0;while(window.__find(/^\s*Dừng$/)&&n++<1200)await window.__sleep(50);};
`;

await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
await send('Page.navigate', { url: BASE + '/hop-viec' });
await sleep(4000);
// khách mới chưa có gì trong localStorage cho tới lần sửa đầu: thêm một việc thật để kho ghi xuống
await ev(`(()=>{const el=document.querySelector('input[aria-label="Thêm việc mới"]');el?.focus();return Boolean(el)})()`);
await send('Input.insertText', { text: 'Mua sữa' });
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
await sleep(800);

// Thêm dữ liệu cho giống người dùng thật: 30 việc trong Hộp việc, 3 chuỗi lặp. Dữ liệu mẫu đã có ~70 việc, thói quen, mục tiêu, nhật ký.
console.error('seed', await ev(String.raw`(()=>{const k='nhip-v2';const s=JSON.parse(localStorage.getItem(k));const d=s.state.data;const today=new Date();
 const iso=(n)=>{const x=new Date(today);x.setDate(x.getDate()+n);return x.toISOString().slice(0,10)};
 const L=['viec','hoc','canhan','sk'];const T=['Viết báo cáo tháng','Gọi điện cho khách hàng','Sửa giao diện trang chủ','Đọc tài liệu React','Chuẩn bị họp nhóm','Trả lời email','Lên kế hoạch tuần','Dọn tủ quần áo','Mua đồ ăn sáng','Ôn tập chương 5'];
 for(let i=0;i<30;i++)d.tasks.push({id:'px'+i,title:T[i%T.length]+' '+(i+1),labelId:L[i%4],duration:30+(i%4)*15,status:'inbox',createdAt:iso(-(i%9)),...(i%3===0?{due:iso(i%7)}:{})});
 d.taskSeries=[{id:'sr1',title:'Học tiếng Anh',labelId:'hoc',duration:60,start:1170,firstDate:iso(-14),cadence:'weekly',weekdays:[1,3,5],skipped:[]},
  {id:'sr2',title:'Chạy bộ',labelId:'sk',duration:45,start:390,firstDate:iso(-20),cadence:'daily',skipped:[]},
  {id:'sr3',title:'Họp nhóm đồ án',labelId:'viec',duration:90,start:840,firstDate:iso(-10),cadence:'weekly',weekdays:[2],skipped:[]}];
 localStorage.setItem(k,JSON.stringify(s));return d.tasks.length+' tasks'})()`));
// dữ liệu đã gieo ở khổ máy tính (ô thêm việc của Hộp việc); giờ mới chuyển sang khổ điện thoại nếu cần
if (MOBILE) {
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
}
await send('Page.navigate', { url: BASE + '/hom-nay' });
await sleep(7000);
await send('Emulation.setCPUThrottlingRate', { rate: RATE });
await sleep(1500);

const results = [];
async function scenario(name, js, ms = 1500) {
  if (ONLY && !ONLY.test(name)) return;
  const r = await ev(`window.__measure(async()=>{${js}},${ms})`);
  results.push({ name, ...(typeof r === 'object' ? r : { note: String(r) }) });
  await sleep(400);
}
const go = (p, settle = 1200) => ev(`(async()=>{window.__go(${JSON.stringify(p)});await window.__sleep(${settle})})()`);

async function wheel(name, path, prep = '') {
  if (ONLY && !ONLY.test(name)) return;
  await go(path);
  if (prep) { await ev(`(async()=>{${prep}})()`); await sleep(800); }
  const box = await ev(`(()=>{const el=window.__scrollable();if(!el)return null;const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+Math.min(r.height/2,300)}})()`);
  if (!box || box.error) { results.push({ name, note: 'không thấy vùng cuộn' }); return; }
  const measuring = ev(`window.__measure(()=>window.__sleep(1800),2000)`);
  for (let i = 0; i < 24; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box.x, y: box.y, deltaX: 0, deltaY: i < 12 ? 140 : -140 });
    await sleep(60);
  }
  results.push({ name, ...(await measuring) });
  await sleep(400);
}

async function typing(name, path, focusJs, text = 'Gọi điện cho thầy hướng dẫn lúc 9h sáng mai') {
  if (ONLY && !ONLY.test(name)) return;
  if (path) await go(path);
  const ok = await ev(`(async()=>{${focusJs}})()`);
  if (ok !== true) { results.push({ name, note: 'không thấy ô nhập ' + JSON.stringify(ok) }); return; }
  await sleep(300);
  const measuring = ev(`window.__measure(()=>window.__sleep(${text.length * 70 + 300}),${text.length * 70 + 500})`);
  for (const ch of text) { await send('Input.insertText', { text: ch }); await sleep(70); }
  results.push({ name, ...(await measuring) });
  await ev(`(()=>{const el=document.activeElement;if(el&&'value' in el){const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(el,'');el.dispatchEvent(new Event('input',{bubbles:true}))}el?.blur?.()})()`);
  await sleep(300);
}

const PAGES = ['/hom-nay', '/hop-viec', '/lich', '/tro-ly', '/muc-tieu', '/thoi-quen', '/tap-trung', '/thong-ke', '/nhat-ky', '/goi', '/de-sau'];
const RAIL = ['/hom-nay', '/hop-viec', '/lich', '/tro-ly', '/muc-tieu', '/thoi-quen', '/tap-trung', '/thong-ke', '/nhat-ky', '/hom-nay'];

// 1. chuyển trang lần đầu (chưa vẽ trang nào trừ Hôm nay) rồi lần sau
for (let pass = 1; pass <= 2; pass++) {
  for (let i = 1; i < RAIL.length; i++) {
    await scenario(`chuyển ${pass === 1 ? 'lần đầu' : 'lần sau'} ${RAIL[i - 1]} → ${RAIL[i]}`, `window.__go(${JSON.stringify(RAIL[i])})`, 1500);
    await sleep(500);
  }
}
// 2. đứng yên ở mỗi trang
for (const p of PAGES) {
  if (ONLY && !ONLY.test(`đứng yên ${p}`)) continue;
  await go(p, 1800);
  await scenario(`đứng yên ${p}`, '', 2500);
}
// 3. hộp thoại
if (!MOBILE) {
  for (const p of ['/hom-nay', '/hop-viec']) {
    await go(p);
    await scenario(`Ctrl K mở ${p}`, `window.__key('k',{ctrlKey:true})`, 1000);
    await typing(`gõ trong Ctrl K ${p}`, null, `const el=document.querySelector('.nscrim.show input');if(!el)return 'none';el.focus();return true`, 'đi chợ mua rau');
    await scenario(`Ctrl K đóng ${p}`, `window.__key('Escape')`, 1000);
  }
  await go('/hop-viec');
  await scenario('Cài đặt mở', `document.querySelector('.me-trigger')?.click();await window.__sleep(250);const b=window.__find(/^\\s*Cài đặt/,'[role=menuitem],button');if(!b)return 'no settings';b.click()`, 1200);
  await scenario('Cài đặt đóng', `window.__key('Escape')`, 1000);
  await scenario('mở việc để sửa /hop-viec', `const c=document.querySelector('.row button.ed');if(!c)return 'no task';c.click()`, 1200);
  await scenario('đóng việc đang sửa', `window.__key('Escape')`, 1000);
  await go('/muc-tieu');
  await scenario('mở form mục tiêu mới', `const b=document.getElementById('addG');if(!b)return 'no button';b.click()`, 1200);
  await scenario('đóng form mục tiêu', `window.__key('Escape')`, 1000);
  await go('/hom-nay', 1800);
  await scenario('khung Trợ lý mở trên /hom-nay', `const b=document.querySelector('.agent-fab');if(!b)return 'no fab';b.click()`, 1500);
  await scenario('đứng yên /hom-nay khi khung Trợ lý mở', '', 2500);
  await scenario('khung Trợ lý đóng', `document.querySelector('.ap-x')?.click()`, 1200);
} else {
  await go('/hop-viec');
  await scenario('mobile Menu mở', `const b=window.__find(/^\\s*Menu$/,'.m-tab');if(!b)return 'no menu';b.click()`, 1200);
  await scenario('mobile Menu đóng', `window.__key('Escape')`, 1000);
}
// 4. cuộn danh sách dài
await wheel('cuộn /hop-viec', '/hop-viec');
await wheel('cuộn /lich (tuần)', '/lich', `(window.__find(/^Tuần$/)||{click(){}}).click()`);
await wheel('cuộn /lich (tháng)', '/lich', `(window.__find(/^Tháng$/)||{click(){}}).click()`);
await wheel('cuộn /nhat-ky', '/nhat-ky');
await wheel('cuộn /thong-ke', '/thong-ke');
await wheel('cuộn /muc-tieu', '/muc-tieu');
// 5. gõ chữ
await typing('gõ thêm nhanh /hop-viec', '/hop-viec', `const el=[...document.querySelectorAll('input[type=text],input:not([type]),textarea')].find(window.__vis);if(!el)return 'none';el.focus();return true`);
await typing('gõ nhật ký /nhat-ky', '/nhat-ky', `const el=[...document.querySelectorAll('textarea')].find(window.__vis);if(!el)return 'none';el.focus();return true`, 'Hôm nay mình đã làm xong báo cáo và đi chạy bộ buổi chiều, thấy khỏe hơn.');
// 6. tích việc / thói quen
await go('/hop-viec');
await scenario('để sau một việc /hop-viec', `const c=document.querySelector('.row button[aria-label="Để sau"]');if(!c)return 'none';c.click()`, 1200);
await ev(`(async()=>{(window.__find(/Hoàn tác/)||{click(){}}).click();await window.__sleep(300)})()`);
await go('/thoi-quen');
await scenario('tích thói quen /thoi-quen', `const c=[...document.querySelectorAll('button[aria-label^="Đánh dấu"]')].find(window.__vis);if(!c)return 'none';c.click()`, 1200);
await ev(`(async()=>{(window.__find(/Hoàn tác/)||{click(){}}).click();await window.__sleep(300)})()`);
// 7. Trợ lý: 20 lượt trước (nhanh), lượt cuối 13 đề xuất, rồi đo một lượt 400 mẩu chữ cách nhau 12 ms
if (!ONLY || ONLY.test('Trợ lý')) {
  await go('/tro-ly', 1500);
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.error('prefill', await ev(`(async()=>{window.__agent={delay:0,tokens:120,ops:3};for(let k=0;k<19;k++){const r=await window.__ask('Câu hỏi số '+k);if(r)return r}
    window.__agent={delay:0,tokens:200,ops:13};await window.__ask('Xếp cả tuần');return document.querySelectorAll('.a, .m-ai-list > *').length+' nodes'})()`));
  await send('Emulation.setCPUThrottlingRate', { rate: RATE });
  await sleep(1000);
  await scenario('đứng yên /tro-ly (20 lượt)', '', 2500);
  await ev(`window.__agent={delay:12,tokens:400,ops:6}`);
  await scenario('Trợ lý trả lời 400 mẩu /tro-ly (20 lượt trước)', `await window.__ask('Xếp giúp mình chiều nay')`, 6500);
  if (!MOBILE) {
    await go('/hom-nay', 1800);
    await ev(`(async()=>{document.querySelector('.agent-fab')?.click();await window.__sleep(1500)})()`);
    await scenario('Trợ lý trả lời 400 mẩu trong khung trượt trên /hom-nay', `await window.__ask('Còn gì chưa xếp?')`, 6500);
    await ev(`document.querySelector('.ap-x')?.click()`);
  }
}

// bảng tóm tắt
const pad = (s, n) => String(s).padEnd(n);
console.error(`\n${MODE} · CPU ${RATE}x`);
console.error(pad('tình huống', 58) + pad('tệ nhất', 9) + pad('tổng>50', 9) + pad('fps', 6) + 'ghi chú');
for (const r of results) console.error(pad(r.name, 58) + pad(r.worst ?? '-', 9) + pad(r.longMs ?? '-', 9) + pad(r.fps ?? '-', 6) + (r.note ?? ''));
console.log(JSON.stringify({ mode: MODE, rate: RATE, results }, null, 1));
proc.kill();
process.exit(0);
