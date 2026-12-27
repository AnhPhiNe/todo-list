import { useEffect, useState } from 'react';
import { useStore } from '../store/store';
import { today } from '../lib/time';
import { haptic } from '../lib/useDragMove';
import type { AppData } from '../store/types';
import { hoaTaiChoCham } from '../ui/hieuUng';
import './lake-ripple.css';

/** Mặt hồ trong cả 5 tranh cảnh nằm ở khoảng 70% ngang, 71% dọc của tranh (đo trên bản 900px). */
const LAKE = { x: 0.7, y: 0.71 };
const RING_MS = 2400;


const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function counts(d: AppData, td: string) {
  return {
    task: d.tasks.reduce((n, t) => (t.status === 'done' ? n + 1 : n), 0),
    habit: d.habits.reduce((n, h) => (h.log[td] ? n + 1 : n), 0),
    focus: d.focus.length,
  };
}

/** Điểm mặt hồ trên màn hình, tính theo cách tranh đang được cắt (object-fit: cover + object-position). */
function lakePoint(): { x: number; y: number; w: number } | null {
  // trang có hồ sống: tranh nằm trong khung vẽ, mặt nước quanh 2/3 chiều cao màn. Trang Hôm nay và Tập trung hồ tự gợn.
  const ho = document.querySelector<HTMLElement>('.ho');
  if (ho && !document.querySelector('.sa')) return ho.dataset.trang === 'lam' ? { x: innerWidth * (innerWidth > 900 ? 0.62 : 0.5), y: innerHeight * 0.68, w: innerWidth > 900 ? 320 : 190 } : null;
  const imgs = document.querySelectorAll<HTMLImageElement>('.sa .sa-pic');
  const img = imgs[imgs.length - 1];
  if (!img || !img.naturalWidth) return null;
  const r = img.getBoundingClientRect();
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const sc = Math.max(r.width / nw, r.height / nh);
  const rw = nw * sc;
  const rh = nh * sc;
  const [px, py] = getComputedStyle(img)
    .objectPosition.split(' ')
    .map((v) => (v.endsWith('%') ? parseFloat(v) / 100 : 0.5));
  const x = r.left + (r.width - rw) * (px ?? 0.5) + LAKE.x * rw;
  const y = r.top + (r.height - rh) * (py ?? 0.5) + LAKE.y * rh;
  if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) return null;
  return { x, y, w: Math.min(340, Math.max(160, rw * 0.26)) };
}

/**
 * Mặt hồ gợn sóng khi xong một việc, tích một thói quen, hay ghi một phiên tập trung (đợt wow 21/12), kèm rung nhẹ.
 * Không có chữ: vòng sóng đủ báo là xong. Chỉ phản ứng với thay đổi tại máy (có thêm bước Hoàn tác), không phản ứng khi đồng bộ.
 * Bật giảm chuyển động thì chỉ còn rung.
 */
export function LakeRipple() {
  const [rip, setRip] = useState<{ id: number; x: number; y: number; w: number } | null>(null);

  useEffect(() => {
    let n = 0;
    let khung = 0;
    const thoi = useStore.subscribe((s, prev) => {
      // chỉ thay đổi mới tại máy: có một bước Hoàn tác mới (không phải Hoàn tác, không phải đồng bộ)
      const last = s.history[s.history.length - 1];
      if (s.data === prev.data || !last || prev.history.includes(last)) return;
      const td = today();
      const a = counts(prev.data, td);
      const b = counts(s.data, td);
      const done = b.focus > a.focus || b.habit > a.habit || (b.task > a.task && b.task - a.task <= 3);
      if (!done) return;
      n += 1;
      haptic(14);
      hoaTaiChoCham();
      if (reduced()) return;
      // đo mặt hồ ở khung hình kế: đo ngay lúc này buộc trình duyệt dàn lại cả trang hai lần cho một cú bấm
      const id = n;
      cancelAnimationFrame(khung);
      khung = requestAnimationFrame(() => {
        const p = lakePoint();
        if (p) setRip({ id, ...p });
      });
    });
    return () => {
      thoi();
      cancelAnimationFrame(khung);
    };
  }, []);

  useEffect(() => {
    if (!rip) return;
    const t = setTimeout(() => setRip(null), RING_MS + 800);
    return () => clearTimeout(t);
  }, [rip]);

  if (!rip) return null;
  return (
    <div key={rip.id} className="lr" aria-hidden="true" style={{ left: rip.x, top: rip.y, ['--w' as string]: `${rip.w}px` }}>
      <i />
      <i />
      <i />
    </div>
  );
}
