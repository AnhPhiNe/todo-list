import { useRef, useState, type CSSProperties } from 'react';
import { useFreshKeys } from '../lib/feedback';
import { useHint } from '../lib/hint';
import { goalOfHabit, MATRIX_WEEKS, longestStreak, matrix12, mondayOf, rate30, streak, weekProgress, weekStates } from '../lib/habits';
import { WEEKDAY_SHORT, weekday } from '../lib/time';
import { useClock } from '../lib/useClock';
import { addHabit, addReminderBlock, removeHabit, toggleHabitDay } from '../store/habits';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { EmptyState } from '../components/EmptyState';
import { MIcon } from './MobileIcons';
import { MobileHabitEditSheet } from './MobileHabitEditSheet';
import { TimeInput } from '../components/DateTimeFields';

const HABIT_PERS = [1, 2, 3, 4, 5, 6, 7];
import './goals-habits-m.css';

export function MobileHabits() {
  const { today } = useClock();
  const data = useStore((s) => s.data);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const newHabitInput = useRef<HTMLInputElement>(null);
  const [newName, setNewName] = useState('');
  const [newPerWeek, setNewPerWeek] = useState(5);
  const [newAt, setNewAt] = useState('08:00');
  const [newLabelId, setNewLabelId] = useState(data.labels[0]?.id ?? 'canhan');
  const [formErr, setFormErr] = useState<string | null>(null);
  const hint = useHint('m-habits-matrix');

  const labelsById = new Map(data.labels.map((l) => [l.id, l]));
  const mon = mondayOf(today);
  const wp = weekProgress(data.habits, today);
  const doneToday = data.habits.filter((h) => h.log[today]).length;
  const detailHabit = data.habits.find((h) => h.id === detailId) ?? null;
  const editHabit = data.habits.find((h) => h.id === editId) ?? null;
  const closeDetail = () => {
    setDetailId(null);
    setConfirmDel(false);
  };
  // ô tuần vừa tưới đổ màu từ dưới lên 240ms; số chuỗi lật khi đổi
  const filled = useFreshKeys(data.habits.flatMap((h) => weekStates(h, mon, today).filter((c) => c.state === 'done').map((c) => h.id + '|' + c.date)), 450, 2);
  const flipped = useFreshKeys(data.habits.map((h) => h.id + '|' + streak(h, today)), 400, 2);

  const submitNew = () => {
    const res = addHabit({ name: newName, perWeek: newPerWeek, at: newAt, labelId: newLabelId });
    if (!res.ok) {
      setFormErr(res.error);
      return;
    }
    setFormErr(null);
    setNewName('');
    setNewOpen(false);
  };

  return (
    <>
      <header className="m-topbar">
        <h1 className="m-topbar-title">
          Thói quen <span className="m-topbar-sub m-num">{doneToday}/{data.habits.length} hôm nay</span>
        </h1>
        <button type="button" className="m-btn m-btn--primary" data-tour="habit-add" onClick={() => setNewOpen(true)}>
          <MIcon name="plus" size={14} /> Thói quen
        </button>
      </header>

      <div className="m-scroll-area m-no-sb">
        <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span className="m-num" style={{ fontWeight: 700 }}>Tuần này · {wp.got}/{wp.total}</span>
            <span className="m-num" style={{ color: 'rgba(255,255,255,0.8)' }}>{wp.daysLeft ? `còn ${wp.daysLeft} ngày` : 'hôm nay chốt tuần'}</span>
          </div>
          <div style={{ height: 8, borderRadius: 999, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
            <div style={{ height: '100%', borderRadius: 999, background: 'linear-gradient(90deg, #7CE3B0, #FFD27A)', width: `${Math.min(100, wp.pct)}%` }} />
          </div>
          {/* tên thứ chỉ ghi một lần ở đây; ô tuần của từng thói quen bên dưới thẳng cột với hàng này */}
          <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, textAlign: 'center', fontSize: 11.5, fontWeight: 700, color: 'rgba(255,255,255,0.8)' }}>
            {WEEKDAY_SHORT.map((w, idx) => (
              <span key={w} style={{ color: idx === weekday(today) ? '#FFD27A' : undefined }}>{w}</span>
            ))}
          </div>
        </div>

        {data.habits.length === 0 ? (
          <div className="m-card">
            <EmptyState art="habit" title="Chưa có thói quen nào" description="Bấm “+ Thói quen” để bắt đầu một thói quen nhỏ hằng ngày." />
          </div>
        ) : (
          data.habits.map((h) => {
            const lb = labelsById.get(h.labelId);
            const col = lb?.color ?? '#7CE3B0';
            const cells = weekStates(h, mon, today);
            const curStreak = streak(h, today);
            const checkedToday = Boolean(h.log[today]);
            const goal = goalOfHabit(h, data.goals);
            return (
              <div key={h.id} className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <button
                    type="button"
                    aria-label={`Đánh dấu ${h.name} hôm nay`}
                    onClick={() => toggleHabitDay(h.id, today, today)}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 999,
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: checkedToday ? '2px solid transparent' : '2px solid rgba(255,255,255,0.38)',
                      background: checkedToday ? col : 'transparent',
                      color: checkedToday ? '#13221A' : 'transparent',
                      boxShadow: checkedToday ? 'inset 0 1px 0 rgba(255,255,255,0.35)' : undefined,
                    }}
                  >
                    <MIcon name="check" size={18} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDetailId(h.id)}
                    aria-label={`${h.name}, ${lb?.name ?? 'Cá nhân'}${h.at ? `, ${h.at}` : ''}${goal ? `, giúp đạt ${goal.title}` : ''}, xem 12 tuần`}
                    style={{ flex: 1, minWidth: 0, minHeight: 44, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'left' }}
                  >
                    <div className="m-trunc" style={{ fontSize: 15.5, fontWeight: 700 }}>{h.name}</div>
                    <div aria-hidden="true" title={lb?.name ?? 'Cá nhân'} style={{ display: 'flex', alignItems: 'center', minWidth: 0, fontSize: 12, color: 'rgba(255,255,255,0.78)', marginTop: 2 }}>
                      <i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 999, background: col, marginRight: 6, flexShrink: 0 }} />
                      {h.at ? <span className="m-num">{h.at}&nbsp;</span> : null}
                      {goal && (
                        <span className="m-habit-goal" style={{ marginLeft: h.at ? 2 : 0, marginRight: 6 }}>
                          <MIcon name="goal" size={11} />
                          <span>{goal.title}</span>
                        </span>
                      )}
                      <span style={{ color: 'rgba(255,255,255,0.9)', flexShrink: 0 }}>›</span>
                    </div>
                  </button>

                  <div className="m-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 14, fontWeight: 800, flexShrink: 0 }}>
                    <MIcon name="flame" size={15} />
                    <span className={flipped.has(h.id + '|' + curStreak) ? 'm-flip' : undefined}>{curStreak}</span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
                  {cells.map((c, idx) => {
                    const done = c.state === 'done';
                    const future = c.state === 'future';
                    const filling = filled.has(h.id + '|' + c.date);
                    return (
                      <button
                        key={c.date}
                        type="button"
                        disabled={future}
                        className={filling ? 'm-fillup' : undefined}
                        aria-label={`${h.name} ${WEEKDAY_SHORT[idx]}`}
                        onClick={() => toggleHabitDay(h.id, c.date, today)}
                        style={{
                          height: 40,
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: done && !filling ? col : future ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.1)',
                          color: done ? '#13221A' : future ? 'rgba(255,255,255,0.5)' : '#fff',
                          border: !done && c.isToday ? '2px solid #fff' : future ? '1px dashed rgba(255,255,255,0.16)' : 'none',
                          transition: 'transform 0.35s var(--spring), background-color 0.2s',
                          ...({ '--c': col } as CSSProperties),
                        }}
                      >
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 12-Week Detail Sheet */}
      <BottomSheet open={Boolean(detailHabit)} onClose={closeDetail} label={detailHabit?.name ?? 'Chi tiết thói quen'}>
        {detailHabit && (() => {
          const lb = labelsById.get(detailHabit.labelId);
          const col = lb?.color ?? '#7CE3B0';
          const mat = matrix12(detailHabit, today);
          return (
            <div className="m-sheet-body">
              <div className="m-sheet-head">
                <div>
                  <div className="m-sheet-kicker">
                    {lb?.name ?? 'Cá nhân'}
                    {detailHabit.at ? ` · ${detailHabit.at}` : ''} · {detailHabit.perWeek}/tuần
                    {goalOfHabit(detailHabit, data.goals) ? ` · Giúp đạt “${goalOfHabit(detailHabit, data.goals)?.title}”` : ''}
                  </div>
                  <h3 style={{ fontSize: 19, marginTop: 4 }}>{detailHabit.name}</h3>
                </div>
                <button type="button" className="m-icon-btn" onClick={closeDetail} aria-label="Đóng"><MIcon name="x" size={17} /></button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, textAlign: 'center' }}>
                <div className="m-card" style={{ padding: 10 }}><b className="m-num" style={{ fontSize: 17, display: 'block' }}>{streak(detailHabit, today)} ngày</b><span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.75)' }}>Hiện tại</span></div>
                <div className="m-card" style={{ padding: 10 }}><b className="m-num" style={{ fontSize: 17, display: 'block' }}>{longestStreak(detailHabit, today)} ngày</b><span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.75)' }}>Dài nhất</span></div>
                <div className="m-card" style={{ padding: 10 }}><b className="m-num" style={{ fontSize: 17, display: 'block' }}>{rate30(detailHabit, today)}%</b><span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.75)' }}>30 ngày qua</span></div>
              </div>

              <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ fontWeight: 700, color: 'rgba(255,255,255,0.8)' }}>12 tuần gần nhất</span>
                  {hint.open && <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.75)' }}>Chạm ô để đánh dấu</span>}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, color: 'rgba(255,255,255,0.7)', padding: '2px 0' }}>
                    <span>T2</span><span>T5</span><span>CN</span>
                  </div>
                  <div style={{ flex: 1, display: 'grid', gridTemplateRows: 'repeat(7, 18px)', gridTemplateColumns: `repeat(${MATRIX_WEEKS}, 1fr)`, gap: 4 }}>
                    {mat.map((row, ri) =>
                      row.map((cell, ci) => (
                        <button
                          key={`${ri}-${ci}`}
                          type="button"
                          disabled={cell.state === 'future'}
                          aria-label={cell.date}
                          onClick={() => toggleHabitDay(detailHabit.id, cell.date, today)}
                          style={{
                            width: '100%',
                            height: 18,
                            borderRadius: 4,
                            background: cell.state === 'done' ? col : cell.state === 'future' ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.1)',
                            boxShadow: cell.isToday ? 'inset 0 0 0 1.5px #fff' : undefined,
                          }}
                        />
                      )),
                    )}
                  </div>
                </div>
              </div>

              {confirmDel ? (
                <div className="m-confirm" role="alertdialog" aria-label="Xác nhận xóa thói quen">
                  <p>
                    Xóa thói quen “{detailHabit.name}”? Chuỗi {streak(detailHabit, today)} ngày và toàn bộ lịch sử sẽ mất, cùng các khối nhắc chưa làm trên Lịch. Bạn có thể Hoàn tác ngay sau đó.
                  </p>
                  <div className="m-edit-actions">
                    <button type="button" className="m-btn" onClick={() => setConfirmDel(false)}>Giữ lại</button>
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
            <button type="button" className="m-icon-btn" onClick={() => setNewOpen(false)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
          </div>
          <input ref={newHabitInput} className="m-input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="vd: Uống đủ 2 lít nước" aria-label="Tên thói quen" />
          <div className="m-edit-label">Số buổi mỗi tuần</div>
          <div className="m-ghab-per" role="group" aria-label="Số buổi mỗi tuần">
            {HABIT_PERS.map((n) => (
              <button key={n} type="button" aria-pressed={n === newPerWeek} className={`m-btn m-num${n === newPerWeek ? ' m-btn--primary' : ''}`} onClick={() => setNewPerWeek(n)}>
                {n}
              </button>
            ))}
          </div>
          <label className="m-edit-label">
            Giờ nhắc (tùy chọn)
            <TimeInput className="m-input m-num" value={newAt} onChange={setNewAt} aria-label="Giờ nhắc" />
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {data.labels.map((l) => (
              <button key={l.id} type="button" className={`m-btn${newLabelId === l.id ? ' m-btn--primary' : ''}`} onClick={() => setNewLabelId(l.id)}>
                <i style={{ width: 8, height: 8, borderRadius: 999, background: l.color }} /> {l.name}
              </button>
            ))}
          </div>
          {formErr && <div style={{ fontSize: 12, color: '#FFB4A4' }}>{formErr}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => setNewOpen(false)}>Hủy</button>
            <button type="button" className="m-btn m-btn--primary" style={{ flex: 2 }} onClick={submitNew}>Lưu</button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
}
