import { useCoGoc } from '../../lib/coGoc';
import { useLuiRa } from '../../ui/truot';
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../components/Icon';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { longestStreak, matrix12, mondayOf, MATRIX_WEEKS, restLeft, streak, weekCount, weekStates, worstDay } from '../../lib/habits';
import { MILESTONES, nextMilestoneFor } from '../../lib/habitTrends';
import type { Goal, Habit, Label } from '../../store/types';
import { Bar } from './s3';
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
  const rest = useMemo(() => restLeft(h, today), [h, today]);
  const worst = useMemo(() => worstDay(h, today), [h, today]);
  const rows = useMemo(() => matrix12(h, today), [h, today]);
  const week = useMemo(() => weekStates(h, mondayOf(today), today), [h, today]);
  const wn = weekCount(h, today);
  const gridRef = useRef<HTMLDivElement>(null);
  const [tabDate, setTabDate] = useState<string | null>(null);
  const tabStop = tabDate ?? today;
  const mobile = useMedia(MOBILE_Q);
  const [xemO, setXemO] = useState<string | null>(null);

  /** số buổi đã làm mỗi cột (tuần), để biết tuần nào đủ buổi */
  const colCounts = useMemo(() => Array.from({ length: MATRIX_WEEKS }, (_, c) => rows.reduce((a, row) => a + (row[c].state === 'done' ? 1 : 0), 0)), [rows]);
  const fullWeeks = colCounts.filter((n) => n >= h.perWeek).length;
  /** tên tháng trên đầu bảng: đặt ở cột đầu tiên của mỗi tháng (theo ngày thứ Hai của cột) */
  const months = useMemo(() => {
    const out: { c: number; span: number; name: string }[] = [];
    rows[0].forEach((cell, c) => {
      const m = +cell.date.slice(5, 7);
      const last = out[out.length - 1];
      if (last && last.name === `T${m}`) last.span++;
      else out.push({ c, span: 1, name: `T${m}` });
    });
    return out;
  }, [rows]);
  const doneToday = !!h.log[today];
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
  const maxMilestone = MILESTONES[MILESTONES.length - 1];
  const msTitle = ms.reached ? (now > maxMilestone ? `Vượt mốc ${maxMilestone} ngày` : `Vừa chạm mốc ${ms.target} ngày`) : `Mốc ${ms.target} ngày`;
  const info = [`${h.perWeek} buổi/tuần`, h.at ? `nhắc ${h.at}` : '', goal ? goal.title : ''].filter(Boolean);

  /** điện thoại: trang chi tiết trượt ra rồi mới đóng */
  const khung = useRef<HTMLElement>(null);
  const { lui, ra } = useLuiRa(khung, onBack);
  useCoGoc('co-chi-tiet', open && !ra);
  // hỏi lại nằm ngay dưới thanh trên cùng: đang cuộn ở giữa thì đưa về đầu cho thấy
  useEffect(() => {
    if (mobile && confirmDelete) khung.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
  }, [mobile, confirmDelete]);
  /* máy tính: nằm dưới bảng 12 tuần, cột này thấp hơn cột bên phải; điện thoại: nút ở thanh trên cùng, cạnh Sửa */
  const xoa = confirmDelete ? (
    <div className="conf" role="alertdialog" aria-label="Xác nhận xóa thói quen" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onCancelDelete())}>
      Xóa thói quen <b>“{h.name}”</b>? Chuỗi {now} ngày và toàn bộ lịch sử sẽ mất. Bạn vẫn có thể Hoàn tác ngay sau đó.
      <div className="row">
        <button type="button" className="tbtn lte" onClick={onConfirmDelete}>
          Xóa thói quen
        </button>
        <button type="button" className="tbtn" autoFocus onClick={onCancelDelete}>
          Giữ lại
        </button>
      </div>
    </div>
  ) : (
    <button type="button" className="hdDel" onClick={onRequestDelete}>
      Xóa thói quen
    </button>
  );
  return (
    <aside
      ref={khung}
      className={'det' + (open ? ' open' : '')}
      style={{ ['--lc' as string]: label.color }}
      aria-label={`Chi tiết thói quen ${h.name}, ${label.name}, ${h.perWeek} lần mỗi tuần${h.at ? `, ${h.at}` : ''}, chuỗi hiện tại ${now} ngày`}
    >
      <div className="detTop">
        <button type="button" className="back" onClick={lui}>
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
        {mobile && (
          <button type="button" className="tbtn" onClick={confirmDelete ? onCancelDelete : onRequestDelete} aria-expanded={confirmDelete} aria-label={`Xóa thói quen ${h.name}`}>
            <Icon name="trash" />
            Xóa
          </button>
        )}
      </div>
      {mobile && confirmDelete && xoa}
      <h2>{h.name}</h2>
      <p className="dueLn">
        <span className="hdNhan">
          <i className="cd" />
          {label.name}
          {info.length > 0 && <>&nbsp;·&nbsp;</>}
        </span>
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

      {/* đầu khung (21/12): vòng chuỗi ngày tới mốc kế, kỷ lục, và nút chính tích hôm nay */}
      <div className="hdHero">
        <div className={'ring' + (now >= 7 ? ' hotn' : '')} title="Chuỗi hiện tại">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" className="rt" />
            <circle cx="60" cy="60" r="52" className="rv" style={{ strokeDashoffset: 326.7 * (1 - (ms.reached ? 1 : ms.progress)) }} />
          </svg>
          <span className="n">
            <b className="num">{now}</b>
            <small>ngày liền</small>
          </span>
        </div>
        <div className="facts">
          <span className="msLine" aria-label={`${msTitle}${ms.reached ? '' : `, còn ${ms.left} ngày`}`}>
            {ms.reached ? (
              `${msTitle} ✓`
            ) : (
              <>
                Còn <b>{ms.left} ngày</b> tới mốc{'\u00a0'}{ms.target}
              </>
            )}
          </span>
          <span>
            Dài nhất <b>{best} ngày</b>
          </span>
          {h.perWeek !== 7 && (
            <span className="rest">
              {now === 0 ? 'Làm hôm nay để bắt đầu chuỗi mới' : rest > 0 ? `Còn ${rest} ngày nghỉ tuần này` : 'Hết ngày nghỉ tuần này'}
            </span>
          )}
        </div>
        <button type="button" className={'btn hdDone' + (doneToday ? ' on' : '')} aria-pressed={doneToday} onClick={() => onToggleDay(today)}>
          <Icon name="check" />
          {doneToday ? 'Đã xong hôm nay' : 'Xong hôm nay'}
        </button>
      </div>

      <div className="hdCols">
      <div className="hdMain">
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
                className={(c.isToday ? 'today' : '') + (c.state === 'rest' ? ' off' : '') + (done ? ' on' : '') + (off ? ' fut' : '')}
                disabled={off}
                aria-pressed={done}
                aria-label={`${WL[i]} ${dm(c.date)}: ${off ? 'chưa tới' : done ? 'đã làm (chạm để bỏ)' : c.state === 'rest' ? 'nghỉ hợp lệ (chạm để tích)' : 'chưa làm (chạm để tích bù)'}`}
                onClick={() => onToggleDay(c.date)}
              >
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
            <div className="hmMo" aria-hidden="true">
              <span />
              {months.map((m) => (
                <span key={m.c} style={{ gridColumn: `span ${m.span}` }}>
                  {m.span > 1 ? m.name : ''}
                </span>
              ))}
            </div>
            <div className="hm" ref={gridRef} role="group" aria-label="12 tuần gần nhất, chạm một ô để tích bù" onKeyDown={onGridKey}>
              {rows.map((row, r) => (
                <HmRow key={r} r={r} row={row} name={h.name} tabStop={row.some((c) => c.date === tabStop) ? tabStop : ''} onToggleDay={mobile ? setXemO : onToggleDay} onFocusCell={setTabDate} dang={mobile && row.some((c) => c.date === xemO) ? xemO : null} />
              ))}
            </div>
          </div>
        </div>
        {mobile && xemO ? (
          <div className="hmO" role="status">
            <span>
              {WL[(new Date(`${xemO}T00:00`).getDay() + 6) % 7]} {dm(xemO)}, {h.log[xemO] ? 'đã làm' : 'chưa làm'}
            </span>
            <button type="button" className="tbtn acc" onClick={() => onToggleDay(xemO)}>
              {h.log[xemO] ? 'Bỏ đánh dấu' : 'Đánh dấu đã làm'}
            </button>
          </div>
        ) : (
          <p className="hmChi">{mobile ? 'Ô màu là đã làm. Chạm một ô để xem ngày đó.' : 'Ô màu là đã làm. Quên tích thì bấm để bù.'}</p>
        )}
      </div>
      {!mobile && xoa}
      </div>
      <div className="hdSide">
      {worst && (
        <div className="hdTip">
          <span className="ic" aria-hidden="true">
            <Icon name="bell" />
          </span>
          <span className="tx">
            <b>Hay lỡ {WL[worst.weekday]}</b>
            <small>
              {worst.misses}/{worst.weeks} tuần gần đây
            </small>
          </span>
          <button type="button" className="tbtn acc" onClick={() => onReminder(worst.weekday)} aria-label={`Đặt nhắc ${WL[worst.weekday]} trên Lịch`} title="Đặt nhắc trên Lịch">
            Nhắc {WN[worst.weekday]}
          </button>
        </div>
      )}
        {!mobile && (
          <div className="sec">
            <div className="eyebrow">Hay làm vào thứ mấy</div>
            <div className="wd">
            {byDay.map((d, i) => (
                <div key={d.name} className={'wdR' + (d.pc < 40 || worst?.weekday === i ? ' lo' : '')}>
                <span>{d.name}</span>
                <Bar pct={d.pc} />
                <b className="num">
                  {d.k}/{d.n}
                </b>
              </div>
              ))}
            </div>
          </div>
        )}
        {!mobile && (
          <div className="sec">
            <div className="eyebrow">Mốc chuỗi ngày</div>
            <ol className="hdMoc" aria-label="Các mốc chuỗi ngày">
              {MILESTONES.slice(0, 5).map((m) => (
                <li key={m} className={best >= m ? 'dat' : m === ms.target ? 'toi' : undefined} aria-label={`${m} ngày, ${best >= m ? 'đã đạt' : 'chưa đạt'}`}>
                  <i aria-hidden="true">{best >= m && <Icon name="check" />}</i>
                  <span className="num">{m}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
      </div>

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
  dang,
}: {
  r: number;
  row: ReturnType<typeof matrix12>[number];
  name: string;
  tabStop: string;
  onToggleDay: (date: string) => void;
  onFocusCell: (date: string) => void;
  /** ô đang xem (điện thoại: chạm là xem, không đổi dữ liệu ngay) */
  dang: string | null;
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
            className={'hc' + (done ? ' on' : '') + (cell.isToday ? ' now' : '') + (cell.date === dang ? ' dang' : '')}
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
