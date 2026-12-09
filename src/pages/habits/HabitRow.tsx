import { memo, useMemo } from 'react';
import { useFreshKeys, useJustChanged } from '../../lib/feedback';
import { mondayOf, streak, weekCount, weekStates, type DayState } from '../../lib/habits';
import { Icon } from '../../components/Icon';
import type { Habit, Label } from '../../store/types';
import { BloomMotes, Check, colorVar, dm, Flame, isMilestoneStreak, LeafSprout, WL } from './parts';

const STATE_TEXT: Record<DayState, string> = {
  done: 'đã làm (bấm để bỏ)',
  rest: 'nghỉ hợp lệ (bấm để tick)',
  miss: 'chưa làm (bấm để tick)',
  future: 'chưa tới',
};
const CLS: Record<DayState, string> = { done: 'd', rest: 'r', miss: 'm', future: 'f' };

interface Props {
  habit: Habit;
  label: Label;
  /** tên mục tiêu thói quen đang giúp đạt (nếu có) */
  goalTitle?: string;
  today: string;
  selected: boolean;
  onSelect: (id: string) => void;
  /** bật hoặc tắt một ngày (hôm nay hoặc đã qua) */
  onToggle: (id: string, date: string) => void;
}

/** Một hàng thói quen: vòng tick Mầm lá → ✓, tên & tiến độ tuần, 7 ô tuần có cầu nối chuỗi, ngọn lửa sống. */
export const HabitRow = memo(function HabitRow({ habit: h, label, goalTitle, today, selected, onSelect, onToggle }: Props) {
  const cells = useMemo(() => weekStates(h, mondayOf(today), today), [h, today]);
  const s = useMemo(() => streak(h, today), [h, today]);
  const on = !!h.log[today];
  const wn = weekCount(h, today);
  const ok = wn >= h.perWeek;

  // giữ trạng thái vừa tưới 700ms để gợn nước (480ms) và 6 cánh lá (660ms) chạy trọn vẹn
  const filled = useFreshKeys(
    cells.filter((c) => c.state === 'done').map((c) => c.date),
    700,
    2,
  );
  const justCheckedToday = on && filled.has(today);
  const celebrate = justCheckedToday && (wn === h.perWeek || isMilestoneStreak(s));
  const flip = useJustChanged(s, 460);
  const wkcPop = useJustChanged(wn, 320);

  const hasMeta = Boolean(h.at || goalTitle);

  return (
    <div
      className={'hr' + (on ? ' done' : '') + (selected ? ' sel' : '')}
      style={colorVar(label.color)}
      data-id={h.id}
      role="group"
      aria-label={`${h.name}, ${label.name}${h.at ? `, ${h.at}` : ''}${goalTitle ? `, giúp đạt ${goalTitle}` : ''}, ${wn} trên ${h.perWeek} lần tuần này`}
      onClick={() => onSelect(h.id)}
    >
      <div className="ck-wrap">
        <button
          type="button"
          className={'ck' + (justCheckedToday ? ' just-checked' : '')}
          aria-pressed={on}
          aria-label={(on ? 'Bỏ đánh dấu ' : 'Đánh dấu đã làm ') + h.name}
          onClick={(e) => {
            e.stopPropagation();
            onToggle(h.id, today);
          }}
        >
          <LeafSprout className="leaf-svg" />
          <Check className="chk-svg" />
        </button>
        {justCheckedToday && <span className="ck-ripple" aria-hidden="true" />}
        {celebrate && <BloomMotes color={label.color} />}
      </div>

      <div style={{ minWidth: 0 }}>
        <div className="nm">
          <button type="button" className="nmb" data-nm={h.id} aria-current={selected ? 'true' : undefined} onClick={() => onSelect(h.id)}>
            {h.name}
          </button>
          <span className={'wkc' + (ok ? ' ok' : '') + (wkcPop ? ' pop' : '')} title={`${wn}/${h.perWeek} lần tuần này`}>
            {wn}/{h.perWeek}
            {ok ? ' ✓' : ''}
          </span>
        </div>
        {hasMeta && (
          <div className="mt" title={label.name}>
            <i aria-hidden="true" />
            {h.at ? <span>{h.at}</span> : null}
            {goalTitle && (
              <span className="hgoal" title={`Giúp đạt mục tiêu: ${goalTitle}`}>
                <Icon name="goal" size={11} />
                <span>{goalTitle}</span>
              </span>
            )}
          </div>
        )}
      </div>

      <div
        className="wk7"
        role="group"
        aria-label={`Tuần này, ${h.name}`}
        onKeyDown={(e) => {
          // một điểm dừng Tab cho cả tuần, mũi tên trái phải đi giữa các ngày
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          const btns = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
          const i = btns.indexOf(document.activeElement as HTMLButtonElement);
          if (i < 0) return;
          e.preventDefault();
          e.stopPropagation();
          btns[Math.max(0, Math.min(btns.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))]?.focus();
        }}
      >
        {cells.map((c, i) => {
          const title = `${WL[i]} ${dm(c.date)}: ${STATE_TEXT[c.state]}`;
          const next = cells[i + 1];
          const isChain = c.state === 'done' && next?.state === 'done';
          const isSoftChain =
            !isChain &&
            Boolean(
              next &&
                ((c.state === 'done' && next.state === 'rest') ||
                  (c.state === 'rest' && next.state === 'done') ||
                  (c.state === 'rest' && next.state === 'rest' && s > 0)),
            );
          const cellCls = 'wk-cell' + (isChain ? ' link-r' : isSoftChain ? ' link-r soft' : '');

          return (
            <div key={c.date} className={cellCls}>
              {c.state === 'future' ? (
                <b className="day-btn f" title={title} />
              ) : (
                <button
                  type="button"
                  className={'day-btn ' + CLS[c.state] + (c.isToday ? ' t' : '') + (filled.has(c.date) ? ' fill' : '')}
                  title={title}
                  aria-label={`${h.name}, ${title}`}
                  aria-pressed={c.state === 'done'}
                  tabIndex={c.isToday ? 0 : -1}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggle(h.id, c.date);
                  }}
                />
              )}
            </div>
          );
        })}
      </div>

      <div className={'sk' + (on ? ' lit' : ' resting') + (flip ? ' pulse' : '')} title="Chuỗi hiện tại">
        <Flame className="flame" dim={s === 0} />
        <span className="sk-num">{s}</span> <small>ngày</small>
      </div>
    </div>
  );
});
