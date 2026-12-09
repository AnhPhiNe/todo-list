import { memo, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../components/Icon';
import { longestStreak, matrix12, MATRIX_WEEKS, rate30, restLeft, streak, worstDay } from '../../lib/habits';
import { MILESTONES, nextMilestoneFor } from '../../lib/habitTrends';
import type { Goal, Habit, Label } from '../../store/types';
import { colorVar, dm, Flame, WL, WN } from './parts';

interface Props {
  habit: Habit;
  label: Label;
  goal?: Goal | null;
  today: string;
  confirmDelete: boolean;
  onEdit: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onToggleDay: (date: string) => void;
  onReminder: (weekday: number) => void;
  onOpenGoal?: (goalId: string) => void;
}

/** Cột chi tiết bên phải: 1 lớp kính phẳng chia bằng đường kẻ mảnh — thông tin, 3 chỉ số, Mốc kế tiếp, 12 tuần, gợi ý đặt nhắc. */
export const HabitDetail = memo(function HabitDetail({
  habit: h,
  label,
  goal,
  today,
  confirmDelete,
  onEdit,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onToggleDay,
  onReminder,
  onOpenGoal,
}: Props) {
  const stats = useMemo(
    () => ({ now: streak(h, today), best: longestStreak(h, today), rate: rate30(h, today), rest: restLeft(h, today), worst: worstDay(h, today) }),
    [h, today],
  );
  const rows = useMemo(() => matrix12(h, today), [h, today]);
  /** độ đậm theo tuần: tuần đạt đủ số buổi đậm nhất, tuần đạt được nửa vừa, còn lại nhạt (0..2) */
  const levels = useMemo(() => {
    const per = Math.max(1, Math.min(7, h.perWeek));
    return Array.from({ length: MATRIX_WEEKS }, (_, c) => {
      const n = rows.reduce((a, row) => a + (row[c].state === 'done' ? 1 : 0), 0);
      return n >= per ? 2 : n * 2 >= per ? 1 : 0;
    });
  }, [rows, h.perWeek]);
  const gridRef = useRef<HTMLDivElement>(null);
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
  const ms = nextMilestoneFor(now);
  const msPct = ms.reached ? 100 : now === 0 ? 0 : Math.max(8, Math.round(ms.progress * 100));
  const maxMilestone = MILESTONES[MILESTONES.length - 1];
  const msTitle = ms.reached
    ? now > maxMilestone
      ? `Vượt mốc ${maxMilestone} ngày`
      : `Vừa chạm mốc ${ms.target} ngày`
    : `Mốc ${ms.target} ngày`;

  return (
    <aside
      className="dt"
      style={colorVar(label.color)}
      aria-label={`Chi tiết thói quen ${h.name}, ${label.name}, ${h.perWeek} lần mỗi tuần${h.at ? `, ${h.at}` : ''}, chuỗi hiện tại ${now} ngày`}
    >
      <div className="dt-sec">
        <div className="dt-hd">
          <div className="dt-ttl">
            <h2>{h.name}</h2>
            <div className="sub">
              <i aria-hidden="true" />
              <span>{label.name}</span>
              {h.at ? <span>· {h.at}</span> : null}
              <span>· {h.perWeek}/tuần</span>
            </div>
            {goal && onOpenGoal && (
              <button type="button" className="dt-goal-link" onClick={() => onOpenGoal(goal.id)} aria-label={`Mở mục tiêu ${goal.title}`}>
                <Icon name="goal" size={12} />
                <span>{goal.title}</span>
                <Icon name="arrow" size={11} />
              </button>
            )}
          </div>
          <div className="dt-tools">
            <button className="ib" type="button" onClick={onEdit} aria-label={`Sửa thói quen ${h.name}`} title="Sửa">
              <Icon name="pen" />
            </button>
            <button
              className={'ib del' + (confirmDelete ? ' on' : '')}
              type="button"
              aria-expanded={confirmDelete}
              onClick={confirmDelete ? onCancelDelete : onRequestDelete}
              aria-label={`Xóa thói quen ${h.name}`}
              title="Xóa"
            >
              <Icon name="trash" />
            </button>
          </div>
        </div>

        {confirmDelete && (
          <div
            className="del-confirm"
            role="alertdialog"
            aria-label="Xác nhận xóa thói quen"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                onCancelDelete();
              }
            }}
          >
            <p>
              Xóa thói quen <b>“{h.name}”</b>? Chuỗi {now} ngày và toàn bộ lịch sử sẽ mất. Bạn vẫn có thể Hoàn tác ngay sau đó.
            </p>
            <div className="del-confirm-row">
              <button type="button" className="keep" onClick={onCancelDelete}>
                Giữ lại
              </button>
              <button type="button" className="go" onClick={onConfirmDelete}>
                Xóa thói quen
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="dt-sec">
        <div className="st3">
          <div className={'now' + (now >= 7 ? ' hot' : '')} title="Chuỗi hiện tại">
            <b>
              <Flame dim={now === 0} />
              {now}
            </b>
            <span>đang giữ</span>
          </div>
          <div title="Chuỗi dài nhất">
            <b>{best}</b>
            <span>dài nhất</span>
          </div>
          <div title="Tỉ lệ 30 ngày qua">
            <b className={rate >= 70 ? 'hi' : undefined}>{rate}%</b>
            <span>30 ngày</span>
          </div>
        </div>

        <div className={'ms-next' + (ms.reached ? ' hit' : '')} aria-label="Mốc kế tiếp">
          <div className="ms-next-top">
            <span>{msTitle}</span>
            <b>{ms.reached ? 'Đạt mốc ✓' : `còn ${ms.left} ngày`}</b>
          </div>
          <div className="ms-bar" role="progressbar" aria-label="Tiến độ tới mốc kế tiếp" aria-valuemin={0} aria-valuemax={100} aria-valuenow={msPct}>
            <i style={{ width: `${msPct}%` }} />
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
      </div>

      <div className="dt-sec">
        <div className="hm-top">
          <div className="k">12 tuần gần nhất</div>
          <div className="hm-scale" aria-hidden="true" title="Tuần đạt đủ số buổi thì ô đậm hơn">
            <i />
            <i className="d l0" />
            <i className="d l1" />
            <i className="d l2" />
          </div>
        </div>
        <div className="hm" ref={gridRef} role="group" aria-label="12 tuần gần nhất, bấm một ô để tick bù" onKeyDown={onGridKey}>
          {rows.map((row, r) => (
            <HmRow key={r} r={r} row={row} levels={levels} name={h.name} tabStop={row.some((c) => c.date === tabStop) ? tabStop : ''} onToggleDay={onToggleDay} onFocusCell={setTabDate} />
          ))}
        </div>
      </div>

      {worst && (
        <div className="dt-sec">
          <div className="tip2">
            <div className="tip2-tx">
              <strong>Hay lỡ {WL[worst.weekday]}</strong>
              <small>
                {worst.misses}/{worst.weeks} tuần gần đây
              </small>
            </div>
            <button className="tip2-b" type="button" onClick={() => onReminder(worst.weekday)} aria-label={`Đặt nhắc ${WL[worst.weekday]} trên Lịch`} title="Đặt nhắc trên Lịch">
              <Icon name="bell" />
              Đặt nhắc
            </button>
          </div>
        </div>
      )}
    </aside>
  );
});

const HmRow = memo(function HmRow({
  r,
  row,
  levels,
  name,
  tabStop,
  onToggleDay,
  onFocusCell,
}: {
  r: number;
  row: ReturnType<typeof matrix12>[number];
  levels: number[];
  name: string;
  tabStop: string;
  onToggleDay: (date: string) => void;
  onFocusCell: (date: string) => void;
}) {
  return (
    <>
      <span>{WN[r]}</span>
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
            className={(done ? `d l${levels[c]}` : '') + (cell.isToday ? ' t' : '')}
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
});
