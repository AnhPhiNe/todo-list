import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../components/Icon';
import { longestStreak, matrix12, MATRIX_WEEKS, rate30, restLeft, streak, worstDay } from '../../lib/habits';
import type { Habit, Label } from '../../store/types';
import { colorVar, dm, WL, WN } from './parts';

interface Props {
  habit: Habit;
  label: Label;
  today: string;
  onEdit: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onDelete: () => void;
  onToggleDay: (date: string) => void;
  onReminder: (weekday: number) => void;
}

/** Cột bên phải: số liệu, ngày nghỉ còn lại, bảng 12 tuần (bấm ô để tick bù), gợi ý ngày hay lỡ, sửa và xóa. */
export function HabitDetail({ habit: h, label, today, onEdit, onDelete, onToggleDay, onReminder }: Props) {
  const stats = useMemo(
    () => ({ now: streak(h, today), best: longestStreak(h, today), rate: rate30(h, today), rest: restLeft(h, today), worst: worstDay(h, today) }),
    [h, today],
  );
  const rows = useMemo(() => matrix12(h, today), [h, today]);
  const gridRef = useRef<HTMLDivElement>(null);
  // ô giữ tab (chỉ một ô trong cả bảng nằm trong thứ tự Tab, các ô khác dùng phím mũi tên)
  const [tabDate, setTabDate] = useState<string | null>(null);
  const tabStop = tabDate ?? today;

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-r]');
    if (!t) return;
    let r = +(t.dataset.r ?? 0);
    let c = +(t.dataset.c ?? 0);
    const dr = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const dc = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dr && !dc) return;
    e.preventDefault();
    // đi tiếp theo hướng bấm cho tới ô tick được (bỏ qua ô chưa tới)
    for (let i = 0; i < 12; i++) {
      r += dr;
      c += dc;
      if (r < 0 || r > 6 || c < 0 || c >= MATRIX_WEEKS) return;
      const next = gridRef.current?.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`);
      if (next) {
        next.focus();
        return;
      }
    }
  };

  const { now, best, rate, rest, worst } = stats;
  return (
    <aside className="dt" aria-label={`Chi tiết thói quen ${h.name}, ${label.name}, ${h.perWeek} lần mỗi tuần${h.at ? `, ${h.at}` : ''}, chuỗi hiện tại ${now} ngày`}>
      <div>
        <h2>{h.name}</h2>
      </div>
      <div className="st3">
        <div>
          <b>{best} ngày</b>
          <span>dài nhất</span>
        </div>
        <div>
          <b className={rate >= 70 ? 'hi' : undefined}>{rate}%</b>
          <span>30 ngày qua</span>
        </div>
      </div>
      {h.perWeek !== 7 && (
        <div className="rest">
          {now === 0 ? (
            'Làm hôm nay để bắt đầu một chuỗi mới.'
          ) : rest > 0 ? (
            <>
              Còn <b>{rest} ngày nghỉ</b> tuần này mà không mất chuỗi.
            </>
          ) : (
            'Đã dùng hết ngày nghỉ tuần này, lỡ thêm một ngày là đứt chuỗi.'
          )}
        </div>
      )}
      <div className="hmbox" style={colorVar(label.color)}>
        <div className="hm-top">
          <div className="k">12 tuần gần nhất</div>
        </div>
        <div className="hm" ref={gridRef} role="group" aria-label="12 tuần gần nhất, bấm một ô để tick bù" onKeyDown={onGridKey}>
          {rows.map((row, r) => (
            <HmRow key={r} r={r} row={row} name={h.name} tabStop={tabStop} onToggleDay={onToggleDay} onFocusCell={setTabDate} />
          ))}
        </div>
      </div>
      {worst && (
        <div className="tip2">
          <Icon name="spark" />
          <div>
            Hay lỡ <b>{WL[worst.weekday]}</b> ({worst.misses}/{worst.weeks} tuần)
            <br />
            <button className="b sm w" type="button" onClick={() => onReminder(worst.weekday)}>
              Đặt nhắc trên Lịch
            </button>
          </div>
        </div>
      )}
      <div className="dt-acts">
        <button className="b sm" type="button" data-hpop-opener onClick={onEdit}>
          Sửa
        </button>
        <button className="b sm" type="button" style={{ color: '#FFB4A4' }} onClick={onDelete}>
          Xóa
        </button>
      </div>
    </aside>
  );
}

function HmRow({
  r,
  row,
  name,
  tabStop,
  onToggleDay,
  onFocusCell,
}: {
  r: number;
  row: ReturnType<typeof matrix12>[number];
  name: string;
  tabStop: string;
  onToggleDay: (date: string) => void;
  onFocusCell: (date: string) => void;
}) {
  return (
    <>
      <span>{r % 2 === 0 ? WN[r] : ''}</span>
      {row.map((cell, c) => {
        if (cell.state === 'future') return <i key={cell.date} className="f" />;
        const done = cell.state === 'done';
        const title = `${WN[r]} ${dm(cell.date)} · ${done ? 'đã làm (bấm để bỏ)' : 'chưa làm (bấm để tick bù)'}`;
        return (
          <button
            key={cell.date}
            type="button"
            data-r={r}
            data-c={c}
            className={(done ? 'd' : '') + (cell.isToday ? ' t' : '')}
            title={title}
            aria-label={`${name}, ${title}`}
            aria-pressed={done}
            tabIndex={cell.date === tabStop ? 0 : -1}
            onFocus={() => onFocusCell(cell.date)}
            onClick={() => onToggleDay(cell.date)}
          />
        );
      })}
    </>
  );
}
