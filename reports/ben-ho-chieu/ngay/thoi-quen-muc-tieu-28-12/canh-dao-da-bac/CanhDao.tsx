import { memo, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { useCanhXem } from '../../lib/useCanh';
import type { MatrixCell } from '../../lib/habits';
import DAO from './dao.json';
import { dm } from './parts';

/**
 * Cành đào 12 tuần: mỗi nhánh một tuần, mỗi ngày làm được nở một bông, ngày chưa làm là nụ.
 * Bấm một nhánh thì dải bảy ngày bên dưới đổi sang tuần đó.
 */
export const CanhDao = memo(function CanhDao({ rows, chon, onChon, perWeek, open, children }: { rows: MatrixCell[][]; chon: number; onChon: (tuan: number) => void; perWeek: number; open: boolean; children: React.ReactNode }) {
  const canh = useCanhXem();
  const cuon = useRef<HTMLDivElement>(null);
  // điện thoại: cành dài hơn màn, mở ra là thấy các tuần gần nhất
  useLayoutEffect(() => {
    const e = cuon.current;
    if (e) e.scrollLeft = e.scrollWidth;
  }, [open]);
  let thang = '';
  return (
    <div className="dao" data-c={canh} style={{ ['--tranh' as string]: `url(/ho/${canh}.webp)` }}>
      <div className="daoDau">{children}</div>
      <div className="daoCuon" ref={cuon}>
        <div className="daoK">
          <div className="daoA">
          <img src="/dao/canh.webp" alt="" draggable={false} />
          {DAO.nhanh.map((n, c) =>
            n.hoa.map(([x, y], r) => {
              const o = rows[r]?.[c];
              if (!o || (o.state === 'future' && !o.isToday)) return null;
              const no = o.state === 'done';
              return (
                <i
                  key={`${c}-${r}`}
                  className={(no ? 'no' : 'nu') + (o.isToday ? ' nay' : '')}
                  style={{ left: `${x! * 100}%`, top: `${y! * 100}%`, ['--k' as string]: (r * 3 + c) % 4, ['--x' as string]: `${((r * 53 + c * 97) % 70) - 35}deg`, ['--tre' as string]: `${c * 45 + r * 22}ms` } as CSSProperties}
                />
              );
            }),
          )}
          </div>
          {DAO.nhanh.map((n, c) => {
            const lam = rows.filter((row) => row[c]?.state === 'done').length;
            const t = `Tháng ${+rows[0]![c]!.date.slice(5, 7)}`;
            const dau = t !== thang;
            thang = t;
            return (
              <button
                key={c}
                type="button"
                className={'daoT' + (n.len ? ' len' : '')}
                style={{ left: `${((n.goc[0]! + n.ngon[0]!) / 2) * 100}%` }}
                aria-pressed={c === chon}
                aria-label={`Tuần ${dm(rows[0]![c]!.date)} đến ${dm(rows[6]![c]!.date)}, làm ${lam} trên ${perWeek} buổi`}
                onClick={() => onChon(c)}
              >
                <span aria-hidden="true">
                  {c === chon ? `${lam}/${perWeek} buổi` : ''}
                </span>
                {dau && <em aria-hidden="true">{t}</em>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
