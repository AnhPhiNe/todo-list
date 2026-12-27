import { useCoGoc } from '../../lib/coGoc';
import { useLuiRa } from '../../ui/truot';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { longestStreak, matrix12, mondayOf, MATRIX_WEEKS, restLeft, streak, weekStates, worstDay } from '../../lib/habits';
import { MILESTONES, nextMilestoneFor } from '../../lib/habitTrends';
import type { Goal, Habit, Label } from '../../store/types';
import { CanhDao } from './CanhDao';
import './canh-dao.css';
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
  /** tuần đang xem trên cành, 11 là tuần này */
  const [tuan, setTuan] = useState(MATRIX_WEEKS - 1);
  const nay = tuan === MATRIX_WEEKS - 1;
  const week = useMemo(() => weekStates(h, mondayOf(rows[0]![tuan]!.date), today), [h, rows, tuan, today]);
  const wn = week.filter((c) => c.state === 'done').length;
  const mobile = useMedia(MOBILE_Q);
  const fullWeeks = useMemo(() => Array.from({ length: MATRIX_WEEKS }, (_, c) => rows.filter((row) => row[c]!.state === 'done').length).filter((n) => n >= h.perWeek).length, [rows, h.perWeek]);
  const doneToday = !!h.log[today];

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
  ) : null;
  return (
    <aside
      ref={khung}
      className={'det tq' + (open ? ' open' : '')}
      style={{ ['--lc' as string]: label.color }}
      aria-label={`Chi tiết thói quen ${h.name}, ${label.name}, ${h.perWeek} lần mỗi tuần${h.at ? `, ${h.at}` : ''}, chuỗi hiện tại ${now} ngày`}
    >
      <CanhDao rows={rows} chon={tuan} onChon={setTuan} perWeek={h.perWeek} open={open}>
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
        <button type="button" className="tbtn" onClick={confirmDelete ? onCancelDelete : onRequestDelete} aria-expanded={confirmDelete} aria-label={`Xóa thói quen ${h.name}`}>
            <Icon name="trash" />
            Xóa
          </button>
      </div>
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

      </CanhDao>
      {confirmDelete && xoa}

      <div className="tqNay">
        <div className="tqChuoi">
          <b className="num">{now}</b>
          <span>
            <em>ngày liền</em>
            <span aria-label={`${msTitle}${ms.reached ? '' : `, còn ${ms.left} ngày`}`}>{ms.reached ? msTitle : `Còn ${ms.left} ngày tới mốc ${ms.target}`}</span>
          </span>
        </div>
        <button type="button" className={'btn hdDone' + (doneToday ? ' on' : '')} aria-pressed={doneToday} onClick={() => onToggleDay(today)}>
          <Icon name="check" />
          {doneToday ? 'Đã xong hôm nay' : 'Xong hôm nay'}
        </button>
      </div>

      <div className="tqTuan">
        <p className="tqDau">
          <b>{nay ? 'Tuần này' : `Tuần ${dm(week[0]!.date)} đến ${dm(week[6]!.date)}`}</b>
          <span className="num">
            {wn}/{h.perWeek} buổi
          </span>
          {!nay && (
            <button type="button" className="tbtn" onClick={() => setTuan(MATRIX_WEEKS - 1)}>
              Về tuần này
            </button>
          )}
        </p>
        <div className="tqBay" role="group" aria-label={nay ? 'Tuần này, chạm một ngày để tích bù' : 'Tuần đã chọn, chạm một ngày để tích bù'}>
          {week.map((c, i) => {
            const done = c.state === 'done';
            const off = c.state === 'future';
            return (
              <button
                key={c.date}
                type="button"
                className={(c.isToday ? 'today' : '') + (off ? ' fut' : '')}
                disabled={off}
                aria-pressed={done}
                aria-label={`${WL[i]} ${dm(c.date)}: ${off ? 'chưa tới' : done ? 'đã làm (chạm để bỏ)' : c.state === 'rest' ? 'nghỉ hợp lệ (chạm để tích)' : 'chưa làm (chạm để tích bù)'}`}
                onClick={() => onToggleDay(c.date)}
              >
                <i aria-hidden="true" className={done ? 'no' : 'nu'} style={{ ['--k' as string]: (i * 3 + tuan) % 4 }} />
                {WN[i]}
              </button>
            );
          })}
        </div>
        <p className="tqChi">Quên tích thì chạm vào ngày đó để bù. Chạm một nhánh trên cành để xem tuần cũ.</p>
      </div>

      <div className="tqMoc">
        <p className="tqDau">
          <b>Mốc chuỗi ngày</b>
          <span>
            Dài nhất {best} ngày, {fullWeeks}/12 tuần đủ buổi
          </span>
        </p>
        <ol aria-label="Các mốc chuỗi ngày">
          {MILESTONES.slice(0, 5).map((m) => (
            <li key={m} className={best >= m ? 'dat' : m === ms.target ? 'toi' : undefined} aria-label={`${m} ngày, ${best >= m ? 'đã đạt' : 'chưa đạt'}`}>
              <img src={best >= m ? '/ho/khep-dem.webp' : '/ho/khep-tat.webp'} alt="" />
              <span className="num">{m} ngày</span>
            </li>
          ))}
        </ol>
      </div>

      {(worst || h.perWeek !== 7) && (
        <div className="tqLo">
          <p>
            {worst ? (
              <>
                <b>Bạn hay lỡ {WL[worst.weekday]}</b>, {worst.misses} trong {worst.weeks} tuần gần đây.
              </>
            ) : now === 0 ? (
              'Làm hôm nay để bắt đầu chuỗi mới.'
            ) : rest > 0 ? (
              `Tuần này còn được nghỉ ${rest} ngày mà không mất chuỗi.`
            ) : (
              'Tuần này đã hết ngày nghỉ.'
            )}
          </p>
          {worst && (
            <button type="button" className="tbtn acc" onClick={() => onReminder(worst.weekday)} aria-label={`Đặt nhắc ${WL[worst.weekday]} trên Lịch`} title="Đặt nhắc trên Lịch">
              <Icon name="bell" />
              Nhắc tôi {WL[worst.weekday]}
            </button>
          )}
        </div>
      )}
    </aside>
  );
});
