import { useEffect, useRef } from 'react';
import { hoBus } from '../../components/ho/feed';
import { fmtClock } from '../../lib/time';
import type { Task } from '../../store/types';

/**
 * Nút trong suốt đặt đúng lên từng chiếc thuyền, chiếc đèn (bộ vẽ hồ báo vị trí mỗi khung hình, ghi thẳng vào style).
 * Chạm một chiếc là đưa việc đó lên khối chính. Rê chuột hoặc Tab tới thì hiện giờ và tên việc.
 * Chưa có hồ động (máy không vẽ được) thì các nút nằm ẩn, danh sách "x/y việc" vẫn đủ dùng.
 */
export function HoHits({ tasks, sel, off, onPick, onMore }: { tasks: Task[]; sel: string | null; off: boolean; onPick: (id: string) => void; onMore: () => void }) {
  const els = useRef(new Map<string, HTMLButtonElement>());
  const moreRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (off) return;
    hoBus.onFrame = (hits, more) => {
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
    <div className="hn-hits">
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
            onClick={() => onPick(t.id)}
          >
            <span aria-hidden="true">
              {t.start !== undefined && <b>{fmtClock(t.start)}</b>}
              {t.title}
            </span>
          </button>
        ))}
      <button type="button" ref={moreRef} className="hn-hon" style={{ visibility: 'hidden' }} onClick={onMore} />
    </div>
  );
}
