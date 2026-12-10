import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { TimeInput } from '../components/DateTimeFields';
import { EmptyState } from '../components/EmptyState';
import { useFreshKeys } from '../lib/feedback';
import {
  goalOfHabit,
  longestStreak,
  matrix12,
  MATRIX_WEEKS,
  mondayOf,
  periodOf,
  rate30,
  restLeft,
  restPerWeek,
  streak,
  weekCount,
  weekProgress,
  weekStates,
  type DayState,
  type Period,
} from '../lib/habits';
import { MILESTONES, nextMilestoneFor } from '../lib/habitTrends';
import { useHint } from '../lib/hint';
import { fmtClock, parseClockLoose, WEEKDAY_SHORT, weekday } from '../lib/time';
import { useClock } from '../lib/useClock';
import { BloomMotes, Check, dm, isMilestoneStreak, LeafSprout, WN } from '../pages/habits/parts';
import { addHabit, addReminderBlock, removeHabit, toggleHabitDay } from '../store/habits';
import { useStore } from '../store/store';
import type { Label } from '../store/types';
import { BottomSheet } from './BottomSheet';
import { MobileHabitEditSheet } from './MobileHabitEditSheet';
import { MIcon } from './MobileIcons';
import './goals-habits-m.css';

const HABIT_PERS = [1, 2, 3, 4, 5, 6, 7];

const PERIODS: Array<{ key: Period; title: string; icon: 'sun' | 'moon' | 'clock' }> = [
  { key: 'sang', title: 'Buổi sáng', icon: 'sun' },
  { key: 'chieu', title: 'Chiều & Tối', icon: 'moon' },
  { key: 'khong', title: 'Không có giờ nhắc', icon: 'clock' },
];

const DAY_CLS: Record<DayState, string> = { done: 'd', rest: 'r', miss: 'm', future: 'f' };
const DAY_TXT: Record<DayState, string> = {
  done: 'đã làm',
  rest: 'nghỉ hợp lệ',
  miss: 'chưa làm',
  future: 'chưa tới',
};

export function MobileHabits() {
  const navigate = useNavigate();
  const { today } = useClock();
  const data = useStore((s) => s.data);

  const [filter, setFilter] = useState<string>('all');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [wkStuck, setWkStuck] = useState(false);
  const newHabitInput = useRef<HTMLInputElement>(null);
  const newAtRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wkCardRef = useRef<HTMLDivElement>(null);
  const [newName, setNewName] = useState('');
  const [newPerWeek, setNewPerWeek] = useState(5);
  const [newAt, setNewAt] = useState('08:00');
  const [newAtKey, setNewAtKey] = useState(0);
  const [newLabelId, setNewLabelId] = useState(data.labels[0]?.id ?? 'canhan');
  const [newGoalId, setNewGoalId] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);
  const hint = useHint('m-habits-matrix');

  const labelsById = useMemo(() => new Map(data.labels.map((l) => [l.id, l])), [data.labels]);
  const usedLabels = useMemo(() => {
    const out: Label[] = [];
    for (const h of data.habits) {
      const l = labelsById.get(h.labelId);
      if (l && !out.includes(l)) out.push(l);
    }
    return out;
  }, [data.habits, labelsById]);
  const activeFilter = filter !== 'all' && usedLabels.some((l) => l.id === filter) ? filter : 'all';
  const visHabits = useMemo(
    () => (activeFilter === 'all' ? data.habits : data.habits.filter((h) => h.labelId === activeFilter)),
    [data.habits, activeFilter],
  );
  const periodGroups = useMemo(
    () =>
      PERIODS.map((p) => ({
        ...p,
        items: visHabits.filter((h) => periodOf(h.at) === p.key).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')),
      })).filter((g) => g.items.length > 0),
    [visHabits],
  );
  const showGroupHeaders = visHabits.length >= 6 && periodGroups.length > 1;

  const syncWkStuck = useCallback(() => {
    const box = scrollRef.current;
    const card = wkCardRef.current;
    if (!box || !card) return;
    const next = box.scrollTop > 0 && card.getBoundingClientRect().bottom <= box.getBoundingClientRect().top + 1;
    setWkStuck((prev) => (prev === next ? prev : next));
  }, []);

  useEffect(() => {
    syncWkStuck();
  }, [syncWkStuck, activeFilter, visHabits.length]);

  const goalChoices = useMemo(() => data.goals.filter((g) => !g.done), [data.goals]);
  const mon = mondayOf(today);
  const wp = weekProgress(data.habits, today);
  const doneToday = data.habits.filter((h) => h.log[today]).length;
  const detailHabit = data.habits.find((h) => h.id === detailId) ?? null;
  const editHabit = data.habits.find((h) => h.id === editId) ?? null;

  const closeDetail = () => {
    setDetailId(null);
    setConfirmDel(false);
  };

  // giữ trạng thái vừa tưới 700ms để gợn nước và 6 cánh lá chạy trọn vẹn
  const filled = useFreshKeys(
    data.habits.flatMap((h) =>
      weekStates(h, mon, today)
        .filter((c) => c.state === 'done')
        .map((c) => h.id + '|' + c.date),
    ),
    700,
    2,
  );
  const flipped = useFreshKeys(
    data.habits.map((h) => h.id + '|' + streak(h, today)),
    460,
    2,
  );

  const openNewSheet = () => {
    setFormErr(null);
    if (activeFilter !== 'all') setNewLabelId(activeFilter);
    setNewOpen(true);
  };

  const submitNew = () => {
    let finalAt = newAt;
    if (newAtRef.current && newAtRef.current.type === 'text') {
      const raw = newAtRef.current.value.trim();
      if (!raw) finalAt = '';
      else {
        const parsed = parseClockLoose(raw);
        finalAt = parsed !== null ? fmtClock(parsed) : raw;
      }
    }
    const res = addHabit({
      name: newName,
      perWeek: newPerWeek,
      at: finalAt,
      labelId: newLabelId,
      ...(goalChoices.length ? { goalId: newGoalId || null } : {}),
    });
    if (!res.ok) {
      setFormErr(res.error);
      return;
    }
    setFormErr(null);
    setNewName('');
    setNewGoalId('');
    setNewOpen(false);
  };

  const newRest = restPerWeek(newPerWeek);

  return (
    <>
      <header className="m-topbar">
        <h1 className="m-topbar-title">
          Thói quen <span className="m-topbar-sub m-num">{doneToday}/{data.habits.length} hôm nay</span>
        </h1>
        <button type="button" className="m-btn m-btn--primary" data-tour="habit-add" onClick={openNewSheet}>
          <MIcon name="plus" size={14} /> Thói quen
        </button>
      </header>

      <div className="m-scroll-area m-hscroll m-no-sb" ref={scrollRef} onScroll={syncWkStuck}>
        {data.habits.length === 0 ? (
          <div className="m-card">
            <EmptyState
              art="habit"
              title="Chưa có thói quen nào"
              description="Gieo một thói quen nhỏ rồi tick mỗi ngày để lên chuỗi."
              action={
                <button type="button" className="m-btn m-btn--primary" onClick={openNewSheet}>
                  <MIcon name="plus" size={14} /> Tạo thói quen
                </button>
              }
            />
          </div>
        ) : (
          <>
            {usedLabels.length > 1 && (
              <div className="m-hfilts m-no-sb" role="group" aria-label="Lọc theo nhãn">
                <button type="button" className={activeFilter === 'all' ? 'on' : ''} aria-pressed={activeFilter === 'all'} onClick={() => setFilter('all')}>
                  Tất cả
                </button>
                {usedLabels.map((l) => (
                  <button key={l.id} type="button" className={activeFilter === l.id ? 'on' : ''} aria-pressed={activeFilter === l.id} onClick={() => setFilter(l.id)}>
                    <i style={{ background: l.color }} aria-hidden="true" />
                    {l.name}
                  </button>
                ))}
              </div>
            )}

            <div ref={wkCardRef} className="m-card m-hweek-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                <span className="m-num" style={{ fontWeight: 700 }}>
                  Tuần này · {wp.got}/{wp.total} buổi
                </span>
                <span className="m-num" style={{ color: 'rgba(255,255,255,0.78)' }}>
                  {wp.daysLeft ? `còn ${wp.daysLeft} ngày` : 'hôm nay chốt tuần'}
                </span>
              </div>
              <div style={{ height: 7, borderRadius: 999, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    borderRadius: 999,
                    background: 'linear-gradient(90deg, #7CE3B0, #FFD27A)',
                    width: `${Math.min(100, wp.pct)}%`,
                    transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              </div>
            </div>

            <div className={`m-hwk-sticky${wkStuck ? ' stuck' : ''}`} aria-hidden="true">
              {WEEKDAY_SHORT.map((w, idx) => (
                <span key={w} className={idx === weekday(today) ? 'on' : undefined}>
                  {w}
                </span>
              ))}
            </div>

            {(showGroupHeaders ? periodGroups : [{ key: 'all' as const, title: '', icon: 'sun' as const, items: visHabits }]).map((grp) => (
              <div key={grp.key} className="m-hgrp">
                {showGroupHeaders && (
                  <div className="m-hgrp-hd">
                    <MIcon name={grp.icon} size={13} />
                    <span>{grp.title}</span>
                    <small className="m-num">
                      {grp.items.filter((x) => x.log[today]).length}/{grp.items.length}
                    </small>
                  </div>
                )}
                {grp.items.map((h) => {
                  const lb = labelsById.get(h.labelId);
                  const col = lb?.color ?? '#7CE3B0';
                  const cells = weekStates(h, mon, today);
                  const curStreak = streak(h, today);
                  const checkedToday = Boolean(h.log[today]);
                  const wn = weekCount(h, today);
                  const hitW = wn >= h.perWeek;
                  const goal = goalOfHabit(h, data.goals);
                  const justToday = checkedToday && filled.has(h.id + '|' + today);
                  const celebrate = justToday && (wn === h.perWeek || isMilestoneStreak(curStreak));
                  const pulsing = flipped.has(h.id + '|' + curStreak);

                  return (
                    <div key={h.id} className="m-card m-hcard" style={{ '--c': col } as CSSProperties}>
                      <div className="m-hcard-top">
                        <div className="m-hck-wrap">
                          <button
                            type="button"
                            className={'m-hck' + (checkedToday ? ' done' : '') + (justToday ? ' just-checked' : '')}
                            aria-pressed={checkedToday}
                            aria-label={(checkedToday ? 'Bỏ đánh dấu ' : 'Đánh dấu ') + h.name + ' hôm nay'}
                            onClick={() => toggleHabitDay(h.id, today, today)}
                          >
                            <LeafSprout className="leaf-svg" />
                            <Check className="chk-svg" />
                          </button>
                          {justToday && <span className="m-hck-ripple" aria-hidden="true" />}
                          {celebrate && <BloomMotes color={col} className="m-hck-mote" />}
                        </div>

                        <button
                          type="button"
                          className="m-hcard-info"
                          onClick={() => setDetailId(h.id)}
                          aria-label={`${h.name}, ${lb?.name ?? 'Cá nhân'}${h.at ? `, ${h.at}` : ''}${goal ? `, giúp đạt ${goal.title}` : ''}, xem 12 tuần`}
                        >
                          <div className="m-hcard-nm">
                            <span className={'m-trunc' + (checkedToday ? ' done' : '')}>{h.name}</span>
                            <span className={'m-hwkc m-num' + (hitW ? ' ok' : '')}>
                              {wn}/{h.perWeek}
                              {hitW ? ' ✓' : ''}
                            </span>
                          </div>
                          <div className="m-hcard-meta" aria-hidden="true">
                            <i style={{ background: col }} />
                            <span className="m-hcard-at">{h.at ? h.at : (lb?.name ?? 'Cá nhân')}</span>
                            {goal && (
                              <span className="m-habit-goal">
                                <MIcon name="goal" size={11} />
                                <span>{goal.title}</span>
                              </span>
                            )}
                            <span className="m-hcard-chev">›</span>
                          </div>
                        </button>

                        <div className={'m-hsk m-num' + (checkedToday ? ' lit' : ' resting') + (pulsing ? ' pulse' : '')}>
                          <span className="m-hsk-fl" aria-hidden="true">
                            <MIcon name="flame" size={15} />
                          </span>
                          <span className="m-hsk-n">{curStreak}</span>
                        </div>
                      </div>

                      <div className="m-hdays">
                        {cells.map((c, idx) => {
                          const done = c.state === 'done';
                          const future = c.state === 'future';
                          const filling = filled.has(h.id + '|' + c.date);
                          const next = cells[idx + 1];
                          const isChain = c.state === 'done' && next?.state === 'done';
                          const isSoftChain =
                            !isChain &&
                            Boolean(
                              next &&
                                ((c.state === 'done' && next.state === 'rest') ||
                                  (c.state === 'rest' && next.state === 'done') ||
                                  (c.state === 'rest' && next.state === 'rest' && curStreak > 0)),
                            );
                          return (
                            <div key={c.date} className={'m-hcell' + (isChain ? ' link-r' : isSoftChain ? ' link-r soft' : '')}>
                              <button
                                type="button"
                                disabled={future}
                                className={'m-hday ' + DAY_CLS[c.state] + (c.isToday ? ' t' : '') + (filling ? ' fill' : '')}
                                aria-label={`${h.name} ${WEEKDAY_SHORT[idx]}, ${DAY_TXT[c.state]}`}
                                aria-pressed={future ? undefined : done}
                                onClick={() => toggleHabitDay(h.id, c.date, today)}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </>
        )}
      </div>

      {/* 12-Week Detail Sheet */}
      <BottomSheet open={Boolean(detailHabit)} onClose={closeDetail} label={detailHabit?.name ?? 'Chi tiết thói quen'}>
        {detailHabit &&
          (() => {
            const lb = labelsById.get(detailHabit.labelId);
            const col = lb?.color ?? '#7CE3B0';
            const mat = matrix12(detailHabit, today);
            const cur = streak(detailHabit, today);
            const best = longestStreak(detailHabit, today);
            const r30 = rate30(detailHabit, today);
            const rLeft = restLeft(detailHabit, today);
            const linkedGoal = goalOfHabit(detailHabit, data.goals);
            const ms = nextMilestoneFor(cur);
            const msPct = ms.reached ? 100 : cur === 0 ? 0 : Math.max(8, Math.round(ms.progress * 100));
            const maxMilestone = MILESTONES[MILESTONES.length - 1];
            const msTitle = ms.reached
              ? cur > maxMilestone
                ? `Vượt mốc ${maxMilestone} ngày`
                : `Vừa chạm mốc ${ms.target} ngày`
              : `Mốc ${ms.target} ngày`;

            return (
              <div className="m-sheet-body" style={{ '--c': col } as CSSProperties}>
                <div className="m-sheet-head">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="m-sheet-kicker">
                      {lb?.name ?? 'Cá nhân'}
                      {detailHabit.at ? ` · ${detailHabit.at}` : ''} · {detailHabit.perWeek}/tuần
                    </div>
                    <h3 style={{ fontSize: 19, marginTop: 4 }}>{detailHabit.name}</h3>
                    {linkedGoal && (
                      <button
                        type="button"
                        className="m-hdetail-goal"
                        onClick={() => {
                          closeDetail();
                          navigate(`/muc-tieu?g=${encodeURIComponent(linkedGoal.id)}`);
                        }}
                      >
                        <MIcon name="goal" size={12} />
                        <span>{linkedGoal.title}</span>
                        <span aria-hidden="true">→</span>
                      </button>
                    )}
                  </div>
                  <button type="button" className="m-icon-btn" onClick={closeDetail} aria-label="Đóng">
                    <MIcon name="x" size={17} />
                  </button>
                </div>

                <div className="m-card m-hstats-card">
                  <div className="m-hstats-row">
                    <div>
                      <b className="m-num" style={{ color: '#FFD9A8' }}>
                        {cur} ngày
                      </b>
                      <span>Đang giữ</span>
                    </div>
                    <div>
                      <b className="m-num">{best} ngày</b>
                      <span>Dài nhất</span>
                    </div>
                    <div>
                      <b className="m-num" style={{ color: r30 >= 70 ? '#9BF0C6' : undefined }}>
                        {r30}%
                      </b>
                      <span>30 ngày</span>
                    </div>
                  </div>

                  <div className={'m-hms-next' + (ms.reached ? ' hit' : '')} aria-label="Mốc kế tiếp">
                    <div className="m-hms-top m-num">
                      <span>{msTitle}</span>
                      <b>{ms.reached ? 'Đạt mốc ✓' : `còn ${ms.left} ngày`}</b>
                    </div>
                    <div className="m-hms-bar" role="progressbar" aria-label="Tiến độ tới mốc kế tiếp" aria-valuemin={0} aria-valuemax={100} aria-valuenow={msPct}>
                      <i style={{ width: `${msPct}%` }} />
                    </div>
                  </div>

                  {detailHabit.perWeek !== 7 && (
                    <div className="m-hrest-note">
                      {cur === 0
                        ? 'Làm hôm nay để bắt đầu một chuỗi mới.'
                        : rLeft > 0
                          ? `Còn ${rLeft} ngày nghỉ tuần này mà không mất chuỗi.`
                          : 'Đã dùng hết ngày nghỉ tuần này.'}
                    </div>
                  )}
                </div>

                <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ fontWeight: 700, color: 'rgba(255,255,255,0.82)' }}>12 tuần gần nhất</span>
                    {hint.open && <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.72)' }}>Chạm ô để tick bù</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.68)', padding: '2px 0' }}>
                      <span>T2</span>
                      <span>T5</span>
                      <span>CN</span>
                    </div>
                    <div style={{ flex: 1, display: 'grid', gridTemplateRows: 'repeat(7, 18px)', gridTemplateColumns: `repeat(${MATRIX_WEEKS}, 1fr)`, gap: 4 }}>
                      {mat.map((row, ri) =>
                        row.map((cell, ci) => {
                          const done = cell.state === 'done';
                          const future = cell.state === 'future';
                          return (
                            <button
                              key={`${ri}-${ci}`}
                              type="button"
                              disabled={future}
                              aria-pressed={future ? undefined : done}
                              aria-label={`${detailHabit.name}, ${WN[ri]} ${dm(cell.date)} · ${future ? 'chưa tới' : done ? 'đã làm' : 'chưa làm'}`}
                              onClick={() => toggleHabitDay(detailHabit.id, cell.date, today)}
                              style={{
                                width: '100%',
                                height: 18,
                                borderRadius: 4,
                                background: done ? col : future ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.1)',
                                boxShadow: cell.isToday ? 'inset 0 0 0 1.5px #fff' : undefined,
                              }}
                            />
                          );
                        }),
                      )}
                    </div>
                  </div>
                </div>

                {confirmDel ? (
                  <div className="m-confirm" role="alertdialog" aria-label="Xác nhận xóa thói quen">
                    <p>
                      Xóa thói quen “{detailHabit.name}”? Chuỗi {cur} ngày và toàn bộ lịch sử sẽ mất, cùng các khối nhắc chưa làm trên Lịch. Bạn có thể Hoàn tác ngay sau đó.
                    </p>
                    <div className="m-edit-actions">
                      <button type="button" className="m-btn" onClick={() => setConfirmDel(false)}>
                        Giữ lại
                      </button>
                      <button
                        type="button"
                        className="m-btn m-btn--coral"
                        onClick={() => {
                          removeHabit(detailHabit.id);
                          closeDetail();
                        }}
                      >
                        Xóa thói quen
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="m-btn m-btn--primary"
                      onClick={() => {
                        addReminderBlock(detailHabit.id, weekday(today), today);
                        closeDetail();
                      }}
                    >
                      <MIcon name="spark" size={14} /> Đặt nhắc vào Lịch
                    </button>
                    <div className="m-edit-actions">
                      <button
                        type="button"
                        className="m-btn"
                        onClick={() => {
                          setEditId(detailHabit.id);
                          closeDetail();
                        }}
                      >
                        Sửa
                      </button>
                      <button type="button" className="m-btn m-btn--coral" onClick={() => setConfirmDel(true)}>
                        Xóa
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })()}
      </BottomSheet>

      {editHabit && <MobileHabitEditSheet key={editHabit.id} habit={editHabit} labels={data.labels} goals={data.goals} onClose={() => setEditId(null)} />}

      {/* New Habit Sheet */}
      <BottomSheet open={newOpen} onClose={() => setNewOpen(false)} label="Thêm thói quen mới" initialFocus={newHabitInput}>
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <h3>Thêm thói quen mới</h3>
            <button type="button" className="m-icon-btn" onClick={() => setNewOpen(false)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>

          <label className="m-edit-label">
            Tên thói quen
            <input
              ref={newHabitInput}
              className="m-input"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (formErr) setFormErr(null);
              }}
              placeholder="vd: Uống đủ 2 lít nước"
              aria-label="Tên thói quen"
            />
          </label>

          <div>
            <div className="m-edit-label" style={{ marginBottom: 6 }}>
              Số buổi mỗi tuần
            </div>
            <div className="m-ghab-per" role="group" aria-label="Số buổi mỗi tuần">
              {HABIT_PERS.map((n) => (
                <button key={n} type="button" aria-pressed={n === newPerWeek} className={`m-btn m-num${n === newPerWeek ? ' m-btn--primary' : ''}`} onClick={() => setNewPerWeek(n)}>
                  {n}
                </button>
              ))}
            </div>
            <div className="m-hnote">{newRest === 0 ? 'Mỗi ngày, không có ngày nghỉ.' : `Được nghỉ ${newRest} ngày mỗi tuần mà không mất chuỗi.`}</div>
          </div>

          <div className="m-edit-label">
            <label htmlFor="m-new-at">Giờ nhắc (tùy chọn)</label>
            <div className="m-htime-wrap">
              <TimeInput
                key={newAtKey}
                ref={newAtRef}
                id="m-new-at"
                className="m-input m-num"
                value={newAt}
                placeholder="Không nhắc"
                onChange={(v) => {
                  setNewAt(v);
                  if (formErr) setFormErr(null);
                }}
                aria-label="Giờ nhắc"
              />
              {newAt && (
                <button
                  type="button"
                  className="m-htime-clr"
                  aria-label="Xóa giờ nhắc"
                  onClick={() => {
                    setNewAt('');
                    setNewAtKey((k) => k + 1);
                  }}
                >
                  <MIcon name="x" size={14} />
                </button>
              )}
            </div>
          </div>

          <div>
            <div className="m-edit-label" style={{ marginBottom: 6 }}>
              Nhãn
            </div>
            <div className="m-edit-labels" role="group" aria-label="Nhãn">
              {data.labels.map((l) => (
                <button key={l.id} type="button" aria-pressed={newLabelId === l.id} className={`m-btn${newLabelId === l.id ? ' m-btn--primary' : ''}`} onClick={() => setNewLabelId(l.id)}>
                  <i style={{ background: l.color }} aria-hidden="true" /> {l.name}
                </button>
              ))}
            </div>
          </div>

          {goalChoices.length > 0 && (
            <div className="m-edit-label">
              <label htmlFor="m-new-goal">Giúp đạt mục tiêu</label>
              <span className={'m-hselect-wrap' + (newGoalId ? ' has-val' : '')}>
                <span className="m-hselect-txt" aria-hidden="true">
                  {goalChoices.find((g) => g.id === newGoalId)?.title ?? 'Không gắn'}
                </span>
                <span className="m-hselect-ic" aria-hidden="true">
                  <MIcon name="chevD" size={15} />
                </span>
                <select id="m-new-goal" className="m-hselect-native" value={newGoalId} onChange={(e) => setNewGoalId(e.target.value)}>
                  <option value="">Không gắn</option>
                  {goalChoices.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </span>
            </div>
          )}

          {formErr && (
            <div className="m-edit-hint" role="alert">
              {formErr}
            </div>
          )}

          <div className="m-edit-actions">
            <button type="button" className="m-btn" onClick={() => setNewOpen(false)}>
              Hủy
            </button>
            <button type="button" className="m-btn m-btn--primary" onClick={submitNew}>
              Lưu
            </button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
}
