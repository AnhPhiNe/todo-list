import { indexTasks, milestoneDone } from '../lib/goals';
import { today } from '../lib/time';
import { mucThat, useMay } from '../lib/mayYeu';
import { oTranh } from '../lib/ho';
import { hoBus } from '../components/ho/feed';
import { artBox } from '../components/SceneFx';
import { useStore } from '../store/store';
import type { AppData } from '../store/types';

/* Ăn mừng theo cảnh: chiều tối thả đèn trời, ban ngày đàn chim bay qua kèm cánh hoa, ngày mưa gợn nước.
 * Vài giây rồi tự hết, không chặn chạm. Không chạy khi máy đặt giảm chuyển động hoặc người dùng tắt hiệu ứng cảnh. */

const CHO_DEN = [60, 82, 70, 90, 56, 76, 64, 86];
/** Mép bờ xa của hồ trên màn (px từ đỉnh): đèn thả từ đây lên trời, không bay ra từ mặt nước. */
const MEP_BO = 0.642;
function mepBo(): number {
  const o = document.querySelector('.sa') ? null : oTranh(innerWidth, innerHeight);
  if (o) return o.y + o.h * MEP_BO;
  const a = artBox(innerWidth, innerHeight, 'page');
  return a.top + a.height * MEP_BO;
}
const el = (lop: string, cha: Element, css = '') => {
  const e = document.createElement('i');
  e.className = lop;
  e.style.cssText = css;
  cha.append(e);
  return e;
};

/** `so`: số đèn (hoặc chim), tối đa 8. `sau`: bay sau chữ, dùng ở Trợ lý vì chữ phủ kín màn. */
export function anMung(so: number, { sau = false } = {}) {
  if (so < 1 || typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (mucThat(useStore.getState().data.settings, useMay.getState().bac) === 'off') return;
  const canh = document.documentElement.dataset.canh;
  if (!canh) return; // khung ứng dụng chưa dựng xong
  const lop = document.createElement('div');
  lop.className = 'an-mung';
  lop.setAttribute('aria-hidden', 'true');
  const n = Math.min(8, so);
  if (canh === 'night' || canh === 'sunset') {
    const bo = Math.round(mepBo());
    const troi = document.createElement('div');
    troi.className = 'am-troi';
    troi.style.cssText = `height:${bo}px;--cao:${bo}px`;
    lop.append(troi);
    for (let i = 0; i < n; i++) el('am-den', troi, `left:${CHO_DEN[i]}%;--w:${24 + (i % 3) * 7}px;--lech:${(i % 2 ? 1 : -1) * (14 + i * 7)}px;animation-delay:${0.1 + i * 0.55}s`);
  } else if (canh === 'rain' || canh === 'snow') {
    for (let i = 0; i < n + 4; i++) el('am-gon', lop, `left:${8 + ((i * 37) % 84)}%;top:${56 + ((i * 23) % 36)}%;--w:${90 + (i % 4) * 50}px;animation-delay:${i * 0.22}s`);
  } else {
    const dan = document.createElement('div');
    dan.className = 'am-dan';
    for (let i = 0; i < n + 3; i++) {
      const c = document.createElement('i');
      c.className = 'am-chim';
      const hang = Math.ceil(i / 2);
      c.style.cssText = `left:${-hang * 30}px;top:${(i % 2 ? 1 : -1) * hang * 13}px;scale:${1 - hang * 0.07}`;
      c.innerHTML = '<svg viewBox="0 0 40 20"><path class="a" d="M20 12Q13 1 1 5Q12 6 20 14z"/><path class="b" d="M20 12Q27 1 39 5Q28 6 20 14z"/></svg>';
      dan.append(c);
    }
    lop.append(dan);
    for (let i = 0; i < 14; i++) el('am-hoa', lop, `left:${20 + ((i * 29) % 84)}%;animation-duration:${4.6 + (i % 5) * 0.7}s;animation-delay:${i * 0.16}s`);
  }
  // trang làm việc: bay sau các tấm nội dung, không che chữ và nút
  const nen = sau ? document.querySelector('.sa') : document.querySelector('.ho[data-trang=lam]');
  (nen ?? document.body).append(lop);
  setTimeout(() => lop.remove(), 17000);
}

/* ---------- lúc nào thì mừng ---------- */

interface Moc {
  viec: { tong: number; xong: number };
  thoiQuen: { tong: number; xong: number };
  /** các chặng và mục tiêu đã trọn */
  dich: Set<string>;
}

export function mocCua(d: AppData, ngay: string): Moc {
  const viec = d.tasks.filter((t) => t.date === ngay && (t.status === 'scheduled' || t.status === 'done'));
  const dich = new Set<string>();
  const idx = indexTasks(d.tasks);
  for (const g of d.goals) {
    if (g.done) dich.add(g.id);
    for (const m of g.milestones) if (m.tasks.length && milestoneDone(m, idx)) dich.add(`${g.id}/${m.id}`);
  }
  return {
    viec: { tong: viec.length, xong: viec.filter((t) => t.status === 'done').length },
    thoiQuen: { tong: d.habits.length, xong: d.habits.filter((h) => h.log[ngay]).length },
    dich,
  };
}

const tron = (x: { tong: number; xong: number }) => x.tong > 0 && x.xong === x.tong;

/** Vừa trọn điều gì so với lúc trước, tùy trang đang mở: trả khóa (để mỗi điều chỉ mừng một lần) và số đèn. */
export function vuaTron(cu: Moc, moi: Moc, trang: string): { khoa: string; so: number } | null {
  const homNay = trang.startsWith('/hom-nay');
  if (homNay && tron(moi.viec) && !tron(cu.viec) && moi.viec.xong > cu.viec.xong) return { khoa: 'viec', so: moi.viec.tong };
  if ((homNay || trang.startsWith('/thoi-quen')) && tron(moi.thoiQuen) && moi.thoiQuen.xong > cu.thoiQuen.xong) return { khoa: 'thoi-quen', so: moi.thoiQuen.tong };
  if (trang.startsWith('/muc-tieu')) {
    const them = [...moi.dich].find((x) => !cu.dich.has(x));
    if (them) return { khoa: them, so: them.includes('/') ? 5 : 8 };
  }
  return null;
}

const daMung = new Set<string>();
/** Mỗi điều chỉ mừng một lần trong ngày, bấm bỏ rồi tích lại không thả thêm. */
export function mungMotLan(khoa: string, so: number) {
  const k = `${today()}:${khoa}`;
  if (so < 1 || daMung.has(k)) return;
  daMung.add(k);
  anMung(so);
}

export function ganAnMung() {
  let cham = 0;
  const ghi = () => {
    cham = performance.now();
  };
  document.addEventListener('pointerdown', ghi, { capture: true, passive: true });
  document.addEventListener('keydown', ghi, { capture: true, passive: true });
  useStore.subscribe((s, truoc) => {
    // chỉ mừng khi chính người dùng vừa làm, không phải lúc đồng bộ hay mở app
    if (s.data === truoc.data || performance.now() - cham > 1500) return;
    const d = today();
    const r = vuaTron(mocCua(truoc.data, d), mocCua(s.data, d), location.pathname);
    // hết việc buổi tối: hạc giấy trên hồ đã tự bay lên, không thả thêm đèn trời chen vào
    if (r && !(r.khoa === 'viec' && hoBus.ho?.hacBay())) mungMotLan(r.khoa, r.so);
  });
}
