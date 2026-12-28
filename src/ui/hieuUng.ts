/* Hiệu ứng nhỏ dùng chung cho cả app (mockup ben-dau-hai-trinh-22-12), gắn một lần ở main.tsx, không phần nào phải tự gọi:
 * nút chính gợn nước từ chỗ chạm, nền chọn trượt sang mốc mới, cánh hoa rơi khi vừa tích xong. Tắt hết khi máy đặt giảm chuyển động. */

const it = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const EM = 'cubic-bezier(.22,.9,.28,1)';
const TRO_LY = '.pg-ai,.agent-panel';

const NUT = '.u-btn--primary,.ts-go,.tm-cta,.s3 .btn,.lc-go';
/** Các hàng mốc chia đều: mục chọn có nền mơ. */
const HANG = '.tf-opts,.sgm,.nseg-bar,.gdue,.ts-seg,.tf-ngay,.hv-ranh,.tmOpts:not(.tmLabs)';
/** Các hàng tab chỉ có gạch chân: gạch trượt sang mục mới. (Hàng dùng ui/Tabs tự lo.) */
const GACH = '.vTabs,.nkTabs,.r3Muc,.r3Tabs,.xh-loai,.phg-phut';
const CHON = '[aria-pressed=true],[aria-checked=true],[aria-selected=true]';

let cham: { x: number; y: number; t: number } | null = null;

function gon(nut: HTMLElement, x: number, y: number) {
  const r = nut.getBoundingClientRect();
  if (getComputedStyle(nut).position === 'static') nut.style.position = 'relative';
  const khung = document.createElement('i');
  khung.className = 'gon-khung';
  khung.setAttribute('aria-hidden', 'true');
  for (let k = 0; k < 2; k++) {
    const v = document.createElement('i');
    v.style.left = `${x - r.left}px`;
    v.style.top = `${y - r.top}px`;
    khung.append(v);
  }
  nut.append(khung);
  setTimeout(() => khung.remove(), 950);
}

function truot(hang: HTMLElement, cu: DOMRect, mucCu: Element, lop = '::before') {
  const moi = hang.querySelector<HTMLElement>(CHON);
  if (!moi || moi === mucCu || typeof moi.animate !== 'function') return;
  const b = moi.getBoundingClientRect();
  // khác hàng (đã xuống dòng) thì không trượt chéo
  if (Math.abs(b.top - cu.top) > 4) return;
  moi.animate(
    [
      { transformOrigin: '0 0', transform: `translateX(${cu.left - b.left}px) scaleX(${cu.width / (b.width || 1)})` },
      { transformOrigin: '0 0', transform: 'none' },
    ],
    { duration: 340, easing: EM, pseudoElement: lop },
  );
}

/** Cánh hoa rơi từ một điểm trên màn hình. */
export function hoaRoi(x: number, y: number, so = 12) {
  if (it()) return;
  // điện thoại: ít cánh, tan nhanh, không che việc kế tiếp
  const nho = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (nho) so = Math.ceil(so / 2);
  for (let k = 0; k < so; k++) {
    const c = document.createElement('i');
    c.className = 'hoa-roi';
    c.setAttribute('aria-hidden', 'true');
    c.style.left = `${x}px`;
    c.style.top = `${y}px`;
    document.body.append(c);
    const g = (Math.PI * 2 * k) / so + Math.random() * 0.5;
    const xa = 26 + Math.random() * 44;
    const a = c.animate?.(
      [
        { transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 },
        { transform: `translate(${Math.cos(g) * xa}px,${Math.sin(g) * xa - 26}px) rotate(${k * 47}deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${Math.cos(g) * xa * 1.5}px,${nho ? 24 + Math.random() * 26 : 90 + Math.random() * 70}px) rotate(${k * 47 + 260}deg)`, opacity: 0 },
      ],
      { duration: nho ? 650 + Math.random() * 200 : 1300 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' },
    );
    if (a) a.onfinish = () => c.remove();
    setTimeout(() => c.remove(), 2000);
  }
}

/** Khối lịch vừa thả xong thì đáp nhẹ xuống chỗ mới (cùng nhịp với lịch nhỏ ở Hộp việc). */
export function dapXuong(chon: string) {
  if (it()) return;
  // chờ khối vẽ lại ở vị trí mới
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(chon)?.animate?.([{ opacity: 0, transform: 'scale(1.06) translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: EM }),
    ),
  );
}

/** Vừa xong một việc hay thói quen: nếu người dùng mới chạm (dưới một giây) thì hoa rơi từ đúng chỗ chạm. */
export function hoaTaiChoCham() {
  if (cham && performance.now() - cham.t < 1000) hoaRoi(cham.x, cham.y);
  cham = null;
}

/** Khung cuộn gần nhất chứa phần tử (không có thì cả trang). */
function khungCuon(e: Element): HTMLElement {
  for (let c = e.parentElement; c && c !== document.body; c = c.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(c).overflowY) && c.scrollHeight > c.clientHeight + 1) return c;
  }
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

const NOI = /absolute|fixed/;

/** Vừa bấm mở một phần gập (nút có aria-expanded): nếu phần đó nằm dưới mép màn hình thì cuộn vừa đủ để thấy, nút vẫn còn trong tầm mắt. */
function cuonToi(nut: HTMLElement) {
  if (nut.getAttribute('aria-expanded') !== 'false' || nut.hasAttribute('aria-haspopup') || typeof MutationObserver === 'undefined') return;
  const them = new Set<Element>();
  const cuon = khungCuon(nut);
  const xem = new MutationObserver((ds) => {
    for (const d of ds) for (const n of d.addedNodes) if (n instanceof Element && !n.classList.contains('gon-khung')) them.add(n);
  });
  xem.observe(cuon, { childList: true, subtree: true });
  setTimeout(() => {
    xem.disconnect();
    if (!nut.isConnected || nut.getAttribute('aria-expanded') !== 'true') return;
    const id = nut.getAttribute('aria-controls');
    const vung = (id && document.getElementById(id)) || null;
    const ds = vung ? [vung] : [...them].filter((n) => n.isConnected && !NOI.test(getComputedStyle(n).position));
    if (!ds.length && nut.nextElementSibling) ds.push(nut.nextElementSibling);
    const tren = nut.getBoundingClientRect().top;
    const day = Math.max(...ds.map((n) => n.getBoundingClientRect()).filter((r) => r.height && r.bottom > tren).map((r) => r.bottom), 0);
    const goc = cuon === document.scrollingElement;
    const k = cuon.getBoundingClientRect();
    const nav = document.querySelector('.m-nav')?.getBoundingClientRect();
    const duoi = Math.min(goc ? innerHeight : k.bottom, innerHeight, nav && nav.height && !nut.closest('.m-sheet-surface') ? nav.top : Infinity) - 16;
    const dinh = Math.max(goc ? 0 : k.top, 0) + 72;
    const can = Math.min(day - duoi, tren - dinh);
    if (can > 8) cuon.scrollBy({ top: can, behavior: it() ? 'auto' : 'smooth' });
  }, 120);
}

/** Nút lún nhẹ theo ngón tay rồi nở lại. Bắt đầu trễ một nhịp để lúc cuộn trang nút không nhấp nháy. */
const LUN = 'button,[role=button],[role=menuitem],a[href]';
// dòng giờ dưới hạc, thuyền là nút trong suốt: lún chỉ làm chữ nhúc nhích nên đứng yên
const KHONG_LUN = `${TRO_LY},.hn-hits button:not(.hn-hon),.ev,.hc,.m-nav,[data-no-swipe],:disabled,[aria-disabled=true]`;
function lun(nut: HTMLElement) {
  const r = nut.getBoundingClientRect();
  if (typeof nut.animate !== 'function' || !r.width) return;
  // nút càng rộng thì lún càng ít, để mép dịch chừng 4px như nhau
  const nho = Math.max(0.93, 1 - 8 / r.width);
  // nút được đặt chỗ bằng transform (tên trong phòng học, số việc trên hồ): co quanh đúng chỗ đang đứng, không thì cả vị trí cũng bị co và nút nảy đi
  const dat = getComputedStyle(nut).transform;
  const m = dat && dat !== 'none' ? new DOMMatrix(dat) : null;
  const tam = m && (m.e || m.f) ? { transformOrigin: `calc(50% + ${m.e}px) calc(50% + ${m.f}px)` } : {};
  const a = nut.animate([{ scale: 1, ...tam }, { scale: nho, ...tam }], { duration: 110, delay: 40, easing: 'ease-out', fill: 'forwards' });
  const tha = () => {
    removeEventListener('pointerup', tha, true);
    removeEventListener('pointercancel', tha, true);
    const dang = getComputedStyle(nut).scale;
    a.cancel();
    if (dang !== 'none' && dang !== '1') nut.animate([{ scale: dang, ...tam }, { scale: 1, ...tam }], { duration: 260, easing: EM });
  };
  addEventListener('pointerup', tha, true);
  addEventListener('pointercancel', tha, true);
}

export function ganHieuUng() {
  document.addEventListener(
    'pointerdown',
    (e) => {
      cham = { x: e.clientX, y: e.clientY, t: performance.now() };
      const dich = e.target as Element | null;
      if (!dich?.closest || it() || dich.closest(TRO_LY)) return;
      const bam = dich.closest<HTMLElement>(LUN);
      if (bam && !bam.closest(KHONG_LUN)) lun(bam);
      const nut = dich.closest<HTMLElement>(NUT);
      if (nut && !(nut as HTMLButtonElement).disabled && nut.getAttribute('aria-disabled') !== 'true') gon(nut, e.clientX, e.clientY);
    },
    { capture: true, passive: true },
  );
  document.addEventListener(
    'click',
    (e) => {
      const mo = (e.target as Element | null)?.closest?.<HTMLElement>('[aria-expanded]');
      if (mo && !mo.closest(TRO_LY)) cuonToi(mo);
      const hang = (e.target as Element | null)?.closest?.<HTMLElement>(`${HANG},${GACH}`);
      if (!hang || it() || hang.closest(TRO_LY)) return;
      const cu = hang.querySelector(CHON);
      if (!cu) return;
      const r = cu.getBoundingClientRect();
      requestAnimationFrame(() => hang.isConnected && truot(hang, r, cu, hang.matches(GACH) ? '::after' : '::before'));
    },
    true,
  );
}
