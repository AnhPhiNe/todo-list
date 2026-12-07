import { memo, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Icon } from '../../components/Icon';
import { JOURNEY_WEEKS, journeyGrid, milestones, type MixCell } from '../../lib/habitTrends';
import type { Habit, Label } from '../../store/types';
import { colorVar, dm, WL, WN } from './parts';

interface Props {
  habits: Habit[];
  labelOf: (id: string) => Label;
  today: string;
  /** chọn thói quen (mở chi tiết bên phải) khi bấm một mốc */
  onSelect: (id: string) => void;
}

/** Nhãn tháng phía trên cột: đặt ở tuần chứa ngày 1, bỏ nhãn đầu nếu sát nhãn kế. */
function monthMarks(cols: MixCell[][]): Array<{ col: number; text: string }> {
  const out: Array<{ col: number; text: string }> = [];
  cols.forEach((col, c) => {
    const first = col.find((x) => +x.date.slice(8, 10) === 1);
    if (first) out.push({ col: c, text: `Th${+first.date.slice(5, 7)}` });
  });
  const lead = +cols[0][0].date.slice(5, 7);
  if (!out.length || out[0].col >= 3) out.unshift({ col: 0, text: `Th${lead}` });
  return out;
}

const LV = ['l0', 'l1', 'l2', 'l3'] as const;

/**
 * Thẻ "Hành trình" dưới danh sách: bản đồ ngày gộp mọi thói quen trong 26 tuần
 * và các mốc chuỗi sắp chạm. Mọi số liệu tính từ nhật ký sẵn có.
 */
export const Journey = memo(function Journey({ habits, labelOf, today, onSelect }: Props) {
  const cols = useMemo(() => journeyGrid(habits, today), [habits, today]);
  const ms = useMemo(() => milestones(habits, today), [habits, today]);
  const marks = useMemo(() => monthMarks(cols), [cols]);
  const [tip, setTip] = useState<{ x: number; y: number; cell: MixCell; wd: number } | null>(null);
  // ô đang chỉ vào: rê chuột trong cùng một ô thì không tính lại, không vẽ lại
  const hoverI = useRef(-1);

  const { full, some } = useMemo(() => {
    const flat = cols.flat();
    return { full: flat.filter((c) => c.level === 3).length, some: flat.filter((c) => c.done > 0).length };
  }, [cols]);

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
    const i = el ? +el.dataset.i! : -1;
    if (i === hoverI.current) return;
    hoverI.current = i;
    if (!el) return setTip(null);
    const cell = cols[Math.floor(i / 7)][i % 7];
    if (cell.future) return setTip(null);
    const box = e.currentTarget.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setTip({ x: r.left - box.left + r.width / 2, y: r.top - box.top, cell, wd: i % 7 });
  };

  return (
    <section className="jr" aria-label="Hành trình">
      <div className="jr-hd">
        <h3>Hành trình</h3>
        <span className="jr-sum">
          <b>{full}</b> ngày đủ nhịp · {JOURNEY_WEEKS} tuần
        </span>
        <span className="jr-scale" aria-hidden="true">
          Ít
          {LV.map((l) => (
            <i key={l} className={l} />
          ))}
          Đủ
        </span>
      </div>
      <div className="jr-body">
        <div className="jr-map">
          <div className="jr-months" aria-hidden="true" style={{ gridTemplateColumns: `22px repeat(${cols.length},auto)` }}>
            {marks.map((m) => (
              <span key={m.col} style={{ gridColumn: m.col + 2 }}>
                {m.text}
              </span>
            ))}
          </div>
          <div
            className="jr-grid"
            role="img"
            aria-label={`${JOURNEY_WEEKS} tuần gần nhất: ${some} ngày có làm, ${full} ngày làm đủ mọi thói quen`}
            style={{ gridTemplateColumns: `22px repeat(${cols.length},auto)` }}
            onMouseMove={onMove}
            onMouseLeave={() => {
              hoverI.current = -1;
              setTip(null);
            }}
          >
            <JourneyCells cols={cols} />
            {tip && (
              <div className="jr-tip" style={{ left: tip.x, top: tip.y }} role="presentation">
                <b>{tip.cell.isToday ? 'Hôm nay' : `${WL[tip.wd]} ${dm(tip.cell.date)}`}</b>
                <span>{tip.cell.active ? `${tip.cell.done}/${tip.cell.active} thói quen` : 'Chưa bắt đầu'}</span>
              </div>
            )}
          </div>
        </div>

        <div className="jr-ms">
          <div className="jr-k">Mốc kế tiếp</div>
          {ms.reached.length > 0 && (
            <p className="jr-cheer">
              <Icon name="spark" />
              <span>
                <b>{ms.reached[0].name}</b> vừa chạm {ms.reached[0].days} ngày
              </span>
            </p>
          )}
          {ms.next.length === 0 ? (
            <p className="jr-none">Làm một thói quen hôm nay để bắt đầu chuỗi đầu tiên.</p>
          ) : (
            <ul>
              {ms.next.map((m) => (
                <li key={m.id} style={colorVar(labelOf(m.labelId).color)}>
                  <button type="button" onClick={() => onSelect(m.id)} aria-label={`${m.name}: chuỗi ${m.streak} ngày, còn ${m.left} ngày chạm mốc ${m.target} ngày`}>
                    <span className="jr-ms-top">
                      <em>{m.name}</em>
                      <span className="jr-ms-n">
                        còn <b>{m.left}</b> ngày chạm {m.target}
                      </span>
                    </span>
                    <span className="jr-bar" aria-hidden="true">
                      <i style={{ width: `${Math.max(6, Math.round(m.progress * 100))}%` }} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
});

/** 182 ô của bản đồ: chỉ vẽ lại khi dữ liệu 26 tuần đổi, không vẽ lại mỗi lần rê chuột đổi chú thích. */
const JourneyCells = memo(function JourneyCells({ cols }: { cols: MixCell[][] }) {
  return (
    <>
      {WN.map((w, r) => (
        <span key={w} className="jr-wd" style={{ gridRow: r + 1 }} aria-hidden="true">
          {r % 2 === 0 ? w : ''}
        </span>
      ))}
      {cols.map((col, c) =>
        col.map((cell, r) => (
          <i
            key={cell.date}
            data-i={c * 7 + r}
            style={{ gridColumn: c + 2, gridRow: r + 1 }}
            className={(cell.future ? 'f' : cell.level < 0 ? 'n' : LV[cell.level as 0 | 1 | 2 | 3]) + (cell.isToday ? ' t' : '')}
          />
        )),
      )}
    </>
  );
});
