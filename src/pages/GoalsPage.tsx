import { VatForm } from '../components/task-form/moi';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { GoalBloom } from '../components/GoalBloom';
import { Icon } from '../components/Icon';
import {
  activeGoalCount,
  currentMilestone,
  goalTaskCounts,
  goalTaskDone,
  goalTaskWhen,
  indexTasks,
  milestoneDone,
  nextTask,
  pace,
  progress,
  splitTaskDuration,
} from '../lib/goals';
import { GOAL_EXAMPLES, type GoalExample } from '../lib/goalForm';
import { isRealEnter } from '../lib/keys';
import { diffDays, fmtDuration, WEEKDAY_SHORT, weekday, type IsoDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import { acceptSuggestion, addFirstGoalTask, addGoalTask, addMilestone, deleteGoal, rejectSuggestion, toggleGoalDone, toggleGoalTask } from '../store/goals';
import { useStore } from '../store/store';
import type { Goal, Label } from '../store/types';
import { GoalForm } from './goals/GoalForm';
import { GoalHabits } from './goals/GoalHabits';
import { SchedSheet, TaskSheet, type TaskTarget } from './goals/TaskSheets';
import { Bar, Chev, TickBtn } from './habits/s3';
import './goals.css';

/** "T6 15/01/2027" */
const fullDate = (iso: IsoDate) => `${WEEKDAY_SHORT[weekday(iso)]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const isTyping = (el: HTMLElement | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

type Idx = ReturnType<typeof indexTasks>;

/** Dòng tóm tắt chặng trong danh sách: "Chặng 3/4 · tên chặng". */
function stageSummary(g: Goal, idx: Idx): string {
  if (!g.milestones.length) {
    const c = goalTaskCounts(g, idx);
    return c.taskTotal ? `${c.taskDone}/${c.taskTotal} việc` : 'Chưa có việc';
  }
  const ci = currentMilestone(g, idx);
  if (ci >= g.milestones.length) return g.done ? 'Đã hoàn thành' : 'Đã xong mọi việc';
  return `Chặng ${ci + 1}/${g.milestones.length} · ${g.milestones[ci].title}`;
}

function GoalRow({ g, color, td, idx, selected, onSelect }: { g: Goal; color: string; td: IsoDate; idx: Idx; selected: boolean; onSelect: (id: string) => void }) {
  const pc = Math.round((g.done ? 1 : progress(g, idx)) * 100);
  const late = !g.done && !!g.due && diffDays(g.due, td) < 0;
  return (
    <li>
      <button type="button" className="rowBtn" data-id={g.id} aria-current={selected ? 'true' : undefined} style={{ ['--lc' as string]: color }} onClick={() => onSelect(g.id)}>
        <i className="cd" />
        <span className="tx">
          <b>{g.title}</b>
          <small>
            <span>{stageSummary(g, idx)}</span>
            {late ? <span className="val lte">quá hạn</span> : <span className="val">{pc}%</span>}
          </small>
          <Bar pct={pc} />
        </span>
        <Chev />
      </button>
    </li>
  );
}

/** Trang Mục tiêu (mockup v2): danh sách + chi tiết; điện thoại: chạm một mục tiêu thì chi tiết phủ kín màn. */
export function GoalsPage() {
  const data = useStore((s) => s.data);
  const { today: td } = useClock();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const goals = data.goals;
  const tasksIdx = useMemo(() => indexTasks(data.tasks), [data.tasks]);
  const labelOf = (id: string): Label => data.labels.find((l) => l.id === id) ?? data.labels[data.labels.length - 1];

  const [form, setForm] = useState<{ editing: Goal | null; example?: GoalExample | null } | null>(null);
  const [mOpen, setMOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);

  // chọn giữ trong state (đồng bộ ngay) rồi mới ghi lên URL: đánh dấu xong không làm chi tiết nhảy sang mục tiêu khác
  const [selId, setSelId] = useState(() => sp.get('g') ?? '');
  const g = goals.find((x) => x.id === selId) ?? goals.find((x) => !x.done) ?? goals[0];
  const active = goals.filter((x) => !x.done);
  const done = goals.filter((x) => x.done);

  const setSel = (id: string, open = true) => {
    setSelId(id);
    setSp(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('g', id);
        return n;
      },
      { replace: true },
    );
    setMOpen(open);
  };

  const openForm = (editing: Goal | null, example?: GoalExample | null) => setForm({ editing, example });
  const closeForm = () => setForm(null);

  useEffect(() => {
    if (sp.get('new')) {
      openForm(null);
      setSp(
        (p) => {
          const n = new URLSearchParams(p);
          n.delete('new');
          return n;
        },
        { replace: true },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // mở sẵn chi tiết trên điện thoại khi vào từ liên kết có ?g=
  useEffect(() => {
    if (sp.get('g')) setMOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let pendingNew = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target as HTMLElement) || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key.toLowerCase() === 'n' && !form && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) pendingNew = true;
      } else {
        pendingNew = false;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!pendingNew) return;
      if (e.key.toLowerCase() === 'n') {
        pendingNew = false;
        if (!form && !document.querySelector('[aria-modal="true"]')) openForm(null);
      }
    };
    const onBlur = () => {
      pendingNew = false;
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [form]);

  return (
    <div className="s3 s3page pg-goals">
      <div className="s3in">
        <div className="hd head">
          <div>
            <h1>Mục tiêu</h1>
            <p>{goals.length ? `${activeGoalCount(goals)} đang theo đuổi` : 'Từng bước nhỏ tới đích lớn'}</p>
          </div>
          <button type="button" className="btn" id="addG" title="Thêm mục tiêu (phím N)" aria-label="Mục tiêu mới" onClick={() => openForm(null)}>
            <Icon name="plus" />
            <span className="lg">Mục tiêu mới</span>
            <span className="sm">Mới</span>
          </button>
        </div>

        {!g ? (
          <div className="panel">
            <div className="empty">
              <VatForm qua={0.6} yen />
              <h2>Chưa có mục tiêu nào</h2>
              <p>Chọn một đích bạn muốn tới, chia thành vài chặng, rồi làm từng bước nhỏ mỗi ngày.</p>
              <button type="button" className="btn" onClick={() => openForm(null)}>
                <Icon name="plus" />
                Mục tiêu đầu tiên
              </button>
              <div className="tryRow">
                <span>Hoặc thử</span>
                {GOAL_EXAMPLES.map((x) => (
                  <button key={x.title} type="button" className="tbtn" onClick={() => openForm(null, x)}>
                    {x.title}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="cols">
            <i className="bgp" />
            <section className="lst" aria-label="Danh sách mục tiêu">
              <ul>
                {active.map((x) => (
                  <GoalRow key={x.id} g={x} color={labelOf(x.labelId).color} td={td} idx={tasksIdx} selected={x.id === g.id} onSelect={setSel} />
                ))}
              </ul>
              {done.length > 0 && (
                <>
                  <button type="button" className="foldRow" aria-expanded={doneOpen || g.done} onClick={() => setDoneOpen((v) => !v)}>
                    <Chev />
                    Đã xong
                    <span className="val">{done.length}</span>
                  </button>
                  {(doneOpen || g.done) && (
                    <ul>
                      {done.map((x) => (
                        <GoalRow key={x.id} g={x} color={labelOf(x.labelId).color} td={td} idx={tasksIdx} selected={x.id === g.id} onSelect={setSel} />
                      ))}
                    </ul>
                  )}
                </>
              )}
              <div className="addRow">
                <button type="button" className="foldRow" onClick={() => openForm(null)}>
                  <Icon name="plus" />
                  Thêm mục tiêu
                </button>
              </div>
            </section>
            <Detail
              key={g.id}
              g={g}
              td={td}
              open={mOpen}
              label={labelOf(g.labelId)}
              tasksIdx={tasksIdx}
              onBack={() => setMOpen(false)}
              onPin={() => setSel(g.id, mOpen)}
              onEdit={() => openForm(g)}
              onDeleted={() => {
                const next = goals.find((x) => x.id !== g.id && !x.done) ?? goals.find((x) => x.id !== g.id);
                setMOpen(false);
                if (next) setSel(next.id, false);
              }}
              onFocus={(title) => nav(`/tap-trung?task=${encodeURIComponent(title)}&min=25&p=${g.labelId}`)}
            />
          </div>
        )}
      </div>

      {form && (
        <GoalForm
          editing={form.editing}
          example={form.example}
          labels={data.labels}
          td={td}
          onClose={closeForm}
          onSaved={(id) => {
            closeForm();
            if (id) setSel(id);
            else if (form.editing && !goals.some((x) => x.id === form.editing!.id)) setMOpen(false);
          }}
        />
      )}
    </div>
  );
}

interface DetailProps {
  g: Goal;
  td: IsoDate;
  open: boolean;
  label: Label;
  tasksIdx: Idx;
  onBack: () => void;
  /** giữ mục tiêu này đang chọn (đánh dấu xong không nhảy sang mục tiêu khác) */
  onPin: () => void;
  onEdit: () => void;
  onDeleted: () => void;
  onFocus: (title: string) => void;
}

function Detail({ g, td, open, label, tasksIdx, onBack, onPin, onEdit, onDeleted, onFocus }: DetailProps) {
  const c = label.color;
  const pc = pace(g, tasksIdx, td);
  const ci = currentMilestone(g, tasksIdx);
  const counts = goalTaskCounts(g, tasksIdx);
  const nx = nextTask(g, tasksIdx);
  const pct = g.done ? 100 : Math.round(progress(g, tasksIdx) * 100);
  const allStagesDone = g.milestones.length > 0 && counts.stagesDone === g.milestones.length;
  const finished = allStagesDone && !g.done;

  const [ovr, setOvr] = useState<Record<string, boolean>>({});
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [addTxt, setAddTxt] = useState('');
  const addPrev = splitTaskDuration(addTxt);
  const [addDur, setAddDur] = useState<number | null>(null);
  const addOne = (gid: string, mid: string) => {
    if (!addTxt.trim()) return;
    addGoalTask(gid, mid, addPrev.minutes || !addDur ? addTxt : `${addTxt.trim()} ${addDur} phút`);
    setAddTxt('');
  };
  const [addingMs, setAddingMs] = useState(false);
  const [msName, setMsName] = useState('');
  const [firstTask, setFirstTask] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [taskT, setTaskT] = useState<TaskTarget | null>(null);
  const [schedT, setSchedT] = useState<TaskTarget | null>(null);
  const [bloomKey, setBloomKey] = useState(0);
  useEffect(() => {
    if (!bloomKey) return;
    const id = window.setTimeout(() => setBloomKey(0), 860);
    return () => window.clearTimeout(id);
  }, [bloomKey]);

  const toggleDone = () => {
    onPin();
    if (toggleGoalDone(g.id)) setBloomKey((k) => k + 1);
  };

  const targetOf = (msId: string, t: Goal['milestones'][number]['tasks'][number]): TaskTarget => {
    const linked = t.taskId ? tasksIdx.get(t.taskId) : undefined;
    return {
      msId,
      gtId: t.id,
      title: (linked?.title) || t.title,
      when: goalTaskWhen(t, tasksIdx, td),
      isLinked: Boolean(linked && linked.status !== 'done'),
      date: linked?.date ?? td,
      start: linked?.start,
      duration: (linked && linked.status !== 'done' ? linked.duration : undefined) ?? t.duration,
    };
  };

  const dleft = g.due ? diffDays(g.due, td) : null;
  const overdue = !g.done && dleft !== null && dleft < 0;
  const dueRel = dleft === null ? '' : dleft > 0 ? `còn ${dleft} ngày` : dleft === 0 ? 'hạn hôm nay' : `quá ${-dleft} ngày`;
  const paceTxt = g.done ? '' : pc.text.charAt(0).toLowerCase() + pc.text.slice(1);

  const submitStage = () => {
    const id = addMilestone(g.id, msName);
    if (!id) return;
    setOvr((o) => ({ ...o, [id]: true }));
    setMsName('');
    setAddingMs(false);
  };

  const nxMs = nx ? g.milestones[nx.milestone] : null;
  const nxTitle = nx ? (nx.task.taskId && tasksIdx.get(nx.task.taskId)?.title) || nx.task.title : '';
  const nxMin = nx ? (nx.task.taskId && tasksIdx.get(nx.task.taskId)?.duration) || nx.task.duration || null : null;
  const openSchedNext = () => nx && nxMs && setSchedT(targetOf(nxMs.id, nx.task));

  const one = g.milestones.length === 1;

  return (
    <div className={'det' + (open ? ' open' : '')} style={{ ['--lc' as string]: c }} aria-label="Chi tiết mục tiêu" role="region">
      <div className="detTop">
        <button type="button" className="back" onClick={onBack}>
          <Icon name="chevL" />
          Mục tiêu
        </button>
        <span className="grow">
          <i className="cd" />
          <span>
            {label.name}
            {g.done ? ' · đã xong' : ''}
          </span>
        </span>
        <button type="button" className="tbtn" onClick={onEdit} aria-label={`Sửa mục tiêu ${g.title}`}>
          <Icon name="pen" />
          Sửa
        </button>
      </div>
      <h2>{g.title}</h2>
      {g.due && (
        <p className="dueLn num">
          Hạn {fullDate(g.due)}
          {!g.done && (
            <>
              {' · '}
              {overdue ? <span className="lte">{dueRel}</span> : dueRel}
            </>
          )}
        </p>
      )}
      {/* trạng thái (21/12): thẻ nhịp độ + số việc; thanh tiến độ chia theo chặng, tên chặng đang làm sáng lên */}
      <div className="gStat">
        {!g.done && !overdue && counts.taskTotal > 0 && paceTxt && <span className={'gPace' + (pc.tone === 'lag' ? ' lag' : '')}>{pc.text}</span>}
        <span className="num">{counts.taskTotal > 0 || g.done ? `${pct}% · ${counts.taskDone}/${counts.taskTotal} việc` : 'Chưa có việc'}</span>
      </div>
      {g.milestones.length > 1 && !g.done ? (
        <div className="gSeg" role="progressbar" aria-label="Tiến độ mục tiêu" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct}%, ${counts.stagesDone} trên ${counts.stageTotal} chặng xong`}>
          <div className="bars">
            {g.milestones.map((m, i) => {
              const real = m.tasks.filter((t) => !t.suggested);
              const k = real.filter((t) => goalTaskDone(t, tasksIdx)).length;
              return (
                <span key={m.id} style={{ flex: Math.max(1, real.length) }}>
                  <i style={{ width: `${real.length ? (k / real.length) * 100 : milestoneDone(m, tasksIdx) ? 100 : 0}%` }} />
                </span>
              );
            })}
          </div>
          <div className="names" aria-hidden="true">
            {g.milestones.map((m, i) => (
              <span key={m.id} className={i === ci ? 'on' : undefined} style={{ flex: Math.max(1, m.tasks.filter((t) => !t.suggested).length) }}>
                {i === ci ? m.title : ''}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="prog">
          <Bar pct={pct} label="Tiến độ mục tiêu" />
        </div>
      )}

      <div className="gCols">
      <div className="gMain">

      {g.done ? (
        <div className="sec">
          <div className="eyebrow">Mục tiêu đã hoàn thành</div>
          <p className="note">Muốn bổ sung việc hoặc chỉnh sửa, bạn có thể mở lại bất cứ lúc nào.</p>
          <button type="button" className="tbtn acc" style={{ marginLeft: -12 }} onClick={toggleDone}>
            <Icon name="later" />
            Mở lại mục tiêu
          </button>
        </div>
      ) : finished ? (
        <div className="sec" style={{ position: 'relative' }}>
          {bloomKey > 0 && <GoalBloom key={bloomKey} color={c} />}
          <div className="eyebrow">Đã xong mọi việc</div>
          <p className="note">Mục tiêu đã đạt chưa? Đánh dấu hoàn thành để lưu dấu mốc.</p>
          <button type="button" className="btn" style={{ marginTop: 14 }} onClick={toggleDone}>
            <Icon name="check" />
            Hoàn thành mục tiêu
          </button>
        </div>
      ) : nx && nxMs ? (
        <div className="gNext">
          <div className="gNextL">Bước tiếp theo</div>
          <div className="gNextR">
            <TickBtn on={false} color={c} label={`Đánh dấu xong ${nxTitle}`} onClick={() => toggleGoalTask(g.id, nxMs.id, nx.task.id)} />
            <span className="tt">
              <b className="tn">{nxTitle}</b>
              <small>{[goalTaskWhen(nx.task, tasksIdx, td), nxMin ? fmtDuration(nxMin) : ''].filter(Boolean).join(' · ') || (one ? '' : `Chặng ${nxMs.title}`)}</small>
            </span>
            <div className="gNextA">
              <button type="button" className="btn fill" onClick={() => onFocus(nxTitle)}>
                <Icon name="play" />
                Tập trung
              </button>
              <button type="button" className="tbtn" onClick={openSchedNext}>
                <Icon name="cal" />
                {targetOf(nxMs.id, nx.task).start !== undefined ? 'Đổi giờ' : 'Xếp lịch'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="sec">
        <div className="eyebrow">
          Các chặng
          {g.milestones.length > 0 && (
            <em className="num">
              {counts.stagesDone}/{counts.stageTotal}
            </em>
          )}
        </div>
        {g.milestones.length === 0 && !g.done && (
          <form
            className="addIn"
            onSubmit={(e) => {
              e.preventDefault();
              const id = addFirstGoalTask(g.id, firstTask);
              if (id) {
                setFirstTask('');
                setOvr((o) => ({ ...o, [id]: true }));
              }
            }}
          >
            <input className="inp" value={firstTask} onChange={(e) => setFirstTask(e.target.value)} placeholder="Thêm việc đầu tiên, nhấn Enter…" aria-label="Thêm việc đầu tiên" autoComplete="off" />
            {firstTask.trim() && (
              <button type="submit" className="tbtn acc">
                Thêm
              </button>
            )}
          </form>
        )}
        <ul className="rows">
          {g.milestones.map((m, i) => {
            const realTasks = m.tasks.filter((t) => !t.suggested);
            const nDone = realTasks.filter((t) => goalTaskDone(t, tasksIdx)).length;
            const isDone = milestoneDone(m, tasksIdx);
            const isActive = i === ci && !g.done;
            const isOpen = ovr[m.id] ?? (isActive || one);
            const lateS = !isDone && !!m.due && diffDays(m.due, td) < 0;
            const heading = one && m.title === 'Các việc cần làm' ? 'Danh sách việc' : m.title;
            return (
              <li key={m.id} className={'stg' + (isOpen ? ' open' : '') + (isDone ? ' sDone' : isActive ? ' sCur' : '')}>
                <button type="button" className="stgHd" aria-expanded={isOpen} onClick={() => setOvr((o) => ({ ...o, [m.id]: !isOpen }))}>
                  <span className="sDot" aria-hidden="true">
                    {isDone && <Icon name="check" />}
                  </span>
                  <span className="tx">{heading}</span>
                  <span className={'val num' + (lateS ? ' lte' : '')} aria-label={isDone ? 'Đã xong' : `${nDone} trên ${realTasks.length} việc${lateS ? ', quá hạn' : ''}`}>
                    {realTasks.length ? `${nDone}/${realTasks.length}` : isOpen ? '' : 'chưa có việc ›'}
                  </span>
                </button>
                {isOpen && (
                  <div className="tasks">
                    <ul>
                      {m.tasks.map((t) => {
                        if (t.suggested) {
                          return (
                            <li key={t.id} className="tsk ai">
                              <span className="aiDot" aria-hidden="true">
                                <Icon name="spark" />
                              </span>
                              <span className="tt">{t.title}</span>
                              <button type="button" className="tbtn acc sm2" onClick={() => acceptSuggestion(g.id, m.id, t.id)}>
                                Nhận
                              </button>
                              <button type="button" className="tbtn dim sm2" onClick={() => rejectSuggestion(g.id, m.id, t.id)}>
                                Bỏ
                              </button>
                            </li>
                          );
                        }
                        const tDone = goalTaskDone(t, tasksIdx);
                        const tg = targetOf(m.id, t);
                        return (
                          <li key={t.id} className={'tsk' + (tDone ? ' done' : '')}>
                            <TickBtn small on={tDone} color={c} label={`${tDone ? 'Bỏ đánh dấu xong' : 'Đánh dấu xong'} ${tg.title}`} onClick={() => toggleGoalTask(g.id, m.id, t.id)} />
                            {g.done ? (
                              <span className="tt">{tg.title}</span>
                            ) : (
                              <button type="button" className="tt" title={tg.when ? `${tg.title} · ${tg.when}` : tg.title} aria-label={`Việc ${tg.title}${tg.when ? `, ${tg.when}` : ''}. Chạm để sửa, xếp lịch hoặc xóa`} onClick={() => setTaskT(tg)}>
                                {tg.title}
                              </button>
                            )}
                            {!tDone && !g.done &&
                              (tg.when ? (
                                <span className="wh">{tg.duration ? `${tg.when} · ${fmtDuration(tg.duration)}` : tg.when}</span>
                              ) : tg.duration ? (
                                <span className="wh">{fmtDuration(tg.duration)}</span>
                              ) : (
                                <button type="button" className="wh act" onClick={() => setSchedT(tg)}>
                                  <Icon name="cal" />
                                  Xếp lịch
                                </button>
                              ))}
                          </li>
                        );
                      })}
                    </ul>
                    {!g.done && (
                      <div className="stgFoot">
                        {addingTo === m.id ? (
                          <div className="addIn">
                            <input
                              className="inp"
                              autoFocus
                              placeholder="Thêm việc… vd: Đề 7 2 giờ"
                              aria-label="Thêm việc"
                              autoComplete="off"
                              value={addTxt}
                              onChange={(e) => setAddTxt(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.stopPropagation();
                                  setAddTxt('');
                                  setAddingTo(null);
                                  return;
                                }
                                if (!isRealEnter(e)) return;
                                addOne(g.id, m.id);
                              }}
                            />
                            {addTxt.trim() ? (
                              <button type="button" className="tbtn acc" onClick={() => addOne(g.id, m.id)}>
                                Thêm
                              </button>
                            ) : (
                              <button type="button" className="tbtn" onClick={() => setAddingTo(null)}>
                                Xong
                              </button>
                            )}
                            <div className="addDur" role="group" aria-label="Thời lượng (không bắt buộc)">
                              <span className="addDurL">Thời lượng</span>
                              {[15, 30, 60, 120].map((v) => {
                                const on = addPrev.minutes ? addPrev.minutes === v : addDur === v;
                                return (
                                  <button key={v} type="button" aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={() => setAddDur(addDur === v ? null : v)}>
                                    {v < 60 ? `${v}p` : `${v / 60} giờ`}
                                  </button>
                                );
                              })}
                              {addPrev.minutes && ![15, 30, 60, 120].includes(addPrev.minutes) ? <span className="addDurX">{fmtDuration(addPrev.minutes)}</span> : null}
                            </div>
                          </div>
                        ) : (
                          <button type="button" className="gAddT" aria-label="Thêm việc" onClick={() => setAddingTo(m.id)}>
                            <i aria-hidden="true" />
                            Thêm việc…
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {!g.done &&
          (addingMs ? (
            <div className="addIn" style={{ marginTop: 6 }}>
              <input
                className="inp"
                autoFocus
                value={msName}
                placeholder="Tên chặng mới, vd: Luyện 5 đề ETS đầu tiên"
                aria-label="Tên chặng mới"
                autoComplete="off"
                onChange={(e) => setMsName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setMsName('');
                    setAddingMs(false);
                  } else if (isRealEnter(e)) {
                    e.preventDefault();
                    submitStage();
                  }
                }}
              />
              <button type="button" className="tbtn acc" disabled={!msName.trim()} onClick={submitStage}>
                Thêm chặng
              </button>
              <button type="button" className="tbtn" onClick={() => setAddingMs(false)}>
                Hủy
              </button>
            </div>
          ) : (
            <button type="button" className="gAddS" onClick={() => setAddingMs(true)}>
              <span className="sDot" aria-hidden="true">
                <Icon name="plus" />
              </span>
              {g.milestones.length > 1 ? 'Thêm chặng' : 'Chia thành nhiều chặng'}
            </button>
          ))}
      </div>

      </div>
      <div className="gSide">
        <div className="gTile">
          <small>Dành mỗi tuần</small>
          <b className="num">{g.hours ?? 3} giờ</b>
        </div>
        {g.doneWhen && (
          <div className="gTile">
            <small>Xong khi</small>
            <b className="txt">{g.doneWhen}</b>
          </div>
        )}
        {g.why && (
          <div className="gTile">
            <small>Lý do</small>
            <b className="txt">{g.why}</b>
          </div>
        )}
        <GoalHabits goal={g} td={td} readOnly={g.done} />
        {confirmDel ? (
          <div className="conf" role="alertdialog" aria-label="Xác nhận xóa mục tiêu">
            Xóa mục tiêu <b>“{g.title}”</b>? Các chặng sẽ bị xóa; việc đã đưa lên Lịch hoặc Hộp việc vẫn được giữ nguyên. Bạn vẫn có thể Hoàn tác ngay sau đó.
            <div className="row">
              <button
                type="button"
                className="tbtn lte"
                onClick={() => {
                  deleteGoal(g.id);
                  onDeleted();
                }}
              >
                Xóa mục tiêu
              </button>
              <button type="button" className="tbtn" onClick={() => setConfirmDel(false)}>
                Giữ lại
              </button>
            </div>
          </div>
        ) : (
          <div className="gEnd">
            {!g.done && !finished && (
              <button type="button" className="gFin" onClick={toggleDone}>
                <Icon name="check" />
                Hoàn thành mục tiêu
              </button>
            )}
            <button type="button" className="gDel" onClick={() => setConfirmDel(true)}>
              Xóa mục tiêu
            </button>
          </div>
        )}
      </div>
      </div>

      {taskT && (
        <TaskSheet
          goalId={g.id}
          target={taskT}
          onClose={() => setTaskT(null)}
          onFocus={() => {
            const t = taskT.title;
            setTaskT(null);
            onFocus(t);
          }}
          onSchedule={() => {
            setSchedT(taskT);
            setTaskT(null);
          }}
        />
      )}
      {schedT && <SchedSheet goalId={g.id} target={schedT} td={td} onClose={() => setSchedT(null)} />}
    </div>
  );
}
