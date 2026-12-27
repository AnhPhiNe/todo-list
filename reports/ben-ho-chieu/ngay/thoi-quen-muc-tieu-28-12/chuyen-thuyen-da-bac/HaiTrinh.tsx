import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useCanhXem } from '../../lib/useCanh';
import './hai-trinh.css';

export interface Ben {
  id: string;
  ten: string;
  xong: boolean;
  /** số việc đã xong trên tổng số việc của chặng */
  lam: number;
  tong: number;
  tre: boolean;
}

/** Đường thuyền đi, theo phần trăm của tranh: từ góc gần bên trái tới bến gỗ trước thủy tạ. */
const di = (t: number): [x: number, y: number, co: number] => [4 + 66 * t, 80 - 30 * t ** 0.85 + 2.4 * Math.sin(t * 9.4), 1 - 0.42 * t];

/**
 * Mục tiêu là một chuyến thuyền tới thủy tạ: mỗi chặng một bến, xong chặng thì đèn ở bến sáng.
 * Bấm một bến để xem việc của chặng đó.
 */
export function HaiTrinh({ ben, chon, onChon, xong, open, children }: { ben: Ben[]; chon: number; onChon: (i: number) => void; xong: boolean; open: boolean; children: ReactNode }) {
  const canh = useCanhXem();
  const cuon = useRef<HTMLDivElement>(null);
  const n = ben.length;
  // thuyền: qua hết các chặng xong liền nhau rồi đi một phần của chặng đang làm
  const dang = ben.findIndex((b) => !b.xong);
  const phan = dang < 0 ? n : dang + (ben[dang]!.tong ? ben[dang]!.lam / ben[dang]!.tong : 0) * 0.8;
  const viTri = (k: number) => (k + 0.62) / (n + 0.12);
  const tt = xong ? 1 : n ? Math.max(0, Math.min(0.97, viTri(phan - 1) + 0.03)) : 0;
  const [bx, by, bc] = di(tt);
  useLayoutEffect(() => {
    const e = cuon.current;
    if (e && open) e.scrollLeft = (bx / 100) * e.scrollWidth - e.clientWidth * 0.4;
  }, [open, bx]);
  const duong = Array.from({ length: 61 }, (_, i) => di(i / 60));
  const ve = (a: number, b: number) => duong.filter((_, i) => i / 60 >= a && i / 60 <= b).map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');
  return (
    <div className="ht" data-c={canh}>
      <div className="htDau">{children}</div>
      <div className="htCuon" ref={cuon}>
        <div className={'htK' + (n > 4 ? ' dong' : '')} style={{ ['--rong' as string]: `${(66 / (n + 0.12)) * 0.94}cqw`, ['--tranh' as string]: `url(/ho/${canh}.webp)` }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={ve(0, 1)} />
            <path className="qua" d={ve(0, tt)} />
          </svg>
          {ben.map((b, i) => {
            const [x, y, c] = di(viTri(i));
            return (
              <button
                key={b.id}
                type="button"
                className={'htB' + (b.xong ? ' xong' : i === dang ? ' dang' : '')}
                style={{ left: `${x}%`, top: `${y}%`, ['--co' as string]: c, zIndex: Math.round(y) } as CSSProperties}
                aria-pressed={i === chon}
                aria-label={`Chặng ${i + 1}: ${b.ten}, ${b.xong ? 'đã xong' : b.tong ? `${b.lam} trên ${b.tong} việc` : 'chưa có việc'}${b.tre ? ', quá hạn' : ''}`}
                onClick={() => onChon(i)}
              >
                <i aria-hidden="true" />
                <span aria-hidden="true">
                  <b>{b.ten}</b>
                  <small className={b.tre ? 'lte' : undefined}>{b.xong ? 'Đã xong' : b.tong ? `${b.lam}/${b.tong} việc` : 'chưa có việc'}</small>
                </span>
              </button>
            );
          })}
          <div className="htT" style={{ left: `${bx}%`, top: `${by}%`, ['--co' as string]: bc, zIndex: Math.round(by) + 1 } as CSSProperties} aria-hidden="true">
            <i />
          </div>
        </div>
      </div>
    </div>
  );
}
