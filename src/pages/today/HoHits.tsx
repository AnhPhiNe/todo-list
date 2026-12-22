import { useEffect, useRef } from 'react';
import { hoBus, type HoHit } from '../../components/ho/feed';
import { fmtClock } from '../../lib/time';
import type { Task } from '../../store/types';

/** Đường trơn qua các điểm (Catmull-Rom đổi sang Bézier). */
function duongQua(P: Array<[number, number]>): string {
  let d = `M${P[0]![0].toFixed(1)} ${P[0]![1].toFixed(1)}`;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)]!;
    const b = P[i]!;
    const c = P[i + 1]!;
    const e = P[Math.min(P.length - 1, i + 2)]!;
    d += `C${[b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].map((v) => v.toFixed(1)).join(' ')}`;
  }
  return d;
}

/**
 * Hành trình một ngày: đường chấm nối các chiếc theo giờ, đoạn đã qua (tới phút này) màu nhấn; dưới mỗi chiếc là giờ và tên việc.
 * Nút trong suốt đặt đúng lên từng chiếc thuyền, chiếc đèn (bộ vẽ hồ báo vị trí mỗi khung hình, ghi thẳng vào style).
 * Chạm một chiếc là đưa việc đó lên khối chính.
 * Chưa có hồ động (máy không vẽ được) thì các nút nằm ẩn, danh sách "x/y việc" vẫn đủ dùng.
 */
export function HoHits({ tasks, sel, now, off, onPick, onMore }: { tasks: Task[]; sel: string | null; now: number; off: boolean; onPick: (id: string) => void; onMore: () => void }) {
  const els = useRef(new Map<string, HTMLButtonElement>());
  const moreRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const veRef = useRef<SVGSVGElement>(null);
  const live = useRef({ tasks, now });
  live.current = { tasks, now };
  useEffect(() => {
    if (off) return;
    let dem = 0;
    let dCu = '';
    const veDuong = (hits: HoHit[]) => {
      const { tasks: ts, now: phut } = live.current;
      const gio = new Map(ts.map((t) => [t.id, t.start]));
      const P = hits.filter((h) => h.show && gio.has(h.id)).map((h) => ({ x: h.x + h.w / 2, y: h.y + h.h * 0.88, t: gio.get(h.id), day: h.y + h.h })).sort((a, b) => a.x - b.x);
      const svg = veRef.current;
      const box = boxRef.current;
      if (!svg || !box) return;
      svg.style.visibility = P.length ? 'visible' : 'hidden';
      if (!P.length) return;
      const hep = window.innerWidth <= 900;
      const dau = P[0]!;
      const cuoi = P[P.length - 1]!;
      const A: Array<[number, number]> = [[dau.x - (hep ? 90 : 150), dau.y + 20], ...P.map((q): [number, number] => [q.x, q.y]), [cuoi.x + (hep ? 80 : 130), cuoi.y - 14]];
      const d = duongQua(A);
      if (d !== dCu) {
        dCu = d;
        svg.querySelectorAll('path').forEach((e) => e.setAttribute('d', d));
      }
      // đoạn đã qua: nội suy theo giờ giữa hai chiếc
      const co = P.filter((q) => q.t !== undefined) as Array<{ x: number; t: number }>;
      let xNay = 0;
      if (co.length) {
        const j = co.findIndex((q) => q.t > phut);
        if (j === -1) xNay = co[co.length - 1]!.x + 40;
        else if (j === 0) xNay = co[0]!.x - (hep ? 34 : 70);
        else xNay = co[j - 1]!.x + ((co[j]!.x - co[j - 1]!.x) * (phut - co[j - 1]!.t)) / (co[j]!.t - co[j - 1]!.t);
      }
      svg.querySelector('clipPath rect')!.setAttribute('width', Math.max(0, xNay).toFixed(1));
      // khối việc cao (khép ngày, trùng giờ…) chạm tới hàng chữ thì cất chữ đi
      if (dem++ % 20 === 0) {
        // máy tính: khối việc ở trên trời, dưới hồ chỉ có dòng ngày
        const w = hep ? document.getElementById('work') : document.querySelector('.hn-sub');
        const tren = (w?.getBoundingClientRect().top ?? 1e4) + parseFloat(w ? getComputedStyle(w).paddingTop || '0' : '0');
        box.classList.toggle('che', Math.max(...P.map((q) => q.day)) + (hep ? 24 : 42) > tren);
      }
    };
    hoBus.onFrame = (hits, more) => {
      veDuong(hits);
      const con = new Set(els.current.keys());
      for (const h of hits) {
        const el = els.current.get(h.id);
        if (!el) continue;
        con.delete(h.id);
        el.style.visibility = h.show ? 'visible' : 'hidden';
        if (!h.show) continue;
        el.style.transform = `translate(${h.x.toFixed(1)}px,${h.y.toFixed(1)}px)`;
        el.style.width = `${Math.round(h.w)}px`;
        el.style.height = `${Math.round(h.h)}px`;
      }
      for (const id of con) els.current.get(id)!.style.visibility = 'hidden';
      const b = moreRef.current;
      if (!b) return;
      b.style.visibility = more ? 'visible' : 'hidden';
      if (more) {
        const chu = `và ${more.n} việc nữa`;
        if (b.textContent !== chu) b.textContent = chu;
        b.style.transform = `translate(${more.x.toFixed(1)}px,${more.y.toFixed(1)}px)`;
      }
    };
    return () => {
      hoBus.onFrame = null;
    };
  }, [off]);
  if (off) return null;
  return (
    <div className="hn-hits" ref={boxRef}>
      <svg ref={veRef} aria-hidden="true" style={{ visibility: 'hidden' }}>
        <clipPath id="hn-da-qua">
          <rect x="0" y="0" width="0" height="4000" />
        </clipPath>
        <path />
        <path clipPath="url(#hn-da-qua)" />
      </svg>
      {tasks
        .filter((t) => t.status !== 'done')
        .map((t) => (
          <button
            key={t.id}
            type="button"
            ref={(el) => {
              if (el) els.current.set(t.id, el);
              else els.current.delete(t.id);
            }}
            style={{ visibility: 'hidden' }}
            aria-label={`Chọn việc ${t.title}`}
            aria-pressed={sel === t.id}
            className={t.start !== undefined && t.start + (t.duration || 0) <= now ? 'lo' : undefined}
            onClick={() => onPick(t.id)}
          >
            <span aria-hidden="true">
              {t.start !== undefined && <b>{fmtClock(t.start)}</b>}
              <i>{t.title}</i>
            </span>
          </button>
        ))}
      <button type="button" ref={moreRef} className="hn-hon" style={{ visibility: 'hidden' }} onClick={onMore} />
    </div>
  );
}
