import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  activeGoalCount,
  addMonthsKeepDay,
  currentMilestone,
  goalTaskDone,
  goalTaskWhen,
  indexTasks,
  MAX_HOURS_PER_WEEK,
  nextTask,
  pace,
  progress,
  validateGoalForm,
} from '../lib/goals';
import { DEFAULT_GOAL_HOURS, defaultGoalLabel, exampleLabelId, GOAL_EXAMPLES, goalExtrasSummary, type GoalExample } from '../lib/goalForm';
import { diffDays, fmtDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import { addGoalTask, createGoal, sendMilestoneToInbox, toggleGoalTask } from '../store/goals';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { EmptyState } from '../components/EmptyState';
import { MIcon } from './MobileIcons';
import { MobileGoalEditSheet } from './MobileGoalEditSheet';
import { MobileGoalHabits } from './MobileGoalHabits';
import { GoalDuePicker } from '../components/GoalDuePicker';
import './goals-habits-m.css';
import { useHorizontalSwipe } from './useSwipeX';

export function MobileGoals() {
  const navigate = useNavigate();
  const { today } = useClock();

  const data = useStore((s) => s.data);
  const say = useStore((s) => s.say);

  const [goalIdx, setGoalIdx] = useState(0);
  const [msOpen, setMsOpen] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [stepMsId, setStepMsId] = useState<string | null>(null);
  const stepInput = useRef<HTMLInputElement>(null);
  const goalInput = useRef<HTMLInputElement>(null);
  const [stepDraft, setStepDraft] = useState('');

  const [gTitle, setGTitle] = useState('');
  const [gDoneWhen, setGDoneWhen] = useState('');
  const [gHours, setGHours] = useState(DEFAULT_GOAL_HOURS);
  const [gDue, setGDue] = useState(() => addMonthsKeepDay(today, 3));
  const [gWhy, setGWhy] = useState('');
  const [gLabelId, setGLabelId] = useState(() => defaultGoalLabel(data.labels));
  // Giờ/tuần, Nhãn, Lý do gấp sau "Thêm chi tiết"
  const [gMore, setGMore] = useState(false);
  const caretToEnd = useRef(false);
  const showExamples = !gTitle.trim() && !gDoneWhen.trim();

  useEffect(() => {
    if (!caretToEnd.current) return;
    caretToEnd.current = false;
    const el = goalInput.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });

  const applyExample = (ex: GoalExample) => {
    setGTitle(ex.title);
    setGDoneWhen(ex.doneWhen);
    setGDue(addMonthsKeepDay(today, ex.months));
    setGHours(ex.hours);
    setGLabelId((cur) => exampleLabelId(ex, data.labels, cur));
    caretToEnd.current = true;
  };

  const taskIndex = useMemo(() => indexTasks(data.tasks), [data.tasks]);
  const labelsById = new Map(data.labels.map((l) => [l.id, l]));

  const safeIdx = Math.min(goalIdx, Math.max(0, data.goals.length - 1));
  const g = data.goals[safeIdx] ?? null;
  const pillRefs = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => {
    pillRefs.current[safeIdx]?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [safeIdx]);
  const goalSwipeHandlers = useHorizontalSwipe({
    enabled: data.goals.length > 1,
    onSwipe: (dir) => {
      const next = Math.max(0, Math.min(data.goals.length - 1, safeIdx + dir));
      if (next !== safeIdx) {
        setGoalIdx(next);
        setMsOpen(true);
      }
    },
  });

  const formHints = validateGoalForm({ title: gTitle, doneWhen: gDoneWhen, due: gDue, hours: gHours }, today);

  const submitGoal = () => {
    if (!formHints.valid) return;
    createGoal({ title: gTitle, doneWhen: gDoneWhen, hours: gHours, due: gDue, why: gWhy, labelId: gLabelId });
    setGoalIdx(0);
    setGTitle('');
    setGDoneWhen('');
    setGWhy('');
    setGHours(DEFAULT_GOAL_HOURS);
    setGDue(addMonthsKeepDay(today, 3));
    setGLabelId(defaultGoalLabel(data.labels));
    setGMore(false);
    setNewOpen(false);
  };

  const cRing = 2 * Math.PI * 18;

  return (
    <>
      <header className="m-topbar">
        <h1 className="m-topbar-title">
          Mục tiêu <span className="m-topbar-sub m-num">{activeGoalCount(data.goals)}</span>
        </h1>
        <button type="button" className="m-btn m-btn--primary" onClick={() => setNewOpen(true)}>
          <MIcon name="plus" size={14} /> Mục tiêu
        </button>
      </header>

      <div className="m-scroll-area m-no-sb">
        {data.goals.length === 0 ? (
          <div className="m-card">
            <EmptyState art="goal" title="Chưa có mục tiêu nào" description="Bấm “+ Mục tiêu” để đặt đích dài hạn và chia thành từng bước nhỏ." />
          </div>
        ) : (
          g && (() => {
            const lb = labelsById.get(g.labelId);
            const col = lb?.color ?? '#7CE3B0';
            const pct = Math.round(progress(g, taskIndex) * 100);
            const pInfo = pace(g, taskIndex, today);
            const next = nextTask(g, taskIndex);
            const msIndex = Math.min(currentMilestone(g, taskIndex), Math.max(0, g.milestones.length - 1));
            const curMs = g.milestones[msIndex];
            const daysLeft = g.due ? diffDays(g.due, today) : null;
            const relText = daysLeft === null || g.done ? '' : daysLeft > 0 ? `còn ${daysLeft} ngày` : daysLeft === 0 ? 'hạn hôm nay' : `trễ ${-daysLeft} ngày`;
            const dueLabel = g.due ? fmtDate(g.due, today) : 'Chưa đặt hạn';
            const realAll = g.milestones.map((m) => m.tasks.filter((t) => !t.suggested));
            const taskTotal = realAll.reduce((n, r) => n + r.length, 0);
            const taskDone = realAll.reduce((n, r) => n + r.filter((t) => goalTaskDone(t, taskIndex)).length, 0);
            const multi = g.milestones.length > 1;
            const stageDoneFlags = realAll.map((r) => r.length > 0 && r.every((t) => goalTaskDone(t, taskIndex)));

            return (
              <>
                {/* Horizontal Goal Switcher */}
                <div data-no-swipe className="m-no-sb m-scroll-fade-r" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingRight: 28, flexShrink: 0 }}>
                  {data.goals.map((x, idx) => {
                    const xp = Math.round(progress(x, taskIndex) * 100);
                    const on = idx === safeIdx;
                    return (
                      <button
                        key={x.id}
                        ref={(el) => {
                          pillRefs.current[idx] = el;
                        }}
                        type="button"
                        className={`m-btn${on ? ' m-btn--primary' : ' m-glass-soft'}`}
                        onClick={() => {
                          setGoalIdx(idx);
                          setMsOpen(true);
                                        }}
                      >
                        <span>{x.title}</span>
                        {!on && <span className="m-num" style={{ opacity: 0.8 }}>· {xp}%</span>}
                      </button>
                    );
                  })}
                </div>

                <div className="m-goal-swipe" style={{ display: 'flex', flexDirection: 'column', gap: 12, touchAction: 'pan-y' }} {...goalSwipeHandlers}>
                {/* Goal Hero Card */}
                <div style={{ borderRadius: 26, padding: 16, border: '1px solid rgba(255,255,255,0.15)', background: `linear-gradient(150deg, color-mix(in srgb, ${col} 18%, rgba(16,28,52,0.56)), rgba(14,22,42,0.62))`, backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h2 className="m-display" style={{ margin: 0, fontSize: 21, fontWeight: 800, lineHeight: 1.2 }}>{g.title}</h2>
                      {g.why && <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'rgba(255,255,255,0.75)' }}>{g.why}</p>}
                    </div>
                    <button type="button" className="m-btn m-goal-edit-btn" onClick={() => setEditOpen(true)} aria-label={`Sửa mục tiêu ${g.title}`}>
                      Sửa
                    </button>
                    <div style={{ position: 'relative', width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <svg viewBox="0 0 44 44" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }} aria-hidden="true">
                        <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="4" />
                        <circle cx="22" cy="22" r="18" fill="none" stroke={col} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${((cRing * pct) / 100).toFixed(1)} ${cRing.toFixed(1)}`} />
                      </svg>
                      <span className="m-num" style={{ position: 'absolute', fontSize: 11.5, fontWeight: 800 }}>{pct}%</span>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 14px', paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.1)', fontSize: 12 }}>
                    <div><span style={{ color: 'rgba(255,255,255,0.68)', display: 'block', marginBottom: 2 }}>Xong khi đạt</span><b style={{ fontSize: 13.5 }}>{g.doneWhen || 'Hoàn thành'}</b></div>
                    <div>
                      <span style={{ color: 'rgba(255,255,255,0.68)', display: 'block', marginBottom: 2 }}>Tiến độ</span>
                      <b className="m-num" style={{ fontSize: 13.5 }}>Xong {taskDone}/{taskTotal} việc</b>
                      {!g.done && <span style={{ display: 'block', marginTop: 2, fontSize: 12, fontWeight: 600, color: pInfo.tone === 'ok' ? '#9BF0C6' : '#FFD27A' }}>{pInfo.text}</span>}
                    </div>
                    <div>
                      <span style={{ color: 'rgba(255,255,255,0.68)', display: 'block', marginBottom: 2 }}>Hạn chót</span>
                      <b className="m-num" style={{ fontSize: 13 }}>{dueLabel}</b>
                      {relText && <span className="m-num" style={{ display: 'block', marginTop: 2, fontSize: 12, fontWeight: 600, color: daysLeft !== null && daysLeft <= 0 ? '#FFD699' : 'rgba(255,255,255,0.72)' }}>{relText}</span>}
                    </div>
                    <div><span style={{ color: 'rgba(255,255,255,0.68)', display: 'block', marginBottom: 2 }}>Dành mỗi tuần</span><b style={{ fontSize: 13.5 }}>{g.hours ?? 4} giờ</b></div>
                  </div>
                </div>

                {/* Next Action Card — chấm màu thay thanh dọc trái */}
                {next && (
                  <div style={{ borderRadius: 22, padding: 14, border: `1px solid color-mix(in srgb, ${col} 38%, rgba(255,255,255,0.12))`, background: `color-mix(in srgb, ${col} 15%, rgba(16,28,52,0.56))`, display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.78)' }}>
                        <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: col, flexShrink: 0 }} />
                        <span>Việc tiếp theo</span>
                      </div>
                      <div className="m-trunc" style={{ fontSize: 14.5, fontWeight: 700, marginTop: 3 }}>{next.task.title}</div>
                    </div>
                    <button
                      type="button"
                      className="m-btn m-btn--primary"
                      onClick={() => navigate(`/tap-trung?task=${encodeURIComponent(next.task.title)}&p=${encodeURIComponent(g.labelId)}`)}
                    >
                      <MIcon name="play" size={11} /> Tập trung
                    </button>
                  </div>
                )}

                {/* Chặng đang làm: ghi rõ chặng mấy trên tổng số, mọi việc luôn hiện (việc xong gạch ngang) */}
                {curMs && (() => {
                  const realTasks = curMs.tasks.filter((t) => !t.suggested);
                  const doneCount = realTasks.filter((t) => goalTaskDone(t, taskIndex)).length;
                  const stageDone = realTasks.length > 0 && doneCount === realTasks.length;
                  const stagePct = realTasks.length ? Math.round((doneCount / realTasks.length) * 100) : 0;
                  return (
                    <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {multi && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingBottom: 4 }}>
                          <span className="m-num" style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.78)' }}>
                            Chặng {msIndex + 1}/{g.milestones.length}{' '}
                            {stageDone
                              ? <span style={{ color: '#9BF0C6' }}>· Đã xong</span>
                              : <span style={{ marginLeft: 4, padding: '1px 8px', borderRadius: 999, background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.28)', color: '#fff' }}>Đang làm</span>}
                          </span>
                          <span aria-label={`Đã xong ${stageDoneFlags.filter(Boolean).length}/${g.milestones.length} chặng`} role="img" style={{ display: 'inline-flex', gap: 4 }}>
                            {g.milestones.map((m, mi) => (
                              <i key={m.id} style={{ width: mi === msIndex ? 16 : 7, height: 7, borderRadius: 999, background: stageDoneFlags[mi] ? '#7CE3B0' : mi === msIndex ? '#fff' : 'rgba(255,255,255,0.22)' }} />
                            ))}
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        aria-expanded={msOpen}
                        onClick={() => setMsOpen((v) => !v)}
                        style={{ width: '100%', minHeight: 36, display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: msOpen ? 6 : 0, textAlign: 'left' }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13.5, fontWeight: 700, color: '#fff' }}>
                          <MIcon name={msOpen ? 'chevD' : 'chevR'} size={14} style={{ color: col }} />
                          <span>{curMs.title}</span>
                        </span>
                        {realTasks.length > 0 && (
                          <span className="m-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, background: stageDone ? 'rgba(124,227,176,0.2)' : 'rgba(255,255,255,0.12)', color: stageDone ? '#9BF0C6' : '#fff' }}>
                            {stageDone ? <><MIcon name="check" size={12} /> Xong</> : `${doneCount}/${realTasks.length} việc`}
                          </span>
                        )}
                      </button>
                      {realTasks.length > 0 && (
                        <div aria-hidden="true" style={{ height: 5, borderRadius: 999, background: 'rgba(255,255,255,0.14)', overflow: 'hidden', marginBottom: msOpen ? 4 : 0 }}>
                          <i style={{ display: 'block', height: '100%', width: `${stagePct}%`, borderRadius: 999, background: stageDone ? '#7CE3B0' : col, transition: 'width .4s' }} />
                        </div>
                      )}

                      {msOpen && (
                        <>
                          {stageDone && (
                            <div role="status" style={{ padding: '4px 0 6px', fontSize: 12.5, fontWeight: 600, color: '#9BF0C6' }}>
                              Đã xong tất cả việc của chặng này.
                            </div>
                          )}

                          {realTasks.map((item) => {
                            const done = goalTaskDone(item, taskIndex);
                            // việc tiếp theo đã có giờ ở thẻ phía trên
                            const when = next?.task.id === item.id ? '' : goalTaskWhen(item, taskIndex, today);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => toggleGoalTask(g.id, curMs.id, item.id)}
                                style={{ width: '100%', minHeight: 46, borderTop: '1px solid rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', fontSize: 14, fontWeight: 500 }}
                              >
                                <span className={`m-chk${done ? ' on' : ''}`}><MIcon name="check" size={14} /></span>
                                <span style={{ flex: 1, textDecoration: done ? 'line-through' : 'none', color: done ? 'rgba(255,255,255,0.54)' : '#fff' }}>{item.title}</span>
                                {when && <span style={{ fontSize: 11.5, color: '#FFD27A', fontWeight: 600 }}>{when}</span>}
                              </button>
                            );
                          })}

                          <div style={{ display: 'flex', gap: 8, paddingTop: 10 }}>
                            <button
                              type="button"
                              className="m-btn"
                              style={{ flex: 1, borderRadius: 999, border: '1px dashed rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.05)' }}
                              onClick={() => {
                                setStepDraft('');
                                setStepMsId(curMs.id);
                              }}
                            >
                              <MIcon name="plus" size={14} /> Thêm việc
                            </button>
                            <button
                              type="button"
                              className="m-btn"
                              style={{ borderRadius: 999 }}
                              onClick={() => {
                                const moved = sendMilestoneToInbox(g.id, curMs.id);
                                if (moved === 0) say('Các việc của chặng này đều đã ở Hộp việc hoặc đã xong.');
                              }}
                            >
                              Đưa vào Hộp việc
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}
                </div>

                {/* ngoài vùng vuốt đổi mục tiêu: bảng chọn/tạo thói quen nằm trong cây React của thẻ này */}
                <MobileGoalHabits key={g.id} goal={g} today={today} />
              </>
            );
          })()
        )}
      </div>

      {/* Sửa / xóa mục tiêu đang xem */}
      {editOpen && g && <MobileGoalEditSheet key={g.id} goal={g} labels={data.labels} today={today} onClose={() => setEditOpen(false)} />}

      {/* Add Step Sheet */}
      <BottomSheet open={Boolean(stepMsId)} onClose={() => setStepMsId(null)} label="Thêm việc vào chặng" initialFocus={stepInput}>
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <h3>Thêm việc vào chặng</h3>
            <button type="button" className="m-icon-btn" onClick={() => setStepMsId(null)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
          </div>
          <input ref={stepInput} className="m-input" value={stepDraft} onChange={(e) => setStepDraft(e.target.value)} placeholder="vd: Làm đề 7 Listening phần 1–2" aria-label="Tên việc mới" />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => setStepMsId(null)}>Hủy</button>
            <button
              type="button"
              className="m-btn m-btn--primary"
              style={{ flex: 2 }}
              disabled={!stepDraft.trim() || !g || !stepMsId}
              onClick={() => {
                if (!g || !stepMsId || !stepDraft.trim()) return;
                addGoalTask(g.id, stepMsId, stepDraft);
                setStepMsId(null);
              }}
            >
              Lưu
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* New Goal Sheet */}
      <BottomSheet open={newOpen} onClose={() => setNewOpen(false)} label="Mục tiêu mới" initialFocus={goalInput}>
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <h3>Mục tiêu mới</h3>
            <button type="button" className="m-icon-btn" onClick={() => setNewOpen(false)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
          </div>
          <input ref={goalInput} className="m-input" value={gTitle} onChange={(e) => setGTitle(e.target.value)} placeholder="Tên mục tiêu (vd: Thi TOEIC)" aria-label="Tên mục tiêu" />
          {showExamples && (
            <div className="m-goal-ex" role="group" aria-label="Ví dụ mục tiêu">
              <span>Thử ví dụ</span>
              {GOAL_EXAMPLES.map((ex) => (
                <button key={ex.title} type="button" className="m-btn" onClick={() => applyExample(ex)}>
                  {ex.title}
                </button>
              ))}
            </div>
          )}
          <input className="m-input" value={gDoneWhen} onChange={(e) => setGDoneWhen(e.target.value)} placeholder="Xong khi đạt (vd: 750 điểm, chạy 5 km)" aria-label="Xong khi đạt" />
          {formHints.doneWhen && <div className="m-edit-hint">{formHints.doneWhen}</div>}
          <div className="m-edit-label">
            Hạn chót
            <GoalDuePicker value={gDue} today={today} onChange={setGDue} size="lg" />
          </div>
          <div className={`m-edit-hint${formHints.time.tone === 'ok' ? ' ok' : ''}`}>{formHints.time.text}</div>
          <button type="button" className="m-goal-more" aria-expanded={gMore} aria-controls={gMore ? 'mGoalMore' : undefined} onClick={() => setGMore((v) => !v)}>
            <MIcon name={gMore ? 'chevD' : 'chevR'} size={14} />
            <span>Thêm chi tiết</span>
            {!gMore && <span className="m-goal-more-sum">{goalExtrasSummary({ hours: gHours, labelId: gLabelId, why: gWhy }, data.labels)}</span>}
          </button>
          {gMore && (
            <div id="mGoalMore" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="m-edit-label">
                Giờ / tuần
                <input type="number" min={1} max={MAX_HOURS_PER_WEEK} className="m-input m-num" value={gHours} onChange={(e) => setGHours(Math.round(Number(e.target.value)))} />
              </label>
              <div className="m-edit-labels" role="group" aria-label="Nhãn">
                {data.labels.map((l) => (
                  <button key={l.id} type="button" aria-pressed={gLabelId === l.id} className={`m-btn${gLabelId === l.id ? ' m-btn--primary' : ''}`} onClick={() => setGLabelId(l.id)}>
                    <i style={{ background: l.color }} aria-hidden="true" /> {l.name}
                  </button>
                ))}
              </div>
              <input className="m-input" value={gWhy} onChange={(e) => setGWhy(e.target.value)} placeholder="Lý do (không bắt buộc)" aria-label="Lý do" />
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => setNewOpen(false)}>Hủy</button>
            <button type="button" className="m-btn m-btn--primary" style={{ flex: 2 }} disabled={!formHints.valid} onClick={submitGoal}>Tạo mục tiêu</button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
}
