import { memo, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../components/Icon';
import { longestStreak, matrix12, mondayOf, MATRIX_WEEKS, rate30, restLeft, streak, weekCount, weekStates, worstDay } from '../../lib/habits';
import { MILESTONES, nextMilestoneFor } from '../../lib/habitTrends';
import type { Goal, Habit, Label } from '../../store/types';
import { Bar, Fold } from './s3';
import { dm, WL, WN } from './parts';

interface Props {
  habit: Habit;
  label: Label;
  goal?: Goal | null;
  today: string;
  /** điện thoại: chi tiết phủ kín màn khi đã chọn một thói quen */
  open: boolean;
  confirmDelete: boolean;
  onBack: () => void;
  onEdit: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onToggleDay: (date: string) => void;
  onReminder: (weekday: number) => void;
  onOpenGoal?: (goalId: string) => void;
}

/** Chi tiết một thói quen: một dòng thông tin, 3 số, mốc chuỗi, tuần này (chạm để tích bù), heatmap 12 tuần, hay lỡ, mục "Thêm". */
export const HabitDetail = memo(function HabitDetail({ habit: h, label, goal, today, open, confirmDelete, onBack, onEdit, onRequestDelete, onCancelDelete, onConfirmDelete, onToggleDay, onReminder, onOpenGoal }: Props) {
  const now = useMemo(() => streak(h, today), [h, today]);
  const best = useMemo(() => longestStreak(h, today), [h, today]);
  const rate = useMemo(() => rate30(h, today), [h, today]);
  const rest = useMemo(() => restLeft(h, today), [h, today]);
  const worst = useMemo(() => worstDay(h, today), [h, today]);
  const rows = useMemo(() => matrix12(h, today), [h, today]);
  const week = useMemo(() => weekStates(h, mondayOf(today), today), [h, today]);
  const wn = weekCount(h, today);
  const [more, setMore] = useState(confirmDelete);
  const gridRef = useRef<HTMLDivElement>(null);
  const [tabDate, setTabDate] = useState<string | null>(null);
  const tabStop = tabDate ?? today;

  /** số buổi đã làm mỗi cột (tuần), để biết tuần nào đủ buổi */
  const colCounts = useMemo(() => Array.from({ length: MATRIX_WEEKS }, (_, c) => rows.reduce((a, row) => a + (row[c].state === 'done' ? 1 : 0), 0)), [rows]);
  const fullWeeks = colCounts.filter((n) => n >= h.perWeek).length;
  const byDay = useMemo(
    () =>
      rows.map((row, r) => {
        const n = row.filter((c) => c.state !== 'future').length;
        const k = row.filter((c) => c.state === 'done').length;
        return { name: WN[r], k, n, pc: n ? Math.round((k / n) * 100) : 0 };
      }),
    [rows],
  );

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

  const ms = nextMilestoneFor(now);
  const msPct = ms.reached ? 100 : now === 0 ? 0 : Math.max(8, Math.round(ms.progress * 100));
  const maxMilestone = MILESTONES[MILESTONES.length - 1];
  const msTitle = ms.reached ? (now > maxMilestone ? `Vượt mốc ${maxMilestone} ngày` : `Vừa chạm mốc ${ms.target} ngày`) : `Mốc ${ms.target} ngày`;
  const info = [`${h.perWeek} buổi/tuần`, h.at ? `nhắc ${h.at}` : '', goal ? goal.title : ''].filter(Boolean);

  return (
    <aside
      className={'det' + (open ? ' open' : '')}
      style={{ ['--lc' as string]: label.color }}
      aria-label={`Chi tiết thói quen ${h.name}, ${label.name}, ${h.perWeek} lần mỗi tuần${h.at ? `, ${h.at}` : ''}, chuỗi hiện tại ${now} ngày`}
    >
      <div className="detTop">
        <button type="button" className="back" onClick={onBack}>
          <Icon name="chevL" />
          Thói quen
        </button>
        <span className="grow">
          <i className="cd" />
          <span>{label.name}</span>
        </span>
        <button type="button" className="tbtn" onClick={onEdit} aria-label={`Sửa thói quen ${h.name}`}>
          <Icon name="pen" />
          Sửa
        </button>
      </div>
      <h2>{h.name}</h2>
      <p className="dueLn">
        {info.map((t, i) => (
          <span key={i}>
            {i > 0 && ' · '}
            {goal && onOpenGoal && i === info.length - 1 && t === goal.title ? (
              <button type="button" className="glink" aria-label={`Mở mục tiêu ${goal.title}`} onClick={() => onOpenGoal(goal.id)}>
                {t}
              </button>
            ) : (
              t
            )}
          </span>
        ))}
      </p>

      <div className="stats">
        <div className={now >= 7 ? 'hotn' : ''} title="Chuỗi hiện tại">
          <b>
            {now}
            <small>ngày</small>
          </b>
          <span>liền, đang giữ</span>
        </div>
        <div title="Chuỗi dài nhất">
          <b>
            {best}
            <small>ngày</small>
          </b>
          <span>dài nhất</span>
        </div>
        <div title="Tỉ lệ 30 ngày qua">
          <b>
            {rate}
            <small>%</small>
          </b>
          <span>30 ngày</span>
        </div>
      </div>

      <div className="ms" aria-label="Mốc kế tiếp">
        <div className="top">
          <span>{msTitle}</span>
          <span>{ms.reached ? 'Đạt mốc ✓' : `còn ${ms.left} ngày`}</span>
        </div>
        <Bar pct={msPct} label="Tiến độ tới mốc kế tiếp" color="var(--peach)" />
      </div>
      {h.perWeek !== 7 && (
        <p className="note">
          {now === 0 ? (
            'Làm hôm nay để bắt đầu một chuỗi mới.'
          ) : rest > 0 ? (
            <>
              Còn <b>{rest} ngày nghỉ</b> tuần này mà không mất chuỗi.
            </>
          ) : (
            'Đã dùng hết ngày nghỉ tuần này, lỡ thêm một ngày là đứt chuỗi.'
          )}
        </p>
      )}

      <div className="sec">
        <div className="eyebrow">
          Tuần này
          <em className="num">
            {wn}/{h.perWeek} buổi
          </em>
        </div>
        <div className="week" role="group" aria-label="Tuần này, chạm một ngày để tích bù">
          {week.map((c, i) => {
            const done = c.state === 'done';
            const off = c.state === 'future';
            return (
              <button
                key={c.date}
                type="button"
                className={(c.isToday ? 'today' : '') + (c.state === 'rest' ? ' off' : '')}
                disabled={off}
                aria-pressed={done}
                aria-label={`${WL[i]} ${dm(c.date)}: ${off ? 'chưa tới' : done ? 'đã làm (chạm để bỏ)' : c.state === 'rest' ? 'nghỉ hợp lệ (chạm để tích)' : 'chưa làm (chạm để tích bù)'}`}
                onClick={() => onToggleDay(c.date)}
              >
                <span className={'tk' + (done ? ' on' : '')} style={{ opacity: off ? 0.4 : 1 }}>
                  <i />
                  <Icon name="check" />
                </span>
                {WN[i]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="sec">
        <div className="eyebrow">
          12 tuần gần nhất
          <em className="num">{fullWeeks}/12 tuần đủ buổi</em>
        </div>
        <div className="hmBox">
          <div className="hmL2">
            <div className="hm" ref={gridRef} role="group" aria-label="12 tuần gần nhất, chạm một ô để tích bù" onKeyDown={onGridKey}>
              {rows.map((row, r) => (
                <HmRow key={r} r={r} row={row} name={h.name} tabStop={row.some((c) => c.date === tabStop) ? tabStop : ''} onToggleDay={onToggleDay} onFocusCell={setTabDate} />
              ))}
            </div>
            <div className="hmCap">
              <span>12 tuần trước</span>
              <span>Mỗi ô là một ngày</span>
              <span>tuần này</span>
            </div>
          </div>
          <div className="wd">
            <div className="wdT">Theo thứ trong tuần</div>
            {byDay.map((d) => (
              <div key={d.name} className={'wdR' + (d.pc < 40 ? ' lo' : '')}>
                <span>{d.name}</span>
                <Bar pct={d.pc} />
                <b className="num">
                  {d.k}/{d.n}
                </b>
              </div>
            ))}
          </div>
        </div>
      </div>

      {worst && (
        <div className="sec">
          <div className="tipRow">
            <span className="tx">
              Hay lỡ {WL[worst.weekday]}
              <small>
                {worst.misses}/{worst.weeks} tuần gần đây
              </small>
            </span>
            <button type="button" className="tbtn acc" onClick={() => onReminder(worst.weekday)} aria-label={`Đặt nhắc ${WL[worst.weekday]} trên Lịch`} title="Đặt nhắc trên Lịch">
              <Icon name="bell" />
              Đặt nhắc
            </button>
          </div>
        </div>
      )}

      <Fold title="Thêm" summary="Xóa thói quen" open={more} onToggle={() => setMore((v) => !v)}>
        {confirmDelete ? (
          <div className="conf" role="alertdialog" aria-label="Xác nhận xóa thói quen" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onCancelDelete())}>
            Xóa thói quen <b>“{h.name}”</b>? Chuỗi {now} ngày và toàn bộ lịch sử sẽ mất. Bạn vẫn có thể Hoàn tác ngay sau đó.
            <div className="row">
              <button type="button" className="tbtn lte" onClick={onConfirmDelete}>
                Xóa thói quen
              </button>
              <button type="button" className="tbtn" onClick={onCancelDelete}>
                Giữ lại
              </button>
            </div>
          </div>
        ) : (
          <ul className="tlist">
            <li>
              <button type="button" className="trow lte" style={{ minHeight: 48, color: 'var(--late)' }} onClick={onRequestDelete}>
                <span className="tx">Xóa thói quen</span>
              </button>
            </li>
          </ul>
        )}
      </Fold>
    </aside>
  );
});

const HmRow = memo(function HmRow({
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
      <span className="hmL">{r % 2 === 0 ? WN[r] : ''}</span>
      {row.map((cell, c) => {
        if (cell.state === 'future') return <i key={cell.date} className="fut" />;
        const done = cell.state === 'done';
        const title = `${WN[r]} ${dm(cell.date)} · ${done ? 'đã làm (chạm để bỏ)' : 'chưa làm (chạm để tích bù)'}`;
        return (
          <button
            key={cell.date}
            type="button"
            data-r={r}
            data-c={c}
            className={'hc' + (done ? ' on' : '') + (cell.isToday ? ' now' : '')}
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
