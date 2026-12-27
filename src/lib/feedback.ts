import { useEffect, useState } from 'react';

/**
 * Chuyển động phản hồi theo thao tác: hạt sáng bay về "Hôm nay", dòng mới mọc, ô đổ màu...
 * Mọi thứ ở đây chạy một lần theo thao tác, không lặp, và có đường lui crossfade khi giảm chuyển động.
 */

const EMPTY: ReadonlySet<string> = new Set();

export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Các khóa mới xuất hiện so với lần render trước (không tính lần đầu). Dùng để làm nổi dòng vừa thêm.
 * Thêm hàng loạt (đồng bộ đám mây, nhập dữ liệu) thì bỏ qua: chỉ ghi nhận khi thêm ít hơn `max` mục.
 */
export function useFreshKeys(keys: readonly string[], ms = 1300, max = 3): ReadonlySet<string> {
  const sig = keys.join('\u0001');
  const [snap, setSnap] = useState({ sig, keys: new Set(keys) });
  const [fresh, setFresh] = useState<ReadonlySet<string>>(EMPTY);
  if (snap.sig !== sig) {
    const added = keys.filter((k) => !snap.keys.has(k));
    setSnap({ sig, keys: new Set(keys) });
    if (added.length > 0 && added.length <= max) setFresh(new Set(added));
  }
  useEffect(() => {
    if (!fresh.size) return;
    const id = setTimeout(() => setFresh(EMPTY), ms);
    return () => clearTimeout(id);
  }, [fresh, ms]);
  return fresh;
}

/** true trong `ms` mili giây sau khi giá trị đổi (không tính lần đầu). */
export function useJustChanged<T>(value: T, ms = 700): boolean {
  const [prev, setPrev] = useState(value);
  const [on, setOn] = useState(false);
  if (prev !== value) {
    setPrev(value);
    setOn(true);
  }
  useEffect(() => {
    if (!on) return;
    const id = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(id);
  }, [on, value, ms]);
  return on;
}

const seenKey = (key: string) => `nhip.seen.${key}`;

/** Khóa này đã được xem trong ngày `day` chưa (sessionStorage, bị chặn thì coi như chưa). */
export function seenToday(key: string, day: string): boolean {
  try {
    return sessionStorage.getItem(seenKey(key)) === day;
  } catch {
    return false;
  }
}

export function markSeenToday(key: string, day: string): void {
  try {
    sessionStorage.setItem(seenKey(key), day);
  } catch {
    /* sessionStorage bị chặn: bỏ qua */
  }
}

/** true nếu đây là lần xem đầu tiên trong ngày; ghi nhớ sau khi mount (an toàn với StrictMode). */
export function useFirstViewToday(key: string, day: string): boolean {
  const [first] = useState(() => !seenToday(key, day));
  useEffect(() => {
    markSeenToday(key, day);
  }, [key, day]);
  return first;
}

/** Nút "Hôm nay" đang hiện: thanh bên desktop hoặc thanh tab mobile. */
function todayTarget(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  for (const sel of ['.m-nav .m-tab:first-child', '.rail a[href="/hom-nay"]']) {
    const el = document.querySelector<HTMLElement>(sel);
    if (el && el.getClientRects().length > 0) return el;
  }
  return null;
}

let landTimer: number | undefined;
/** Chấm trên biểu tượng Hôm nay nảy lên rồi mờ đi (CSS `.land`). */
function land(target: HTMLElement) {
  // gỡ rồi gắn lại qua hai khung hình để hiệu ứng chạy lại, khỏi buộc dàn lại trang ngay trong cú bấm
  target.classList.remove('land');
  requestAnimationFrame(() => requestAnimationFrame(() => target.classList.add('land')));
  window.clearTimeout(landTimer);
  landTimer = window.setTimeout(() => target.classList.remove('land'), 1300);
}

const FLY_MS = 420;

/**
 * Một hạt sáng bay theo cung từ `from` về biểu tượng Hôm nay (420ms), tới nơi thì chấm trên biểu tượng nảy.
 * Giảm chuyển động: không bay, chỉ chấm hiện dần bằng opacity.
 */
export function flyToToday(from?: Element | null): void {
  const target = todayTarget();
  if (!target) return;
  if (!from || reducedMotion() || typeof Element.prototype.animate !== 'function') {
    land(target);
    return;
  }
  const fr = from.getBoundingClientRect();
  const icon = target.querySelector('svg') ?? target;
  const tr = icon.getBoundingClientRect();
  const x0 = fr.left + Math.min(28, fr.width / 2);
  const y0 = fr.top + fr.height / 2;
  const x2 = tr.left + tr.width / 2;
  const y2 = tr.top + tr.height / 2;
  // điểm điều khiển nâng lên phía trên để đường bay thành một cung
  const x1 = (x0 + x2) / 2;
  const y1 = Math.min(y0, y2) - Math.max(60, Math.abs(x2 - x0) * 0.25);
  const steps = 10;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    const x = a * x0 + b * x1 + c * x2;
    const y = a * y0 + b * y1 + c * y2;
    frames.push({
      transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) scale(${(1 - 0.45 * t).toFixed(2)})`,
      opacity: t < 0.85 ? 1 : 1 - (t - 0.85) / 0.15,
      offset: t,
    });
  }
  const spark = document.createElement('i');
  spark.className = 'fly-spark';
  spark.setAttribute('aria-hidden', 'true');
  document.body.appendChild(spark);
  const anim = spark.animate(frames, { duration: FLY_MS, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    spark.remove();
    land(target);
  };
  anim.onfinish = finish;
  anim.oncancel = finish;
}
