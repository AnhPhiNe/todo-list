// Kiểm cử chỉ chạm trên điện thoại giả lập (Chrome headless, 390x844, mobile, chạm thật qua Input.dispatchTouchEvent):
// vuốt ngang ở Lịch (Ngày/3N/Tháng, dải tuần), Thống kê, Nhật ký, Mục tiêu, Để sau, thẻ Hộp việc; cuộn dọc vẫn cuộn;
// giữ-kéo và kéo mép ở Lịch; vuốt xuống đóng bảng; và tràn ngang trên từng trang.
// Chạy: npm run build && npm run preview  →  node scripts/touch-check.mjs <đường dẫn chrome.exe> [BASE_URL]
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.argv[2];
const BASE = process.argv[3] || 'http://127.0.0.1:4174';
const PORT = 9334;
const dir = mkdtempSync(join(tmpdir(), 'nhiptouch-'));
const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, 'about:blank'], { stdio: 'ignore' });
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

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x')}catch{};
window.__pc=0;addEventListener('pointercancel',()=>{window.__pc++},true);
window.__log=[];for(const t of ['touchstart','touchend','touchcancel','pointerdown','pointercancel','pointerup','scroll'])addEventListener(t,e=>window.__log.push(t+':'+(e.target?.className?.baseVal??e.target?.className??'').toString().split(' ')[0]),true);` });

const go = async (path) => {
  await send('Page.navigate', { url: BASE + path });
  await sleep(2500);
};
const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
/** Vuốt như ngón tay thật: ~16ms mỗi bước. holdMs giữ yên trước khi di chuyển (giữ-kéo). */
async function swipe(x1, y1, x2, y2, { steps = 12, stepMs = 16, holdMs = 0, endHoldMs = 0 } = {}) {
  await touch('touchStart', x1, y1);
  if (holdMs) await sleep(holdMs);
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps);
    await sleep(stepMs);
  }
  if (endHoldMs) await sleep(endHoldMs);
  await touch('touchEnd', x2, y2);
  await sleep(450);
}
const rect = (sel) => ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;const r=el.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}})()`);
/** Phần tử đầu tiên khớp mà đang nằm gọn trong khung nhìn (lưới giờ tự cuộn nên phần tử đầu có thể khuất). */
const visRect = (sel) => ev(`(()=>{for(const el of document.querySelectorAll(${JSON.stringify(sel)})){const r=el.getBoundingClientRect();const c=r.top+Math.min(r.height,40)/2;if(r.width&&c>=200&&c<=740)return {x:r.left,y:r.top,w:r.width,h:r.height}}return null})()`);
const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.textContent?.trim() ?? null`);
const clickText = (sel, t) => ev(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.textContent.trim()===${JSON.stringify(t)});b?.click();return !!b})()`);
const out = {};
const section = async (name, fn) => {
  try { await fn(); } catch (e) { out[name + ' (loi)'] = String(e?.stack || e).split(/\n/).slice(0, 2).join(' '); }
};
const record = (name, before, after, expectChange = true) => {
  const changed = JSON.stringify(before) !== JSON.stringify(after);
  out[name] = { ok: changed === expectChange, before, after };
};
const calState = () => ev(`[document.querySelector('.m-cal-title')?.textContent, document.querySelector('.m-cal-subdate')?.textContent, document.querySelector('[role=region]')?.getAttribute('aria-label')].join(' | ')`);

let s0, r;
// ---------- Lịch: Ngày ----------
await section('Lịch: Ngày', async () => {
await go('/lich');
await clickText('.m-cal-seg button', 'Ngày'); await sleep(400);
s0 = await calState();
// lưới giờ đã tự cuộn tới giờ hiện tại nên lấy giữa khung cuộn đang thấy, không lấy theo đỉnh lưới
r = await rect('.m-cal-swipe-area .m-scroll-fade-b');
const gridY = Math.round(r.y + Math.min(r.h, 844 - r.y) * 0.45);
await ev(`window.__pc=0;window.__log=[]`);
await swipe(300, gridY, 110, gridY + 12);
record('lich ngay: vuot trai tren luoi trong', s0, await calState());
out['lich ngay: vuot trai tren luoi trong'].pointercancel = await ev('window.__pc');
if (process.env.TOUCH_DEBUG) {
  out['lich ngay: vuot trai tren luoi trong'].log = await ev('window.__log.join(" ")');
  out['lich ngay: vuot trai tren luoi trong'].chain = await ev(`(()=>{let e=document.elementFromPoint(300,${gridY});const o=[];while(e){const cs=getComputedStyle(e);o.push(e.tagName+'.'+String(e.className).slice(0,24)+' ta='+cs.touchAction);e=e.parentElement}return o.join(' < ')})()`);
}
s0 = await calState();
await swipe(90, gridY, 290, gridY - 10);
record('lich ngay: vuot phai tren luoi trong', s0, await calState());
// vuốt có lệch dọc tự nhiên (vòng cung ngón cái)
s0 = await calState();
await swipe(320, gridY, 120, gridY + 70);
record('lich ngay: vuot trai cheo ~20 do', s0, await calState());
// vuốt bắt đầu trên khối việc
await clickText('.m-cal-today-btn', 'Hôm nay'); await sleep(600);
const evR = await visRect('.m-cal-ev-main');
if (evR) {
  s0 = await calState();
  const ey = evR.y + Math.min(20, evR.h / 2);
  await swipe(Math.min(330, evR.x + evR.w - 10), ey, 100, ey + 8);
  record('lich ngay: vuot trai bat dau tren khoi viec', s0, await calState());
}
// dải tuần
r = await rect('.m-cal-strip');
s0 = await calState();
await swipe(330, r.y + r.h / 2, 120, r.y + r.h / 2 + 4);
record('lich ngay: vuot dai tuan', s0, await calState());
// cuộn dọc vẫn cuộn, không đổi ngày
s0 = await calState();
const st0 = await ev(`document.querySelector('.m-cal-col')?.closest('.m-scroll-fade-b')?.scrollTop`);
await swipe(200, 650, 205, 350, { steps: 10 });
await sleep(600);
const st1 = await ev(`document.querySelector('.m-cal-col')?.closest('.m-scroll-fade-b')?.scrollTop`);
out['lich ngay: cuon doc'] = { ok: st1 !== st0 && (await calState()) === s0, scrollTop: [st0, st1] };
// vuốt từ sát mép trái (cử chỉ lùi trang của iOS) không đổi ngày
s0 = await calState();
await swipe(8, gridY, 220, gridY);
record('lich ngay: bat dau sat mep trai (nhuong vuot lui iOS)', s0, await calState(), false);
// lướt nhanh ngắn (~36px trong ~50ms) vẫn đổi ngày
s0 = await calState();
await swipe(260, gridY, 224, gridY + 2, { steps: 3, stepMs: 16 });
record('lich ngay: luot nhanh ngan', s0, await calState());
// chạm (không trượt) vẫn là bấm: chạm một ngày trên dải tuần thì chọn ngày đó
r = await rect('.m-cal-strip-day:not(.on)');
s0 = await calState();
await touch('touchStart', r.x + r.w / 2, r.y + r.h / 2); await sleep(60); await touch('touchEnd', r.x + r.w / 2, r.y + r.h / 2); await sleep(450);
record('lich ngay: cham chon ngay tren dai tuan', s0, await calState());
// chạm khối việc mở chi tiết
await clickText('.m-cal-today-btn', 'Hôm nay'); await sleep(600);
const tapEv = await visRect('.m-cal-ev-main');
if (tapEv) {
  await touch('touchStart', tapEv.x + 30, tapEv.y + 12); await sleep(60); await touch('touchEnd', tapEv.x + 30, tapEv.y + 12); await sleep(600);
  out['lich ngay: cham khoi viec mo chi tiet'] = { ok: await ev(`!!document.querySelector('[role=dialog]')`) };
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await sleep(500);
}

// giữ-kéo dời giờ
await clickText('.m-cal-today-btn', 'Hôm nay'); await sleep(300);
const evInfo = async () => ev(`[...document.querySelectorAll('.m-cal-ev-main')].map(b=>b.getAttribute('aria-label')).join(' / ')`);
let er = await visRect('.m-cal-ev-main');
if (er) {
  const b0 = await evInfo();
  await swipe(er.x + 40, er.y + 14, er.x + 40, er.y + 14 + 120, { holdMs: 420, steps: 10, stepMs: 30 });
  await sleep(500);
  record('lich ngay: giu-keo doi gio', b0, await evInfo());
  // hoàn tác để giữ dữ liệu ổn định
  await ev(`document.querySelector('.m-toast button, [class*=toast] button')?.click()`);
  await sleep(400);
  er = await visRect('.m-cal-rz');
  if (er) {
    const b1 = await evInfo();
    await swipe(er.x + er.w / 2, er.y + er.h / 2, er.x + er.w / 2, er.y + er.h / 2 + 90, { steps: 8, stepMs: 30 });
    await sleep(500);
    record('lich ngay: keo mep doi thoi luong', b1, await evInfo());
    await ev(`document.querySelector('.m-toast button, [class*=toast] button')?.click()`);
    await sleep(400);
  }
}

});
// ---------- Lịch: 3N ----------
await section('Lịch: 3N', async () => {
await go('/lich');
await clickText('.m-cal-seg button', '3N'); await sleep(500);
s0 = await calState();
r = await rect('.m-cal-swipe-area .m-scroll-fade-b');
const y3 = Math.round(r.y + Math.min(r.h, 844 - r.y) * 0.45);
await swipe(330, y3, 120, y3 + 10);
record('lich 3N: vuot trai tren luoi', s0, await calState());
s0 = await calState();
await swipe(110, y3, 320, y3 + 6);
record('lich 3N: vuot phai tren luoi', s0, await calState());
const ev3 = await visRect('.m-cal-ev-3d');
if (ev3) {
  s0 = await calState();
  await swipe(Math.min(340, ev3.x + ev3.w - 6), ev3.y + 10, 90, ev3.y + 16);
  record('lich 3N: vuot trai bat dau tren khoi viec', s0, await calState());
}

});
// ---------- Lịch: Tháng ----------
await section('Lịch: Tháng', async () => {
await clickText('.m-cal-seg button', 'Tháng'); await sleep(500);
s0 = await calState();
r = await rect('.m-cal-plant');
await swipe(330, r.y + 80, 110, r.y + 90);
record('lich thang: vuot trai tren o ngay', s0, await calState());
s0 = await calState();
await swipe(100, r.y + 80, 320, r.y + 84);
record('lich thang: vuot phai tren o ngay', s0, await calState());

});
// ---------- Bảng Chưa xếp: vuốt xuống đóng ----------
await section('Bảng Chưa xếp: vuốt xuống đóng', async () => {
await go('/lich');
await clickText('.m-cal-seg button', 'Ngày'); await sleep(400);
await ev(`[...document.querySelectorAll('.m-cal-thumb-controls button')].find(b=>b.textContent.includes('Chưa xếp'))?.click()`);
await sleep(600);
r = await rect('.m-sheet-grip');
if (r) {
  await swipe(195, r.y + 8, 195, r.y + 300, { steps: 10 });
  await sleep(500);
  out['bang chua xep: vuot xuong dong'] = { ok: !(await ev(`!!document.querySelector('.m-sheet-surface')`)) };
} else out['bang chua xep: vuot xuong dong'] = { ok: false, note: 'khong mo duoc bang' };

});
// ---------- Các trang có vuốt đổi tab ----------
await section('Các trang có vuốt đổi tab', async () => {
const tabState = () => ev(`[...document.querySelectorAll('[role=tab][aria-selected=true], .m-seg button.on, .m-seg button[aria-pressed=true]')].map(b=>b.textContent.trim()).join(',') + ' | ' + (document.querySelector('h2')?.textContent ?? '')`);
for (const [path, label, y] of [['/thong-ke', 'thong ke', 520], ['/nhat-ky', 'nhat ky', 300], ['/de-sau', 'de sau', 420], ['/muc-tieu', 'muc tieu', 520]]) {
  await go(path);
  let a = await tabState();
  await swipe(320, y, 110, y + 10);
  record(`${label}: vuot trai`, a, await tabState());
  a = await tabState();
  await swipe(100, y, 310, y + 8);
  record(`${label}: vuot phai`, a, await tabState());
  // bắt đầu ngay trên một nút/hàng trong vùng vuốt (ngón cái hay đặt trúng thẻ, hàng danh sách)
  const b = await visRect('.m-goal-swipe button, .m-scroll-area .m-list-row, .m-scroll-area button.m-card, .m-scroll-area button:not([role=tab])');
  if (b) {
    const by = b.y + Math.min(b.h, 40) / 2;
    a = await tabState();
    await swipe(330, by, 120, by + 8);
    record(`${label}: vuot trai bat dau tren nut`, a, await tabState());
    await swipe(110, by, 320, by + 6);
  }
}

});
// ---------- Hộp việc Từng việc ----------
await section('Hộp việc Từng việc', async () => {
await go('/hop-viec');
await clickText('button', 'Từng việc'); await sleep(500);
r = await rect('[data-testid=m-inbox-top-card]');
if (r) {
  const t0 = await text('[data-testid=m-inbox-top-card] h2');
  await swipe(r.x + r.w / 2, r.y + r.h / 2, r.x + r.w / 2 - 200, r.y + r.h / 2 + 5);
  await sleep(500);
  record('hop viec: vuot the sang trai', t0, await text('[data-testid=m-inbox-top-card] h2'));
}

});
// ---------- Tràn ngang ----------
const overflow = {};
for (const path of ['/hom-nay', '/hop-viec', '/lich', '/muc-tieu', '/thoi-quen', '/tap-trung', '/thong-ke', '/nhat-ky', '/tro-ly', '/goi', '/de-sau']) {
  await go(path);
  overflow[path] = await ev(`(()=>{const se=document.scrollingElement;const vw=innerWidth;const wide=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();if(!r.width)return false;let p=e.parentElement;while(p&&p!==document.body){const o=getComputedStyle(p);if(/(auto|scroll|hidden|clip)/.test(o.overflowX))return false;p=p.parentElement}return r.right>vw+1||r.left<-1}).slice(0,4).map(e=>e.tagName+'.'+String(e.className).split(' ')[0]+':'+Math.round(e.getBoundingClientRect().right));
    const small=[...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea,select')].filter(e=>e.getBoundingClientRect().width&&parseFloat(getComputedStyle(e).fontSize)<16).map(e=>(e.getAttribute('aria-label')||e.placeholder||e.tagName)+':'+getComputedStyle(e).fontSize).slice(0,4);
    return {scrollW:se.scrollWidth,clientW:se.clientWidth,bodyW:document.body.scrollWidth,wide,smallInputs:small}})()`);
}
out.overflow = overflow;

console.log(JSON.stringify(out, null, 1));
proc.kill();
process.exit(0);
