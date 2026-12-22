import { useEffect, useLayoutEffect, useState } from 'react';

/** Vị trí các đốm theo hệ tọa độ ẢNH cảnh (0 đến 1 theo bề ngang và bề dọc của tranh), trên mặt nước, tránh bờ và hoa. */
export const LAKE_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [0.585, 0.69],
  [0.66, 0.665],
  [0.715, 0.735],
  [0.775, 0.685],
  [0.835, 0.745],
  [0.625, 0.76],
];
export const LAKE_MAX = LAKE_SPOTS.length;

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Hình chữ nhật mà tranh nền (object-fit: cover + object-position) thật sự được vẽ trên màn hình. */
export function sceneRect(): Rect | null {
  if (typeof document === 'undefined') return null;
  const pics = document.querySelectorAll<HTMLImageElement>('.sa-pic:not(.sa-out)');
  const el = pics[pics.length - 1];
  // chưa có tranh (hoặc môi trường không đo được): coi như tranh phủ cả khung nhìn, neo như màn máy tính
  const b = el ? el.getBoundingClientRect() : new DOMRect(0, 0, window.innerWidth, window.innerHeight);
  if (!b.width || !b.height) return null;
  const nw = el?.naturalWidth || 1600;
  const nh = el?.naturalHeight || 1001;
  const k = Math.max(b.width / nw, b.height / nh);
  const w = nw * k;
  const h = nh * k;
  const pos = ((el && getComputedStyle(el).objectPosition) || '88% 50%').split(/\s+/);
  const at = (tok: string | undefined, room: number) => {
    if (!tok) return room / 2;
    return tok.endsWith('%') ? (parseFloat(tok) / 100) * room : parseFloat(tok) || 0;
  };
  return { left: b.left + at(pos[0], b.width - w), top: b.top + at(pos[1], b.height - h), width: w, height: h };
}

function useSceneRect(): Rect | null {
  const [r, setR] = useState<Rect | null>(null);
  useLayoutEffect(() => {
    const upd = () => {
      const n = sceneRect();
      setR((p) => (p && n && Math.abs(p.left - n.left) < 0.5 && Math.abs(p.top - n.top) < 0.5 && Math.abs(p.width - n.width) < 0.5 && Math.abs(p.height - n.height) < 0.5 ? p : n));
    };
    upd();
    const ids = [setTimeout(upd, 150), setTimeout(upd, 800)];
    window.addEventListener('resize', upd);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', upd);
    return () => {
      ids.forEach(clearTimeout);
      window.removeEventListener('resize', upd);
      vv?.removeEventListener('resize', upd);
    };
  }, []);
  // ảnh nạp xong thì tính lại với kích thước thật
  useEffect(() => {
    const el = document.querySelector<HTMLImageElement>('.sa-pic');
    if (!el || el.complete) return;
    const on = () => setR(sceneRect());
    el.addEventListener('load', on);
    return () => el.removeEventListener('load', on);
  }, []);
  return r;
}

/**
 * Hồ đáp lại: mỗi việc xong hôm nay là một đốm ấm trên mặt nước (tối đa 6), gắn theo tranh nên không lệch khi đổi tỉ lệ màn.
 * `pulse`: vừa bấm Xong, vẽ 3 vòng gợn tại đốm `i` rồi đốm mới hiện sau gợn. `khep`: hồ sáng lên một nhịp.
 */
export function Lake({ count, pulse, khep }: { count: number; pulse: { i: number; key: number } | null; khep: boolean }) {
  const r = useSceneRect();
  if (!r) return null;
  const n = Math.min(LAKE_MAX, Math.max(0, count));
  return (
    <div className="hn-lake" data-khep={khep ? '1' : undefined} aria-hidden="true" style={{ left: r.left, top: r.top, width: r.width, height: r.height, ['--rw' as string]: `${Math.round(r.width * 0.16)}px` }}>
      {LAKE_SPOTS.map(([x, y], i) => (
        <i key={i} className={i < n ? 'on' + (pulse && pulse.i === i ? ' new' : '') : ''} style={{ left: `${x * 100}%`, top: `${y * 100}%`, ['--d' as string]: `${-i * 0.9}s` }} />
      ))}
      {pulse && (
        <span key={pulse.key} className="rg" style={{ left: `${LAKE_SPOTS[Math.min(pulse.i, LAKE_MAX - 1)][0] * 100}%`, top: `${LAKE_SPOTS[Math.min(pulse.i, LAKE_MAX - 1)][1] * 100}%` }}>
          <b style={{ ['--k' as string]: 0 }} />
          <b style={{ ['--k' as string]: 1 }} />
          <b style={{ ['--k' as string]: 2 }} />
        </span>
      )}
    </div>
  );
}
