import { useEffect, useRef } from 'react';
import { Icon } from '../../components/Icon';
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
 * Cụm chiếc nhỏ phía sau có thẻ ghi rõ còn mấy việc, đã xong mấy việc; chạm để xem danh sách.
 * Chạm một chiếc là đưa việc đó lên khối chính.
 * Chưa có hồ động (máy không vẽ được) thì các nút nằm ẩn, danh sách "x/y việc" vẫn đủ dùng.
 */
export function HoHits({ tasks, sel, now, off, onPick, onMore, onDone }: { tasks: Task[]; sel: string | null; now: number; off: boolean; onPick: (id: string) => void; onMore: (ids: string[]) => void; onDone: () => void }) {
  const els = useRef(new Map<string, HTMLButtonElement>());
  const moreRef = useRef<HTMLButtonElement>(null);
  const xongRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const veRef = useRef<SVGSVGElement>(null);
  /** các việc nằm trong cụm xa (không có nút riêng) */
  const xaIds = useRef<string[]>([]);
  const live = useRef({ tasks, now, sel });
  live.current = { tasks, now, sel };
  useEffect(() => {
    if (off) return;
    let dem = 0;
    let dCu = '';
    const veDuong = (hits: HoHit[]) => {
      const { tasks: ts, now: phut, sel: chon } = live.current;
      const gio = new Map(ts.map((t) => [t.id, t.start]));
      const P = hits.filter((h) => h.show && gio.has(h.id)).map((h) => ({ x: h.x + h.w / 2, y: h.y + h.h * 0.88, t: gio.get(h.id), day: h.id === chon ? 0 : h.y + h.h })).sort((a, b) => a.x - b.x);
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
      // khối việc cao (khép ngày, trùng giờ…) chạm tới hàng chữ thì cất tên việc trước, chật nữa mới cất giờ.
      // Chiếc đang chọn không tính: tên và giờ của nó đã ở khối chính.
      if (dem++ % 20 === 0) {
        // máy tính: khối việc ở trên trời, dưới hồ chỉ có dòng ngày
        const w = hep ? document.getElementById('work') : document.querySelector('.hn-sub');
        const tren = (w?.getBoundingClientRect().top ?? 1e4) + parseFloat(w ? getComputedStyle(w).paddingTop || '0' : '0');
        const day = Math.max(...P.map((q) => q.day));
        box.classList.toggle('che-ten', day + 44 > tren);
        box.classList.toggle('che', day + 24 > tren);
      }
    };
    type Cum = { n: number; x: number; y: number } | null | undefined;
    /** ghi chữ vào thẻ, trả về nửa bề rộng (đo lại chỉ khi chữ đổi) */
    const ghi = (b: HTMLButtonElement | null, o: Cum, chu: string) => {
      if (!b) return 0;
      b.style.visibility = o ? 'visible' : 'hidden';
      if (!o) return 0;
      const el = b.querySelector('b')!;
      if (el.textContent !== chu) {
        el.textContent = chu;
        b.dataset.rong = String(b.offsetWidth);
      }
      return Number(b.dataset.rong) / 2;
    };
    const datThe = (more: Cum, xong: Cum) => {
      const hep = window.innerWidth <= 900;
      const nm = ghi(moreRef.current, more, hep ? `${more?.n} việc nữa` : `Còn ${more?.n} việc nữa`);
      const nx = ghi(xongRef.current, xong, hep ? `${xong?.n} đã xong` : `${xong?.n} việc đã xong`);
      // sát mép màn hình thì lùi vào cho thấy đủ chữ
      const kep = (x: number, nua: number) => Math.max(nua + 8, Math.min(window.innerWidth - nua - 8, x));
      let xm = more ? kep(more.x, nm) : 0;
      let xx = xong ? kep(xong.x, nx) : 0;
      // hai thẻ chạm nhau (màn hình hẹp) thì tách đều sang hai bên
      if (more && xong && Math.abs(more.y - xong.y) < 40) {
        const thieu = nm + nx + 8 - Math.abs(xm - xx);
        if (thieu > 0) {
          const h = xm >= xx ? 1 : -1;
          xm = kep(xm + (h * thieu) / 2, nm);
          xx = kep(xm - h * (nm + nx + 8), nx);
          xm = kep(xx + h * (nm + nx + 8), nm);
        }
      }
      if (more && moreRef.current) moreRef.current.style.transform = `translate(${xm.toFixed(1)}px,${more.y.toFixed(1)}px)`;
      if (xong && xongRef.current) xongRef.current.style.transform = `translate(${xx.toFixed(1)}px,${xong.y.toFixed(1)}px)`;
    };
    hoBus.onFrame = (hits, more, xong) => {
      veDuong(hits);
      xaIds.current = hits.filter((h) => !h.show).map((h) => h.id);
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
      datThe(more, xong);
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
      <button type="button" ref={moreRef} className="hn-hon" style={{ visibility: 'hidden' }} title="Xem các việc còn lại" onClick={() => onMore(xaIds.current)}>
        <i>
          <b />
          <Icon name="chevR" />
        </i>
      </button>
      <button type="button" ref={xongRef} className="hn-hon" style={{ visibility: 'hidden' }} title="Xem các việc đã xong" onClick={onDone}>
        <i>
          <Icon name="check" />
          <b />
          <Icon name="chevR" />
        </i>
      </button>
    </div>
  );
}
