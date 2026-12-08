import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import {
  activeGoalCount,
  addMonthsKeepDay,
  currentMilestone,
  goalTaskDone,
  goalTaskWhen,
  indexTasks,
  MAX_HOURS_PER_WEEK,
  milestoneDone,
  nextTask,
  pace,
  progress,
  validateGoalForm,
} from '../lib/goals';
import { DEFAULT_GOAL_HOURS, defaultGoalLabel, exampleLabelId, GOAL_EXAMPLES, goalExtrasSummary, hasGoalExtras, type GoalExample } from '../lib/goalForm';
import { isRealEnter } from '../lib/keys';
import { diffDays, fmtDate, type IsoDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import {
  acceptSuggestion,
  addGoalTask,
  addMilestone,
  createGoal,
  deleteGoal,
  rejectSuggestion,
  sendMilestoneToInbox,
  suggestSplit,
  toggleGoalDone,
  toggleGoalTask,
  updateGoal,
} from '../store/goals';
import { useStore } from '../store/store';
import type { Goal, Label } from '../store/types';
import { GoalHabits } from './goals/GoalHabits';
import { GoalDuePicker } from '../components/GoalDuePicker';
import './goals.css';

const dm = (iso?: IsoDate) => (iso ? fmtDate(iso) : '');
/** Hạn so với hôm nay: "còn 5 ngày", "hạn hôm nay", "trễ 3 ngày". */
function dueRel(due: IsoDate | undefined, td: IsoDate): { text: string; late: boolean } | null {
  if (!due) return null;
  const d = diffDays(due, td);
  if (d > 0) return { text: `còn ${d} ngày`, late: false };
  if (d === 0) return { text: 'hạn hôm nay', late: true };
  return { text: `trễ ${-d} ngày`, late: true };
}

function Pie({ p, color }: { p: number; color: string }) {
  const r = 10.5;
  const c = 2 * Math.PI * r;
  return (
    <svg className="pie" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r={r} fill="none" stroke="rgba(255,255,255,.15)" strokeWidth="3" />
      <circle cx="14" cy="14" r={r} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(c * p).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 14 14)" />
    </svg>
  );
}

const CHECK = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

export function GoalsPage() {
  const data = useStore((s) => s.data);
  const { today: td } = useClock();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const goals = data.goals;
  const tasksIdx = useMemo(() => indexTasks(data.tasks), [data.tasks]);
  const labelOf = (id: string): Label => data.labels.find((l) => l.id === id) ?? data.labels[data.labels.length - 1];

  const [open, setOpen] = useState<number | 'none'>(-1);
  const [showDone, setShowDone] = useState(false);
  const [showX, setShowX] = useState(false);
  const [more, setMore] = useState(false);
  const [form, setForm] = useState<{ editing: Goal | null } | null>(null);
  const [addingMs, setAddingMs] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  const selId = sp.get('g') ?? goals[0]?.id ?? '';
  const g = goals.find((x) => x.id === selId) ?? goals[0];
  const setSel = (id: string) => {
    setSp(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('g', id);
        return n;
      },
      { replace: true },
    );
    setOpen(-1);
    setAddingMs(false);
  };

  const act = goals.filter((x) => !x.done);
  const dn = goals.filter((x) => x.done);

  const openForm = (editing: Goal | null) => {
    opener.current = document.activeElement as HTMLElement | null;
    setForm({ editing });
  };
  const closeForm = () => {
    setForm(null);
    opener.current?.focus?.();
  };

  useEffect(() => {
    if (sp.get('new')) {
      openForm(null);
      // xóa tham số để tải lại hoặc bấm Back không tự mở form nữa
      setSp(
        (p) => {
          const n = new URLSearchParams(p);
          n.delete('new');
          return n;
        },
        { replace: true },
      );
    }
    // chỉ khi mở trang
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // đổi hoặc xóa mục tiêu thì đóng chặng đang mở của mục tiêu trước
  const gId = g?.id;
  useEffect(() => {
    setOpen(-1);
    setAddingMs(false);
  }, [gId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      // đang có hộp thoại khác (Cài đặt, Phím tắt, Ctrl K) thì không mở form
      if (e.key.toLowerCase() === 'n' && !form && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        openForm(null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (!more) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('#gmore, #gpop')) setMore(false);
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [more]);

  const row = (x: Goal) => {
    const c = labelOf(x.labelId).color;
    const pc = pace(x, tasksIdx, td);
    const p = progress(x, tasksIdx);
    // mục tiêu đang xem: % và hạn đã có ở khung chi tiết nên chip chỉ giữ vòng tiến độ + tên (để nhận ra đang chọn gì)
    const cur = x.id === g?.id;
    return (
      <div
        key={x.id}
        className={'go' + (cur ? ' sel' : '') + (x.done ? ' dn' : '')}
        style={{ ['--c' as string]: c }}
        role="button"
        tabIndex={0}
        aria-label={`${x.title}, ${x.done ? 'đã xong' : Math.round(p * 100) + '%'}${x.due ? ', hạn ' + dm(x.due) : ''}`}
        aria-current={cur ? 'true' : undefined}
        title={x.title}
        onClick={() => {
          setSel(x.id);
          setMore(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSel(x.id);
            setMore(false);
          }
        }}
      >
        <Pie p={p} color={c} />
        <span className="nm">{x.title}</span>
        {!cur && <span className="pp">{x.done ? '✓' : `${Math.round(p * 100)}%`}</span>}
        {!cur && <span className={'dd' + (!x.done && pc.tone === 'lag' ? ' lag' : '')}>{dm(x.due)}</span>}
      </div>
    );
  };

  const all = [...act, ...dn];
  let tabs: React.ReactNode;
  if (all.length <= 4) {
    tabs = (
      <>
        {act.map(row)}
        {dn.length > 0 && <span className="gsep" />}
        {dn.map(row)}
      </>
    );
  } else {
    const vis = act.slice(0, 3);
    if (g && !vis.includes(g)) vis[2] = g;
    const rest = all.filter((x) => !vis.includes(x));
    const ra = rest.filter((x) => !x.done);
    const rd = rest.filter((x) => x.done);
    tabs = (
      <>
        {vis.map(row)}
        <button className="gmore" type="button" id="gmore" onClick={() => setMore((v) => !v)} aria-expanded={more}>
          + {rest.length} khác ▾
        </button>
        {more && (
          <div className="gpop" id="gpop">
            {ra.length > 0 && <div className="gk">Đang theo đuổi</div>}
            {ra.map(row)}
            {rd.length > 0 && <div className="gk">Đã xong</div>}
            {rd.map(row)}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="pg-goals" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Mục tiêu" sub={`${activeGoalCount(goals)} đang theo đuổi`}>
        <button className="b w" type="button" id="addG" title="Thêm mục tiêu (phím N)" onClick={() => openForm(null)}>
          <Icon name="plus" />
          Mục tiêu
        </button>
      </PageHeader>
      <div className="body">
        <section className="gl" aria-label="Danh sách mục tiêu">
          {tabs}
        </section>
        <section className="dt" aria-label="Chi tiết mục tiêu">
          {!g ? (
            <div className="empty">
              <EmptyState
                art="goal"
                title="Chưa có mục tiêu nào"
                description="Một mục tiêu tốt có con số và hạn chót. Nhịp sẽ giữ chỗ trong Lịch cho bạn."
                action={
                  <button className="b w" type="button" onClick={() => openForm(null)}>
                    Tạo mục tiêu <kbd style={{ background: 'rgba(0,0,0,.12)', color: '#13221A' }}>N</kbd>
                  </button>
                }
              />
            </div>
          ) : (
            <Detail
              key={g.id}
              g={g}
              td={td}
              labelOf={labelOf}
              tasksIdx={tasksIdx}
              open={open}
              setOpen={setOpen}
              showDone={showDone}
              setShowDone={setShowDone}
              showX={showX}
              setShowX={setShowX}
              addingMs={addingMs}
              setAddingMs={setAddingMs}
              onEdit={() => openForm(g)}
              onFocus={(title) => nav(`/tap-trung?task=${encodeURIComponent(title)}&min=25&p=${g.labelId}`)}
            />
          )}
        </section>
      </div>
      {form && (
        <GoalForm
          editing={form.editing}
          labels={data.labels}
          td={td}
          onClose={closeForm}
          onSaved={(id) => {
            closeForm();
            if (id) setSel(id);
          }}
        />
      )}
    </div>
  );
}

interface DetailProps {
  g: Goal;
  td: IsoDate;
  labelOf: (id: string) => Label;
  tasksIdx: ReturnType<typeof indexTasks>;
  open: number | 'none';
  setOpen: (n: number | 'none') => void;
  showDone: boolean;
  setShowDone: (v: boolean) => void;
  showX: boolean;
  setShowX: (v: boolean) => void;
  addingMs: boolean;
  setAddingMs: (v: boolean) => void;
  onEdit: () => void;
  onFocus: (title: string) => void;
}

function Detail({ g, td, labelOf, tasksIdx, open, setOpen, showDone, setShowDone, showX, setShowX, addingMs, setAddingMs, onEdit, onFocus }: DetailProps) {
  const lab = labelOf(g.labelId);
  const c = lab.color;
  const pc = pace(g, tasksIdx, td);
  const ci = currentMilestone(g, tasksIdx);
  const p = progress(g, tasksIdx);
  const nx = nextTask(g, tasksIdx);
  const doneIdx = g.milestones.map((_, i) => i).filter((i) => milestoneDone(g.milestones[i], tasksIdx));
  // Một chặng duy nhất là chặng "Về đích" tự tạo: không gọi là "chặng", luôn hiện việc của nó. Chỉ khi có từ 2 chặng mới gộp các chặng đã xong.
  const multi = g.milestones.length > 1;
  const allStagesDone = g.milestones.length > 0 && doneIdx.length === g.milestones.length;
  const hideDoneStages = multi && !allStagesDone;
  const realAll = g.milestones.map((m) => m.tasks.filter((t) => !t.suggested));
  const taskTotal = realAll.reduce((n, r) => n + r.length, 0);
  const taskDone = realAll.reduce((n, r) => n + r.filter((t) => goalTaskDone(t, tasksIdx)).length, 0);
  const emptyStages = realAll.filter((r) => r.length === 0).length;
  const goalRel = g.done ? null : dueRel(g.due, td);
  const [msName, setMsName] = useState('');

  // Lộ trình: mỗi chặng một bước có dấu (✓ đã xong, số đang làm, số mờ sắp tới); các chặng đã xong gộp thành một dòng ở đầu
  const stageCount = g.milestones.length;
  const doneNames = doneIdx.map((i) => g.milestones[i].title);
  const items: React.ReactNode[] = [];
  // thu gọn: một dòng thay cho các chặng đã xong; mở ra thì dòng này biến mất, nút Ẩn nằm cạnh tiêu đề Lộ trình
  const canFoldDone = hideDoneStages && doneIdx.length > 0;
  if (canFoldDone && !showDone) {
    items.push(
      <li className="rs rs-grp" key="grp">
        <span className="rd-mk ok" aria-hidden="true">
          {CHECK}
        </span>
        <button className="rd-grp" type="button" aria-expanded={false} onClick={() => setShowDone(true)}>
          <span className="rd-grp-t">
            Đã xong {doneIdx.length} chặng
            <span className="rd-grp-n">{doneNames.join(' · ')}</span>
          </span>
          <em>Xem lại</em>
        </button>
      </li>,
    );
  }
  let seenLater = false;

  g.milestones.forEach((m, i) => {
    const isDone = milestoneDone(m, tasksIdx);
    if (isDone && hideDoneStages && !showDone && open !== i) return;
    const realTasks = m.tasks.filter((t) => !t.suggested);
    const x = realTasks.filter((t) => goalTaskDone(t, tasksIdx)).length;
    const isActiveStage = i === ci && !g.done;
    const isLater = !isDone && !isActiveStage;
    const isCur = open === 'none' ? false : open === -1 ? isActiveStage || !multi : i === open;
    if (multi && isLater && i > ci && !seenLater) {
      seenLater = true;
      items.push(
        <li className="rd-sep" key="later" aria-hidden="true">
          Các chặng sau
        </li>,
      );
    }
    const unscheduled = realTasks.filter((t) => !goalTaskDone(t, tasksIdx) && !(t.taskId && tasksIdx.has(t.taskId))).length;
    const doneCount = x;
    const pct = realTasks.length ? Math.round((x / realTasks.length) * 100) : 0;
    const rel = isActiveStage ? dueRel(m.due, td) : null;
    const count = !realTasks.length ? 'Chưa có việc' : isDone ? `${realTasks.length} việc` : isActiveStage ? `${x}/${realTasks.length} việc` : `${realTasks.length} việc`;
    const toggle = (el: HTMLElement) => {
      const willOpen = !isCur;
      setOpen(willOpen ? i : 'none');
      if (willOpen) requestAnimationFrame(() => el.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
    };
    items.push(
      <li key={m.id} className={'rs' + (isDone ? ' is-done' : isActiveStage ? ' is-now' : ' is-later')}>
        {multi && (
          <span className={'rd-mk' + (isDone ? ' ok' : isActiveStage ? ' now' : '')} aria-hidden="true">
            {isDone ? CHECK : i + 1}
          </span>
        )}
        <section className={'sx' + (isCur ? ' cur' : '') + (isDone ? ' dn' : '') + (isActiveStage ? ' now' : '')}>
          <div
            className="sh"
            role="button"
            tabIndex={0}
            aria-expanded={isCur}
            onClick={(e) => toggle(e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              toggle(e.currentTarget);
            }}
          >
            <span className="sh-main">
              <span className="sn">{m.title}</span>
              <span className="smeta">
                {multi && isActiveStage && <span className="smeta-now">Chặng {i + 1}/{stageCount}</span>}
                {isDone && <span className="smeta-ok">Đã xong</span>}
                <span>{count}</span>
                {m.due && <span>hạn {dm(m.due)}</span>}
                {rel && <span className={rel.late ? 'smeta-late' : ''}>{rel.text}</span>}
              </span>
            </span>
            {isActiveStage && realTasks.length > 0 && (
              <span className="sbar" aria-hidden="true">
                <i style={{ width: `${pct}%` }} />
              </span>
            )}
            <span className="sh-chev" aria-hidden="true">
              <Icon name="chevR" size={14} />
            </span>
          </div>
          {isCur && (
            <div className="tk">
              {doneCount > 0 && !isDone && (
                <button className="dsum dsum-t" type="button" aria-expanded={showX} onClick={() => setShowX(!showX)}>
                  <span>{doneCount} việc đã xong</span>
                  <em>{showX ? 'Ẩn' : 'Hiện'}</em>
                </button>
              )}
              {m.tasks.map((t) => {
                const tDone = goalTaskDone(t, tasksIdx);
                if (t.suggested)
                  return (
                    <div className="t ai" key={t.id}>
                      <span className="cb" />
                      <span>{t.title}</span>
                      <span className="aiq">
                        <button type="button" onClick={() => acceptSuggestion(g.id, m.id, t.id)}>
                          Nhận
                        </button>
                        <button type="button" onClick={() => rejectSuggestion(g.id, m.id, t.id)}>
                          Bỏ
                        </button>
                      </span>
                    </div>
                  );
                if (tDone && !showX && !isDone) return null;
                // việc tiếp theo đã có giờ ở thẻ phía trên, không lặp lại ở danh sách
                const when = nx?.task.id === t.id ? '' : goalTaskWhen(t, tasksIdx, td);
                return (
                  <div
                    className={'t' + (tDone ? ' x' : '')}
                    key={t.id}
                    role="checkbox"
                    aria-checked={tDone}
                    tabIndex={0}
                    onClick={() => toggleGoalTask(g.id, m.id, t.id)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggleGoalTask(g.id, m.id, t.id))}
                  >
                    <span className="cb">{CHECK}</span>
                    <span>{(t.taskId && tasksIdx.get(t.taskId)?.title) || t.title}</span>
                    {when && !tDone && <span className="sch">{when}</span>}
                  </div>
                );
              })}
              <label className="addt">
                <Icon name="plus" />
                <input
                  placeholder="Thêm việc…"
                  autoComplete="off"
                  onKeyDown={(e) => {
                    if (!isRealEnter(e)) return;
                    const el = e.currentTarget;
                    if (!el.value.trim()) return;
                    addGoalTask(g.id, m.id, el.value);
                    el.value = '';
                    setOpen(i);
                  }}
                />
              </label>
              <div className="tk-acts">
                {!m.tasks.length && (
                  <button className="lnk" type="button" onClick={() => (suggestSplit(g.id, m.id), setOpen(i))}>
                    ✦ Nhịp chia nhỏ giúp
                  </button>
                )}
                {unscheduled > 0 && (
                  <button className="lnk" type="button" onClick={() => sendMilestoneToInbox(g.id, m.id)}>
                    Đưa {unscheduled} việc vào Hộp việc →
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </li>,
    );
  });

  return (
    <>
      <div className="hd" style={{ ['--c' as string]: c }}>
        <div style={{ minWidth: 0 }}>
          <h2 title={`Nhãn: ${lab.name}`}>
            <i className="dot" style={{ background: c }} aria-hidden="true" />
            {g.title}
          </h2>
          {g.why && <div className="why">{g.why}</div>}
        </div>
        <button className="b sm" type="button" onClick={onEdit}>
          Sửa
        </button>
      </div>
      <div className="cols" style={{ ['--c' as string]: c }}>
        <div className="cmain">
          {nx ? (
            <div className="next">
              <div style={{ minWidth: 0 }}>
                <small>
                  <i className="dot" style={{ background: c }} aria-hidden="true" />
                  Việc tiếp theo{nx.milestone !== ci ? ` · ${g.milestones[nx.milestone].title}` : ''}
                </small>
                <div className="next-row">
                  <strong>{nx.task.title}</strong>
                  {goalTaskWhen(nx.task, tasksIdx, td) && <span className="nw">{goalTaskWhen(nx.task, tasksIdx, td)}</span>}
                </div>
              </div>
              <button className="b w sm" type="button" onClick={() => onFocus(nx.task.title)}>
                <svg className="i" viewBox="0 0 10 10" style={{ width: 9, height: 9, fill: 'currentColor', stroke: 'none' }}>
                  <path d="M2 1l7 4-7 4z" />
                </svg>
                Tập trung
              </button>
            </div>
          ) : (
            !g.done &&
            ci < g.milestones.length && (
              <div className="next">
                <div>
                  <small>
                    <i className="dot" style={{ background: c }} aria-hidden="true" />
                    {multi ? 'Chặng hiện tại chưa có việc' : 'Chưa có việc nào'}
                  </small>
                  <strong>{g.milestones[ci].title}</strong>
                </div>
                {g.milestones[ci].tasks.length === 0 ? (
                  <button className="b w sm" type="button" onClick={() => (suggestSplit(g.id, g.milestones[ci].id), setOpen(ci))}>
                    ✦ Nhịp chia nhỏ giúp
                  </button>
                ) : (
                  <button className="b w sm" type="button" onClick={() => setOpen(ci)}>
                    Xem việc đề xuất
                  </button>
                )}
              </div>
            )
          )}
          {allStagesDone && !g.done && (
            <div className="gdone" role="status">
              <div>
                <strong>Đã xong mọi việc</strong>
                <span>Mục tiêu đã đạt chưa? Bấm để đánh dấu hoàn thành.</span>
              </div>
              <button className="b w sm" type="button" onClick={() => toggleGoalDone(g.id)}>
                ✓ Hoàn thành mục tiêu
              </button>
            </div>
          )}
          <div className="stg">
            {multi && (
              <div className="rd-hd">
                <b>Lộ trình</b>
                <span>
                  {doneIdx.length}/{stageCount} chặng xong
                </span>
                {canFoldDone && showDone && (
                  <button className="rd-hide" type="button" aria-expanded onClick={() => setShowDone(false)}>
                    Ẩn chặng đã xong
                  </button>
                )}
              </div>
            )}
            <ol className={'rd' + (multi ? '' : ' single')}>{items}</ol>
            {!g.done &&
              (addingMs ? (
                <label className="addt" style={{ marginTop: 8 }}>
                  <Icon name="plus" />
                  <input
                    autoFocus
                    value={msName}
                    placeholder="Tên chặng mới, Enter để thêm"
                    autoComplete="off"
                    onChange={(e) => setMsName(e.target.value)}
                    onKeyDown={(e) => {
                      if (isRealEnter(e)) {
                        e.preventDefault();
                        const id = addMilestone(g.id, msName);
                        if (id) {
                          setOpen(g.milestones.length);
                          setMsName('');
                          setAddingMs(false);
                        }
                      } else if (e.key === 'Escape') {
                        setMsName('');
                        setAddingMs(false);
                      }
                    }}
                    onBlur={() => !msName.trim() && setAddingMs(false)}
                  />
                </label>
              ) : (
                <button className="addm" type="button" onClick={() => setAddingMs(true)}>
                  <Icon name="plus" size={16} />
                  {multi ? 'Thêm chặng' : 'Chia thành nhiều chặng'}
                </button>
              ))}
          </div>
        </div>
        <aside className="cprops">
          <div className="p">
            <small>Tiến độ</small>
            <div className="prog-top">
              <b>{Math.round(p * 100)}%</b>
              {!g.done && <span className={'pace-pill ' + pc.tone}>{pc.text}</span>}
            </div>
            <div className="pbar" role="progressbar" aria-label="Tiến độ mục tiêu" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
              <i style={{ width: `${Math.round(p * 100)}%`, background: `linear-gradient(90deg, ${c}, #7CE3B0)` }} />
            </div>
            <span className="psub">
              Xong {taskDone}/{taskTotal} việc
              {emptyStages > 0 && ` · ${emptyStages} chặng chưa có việc`}
            </span>
          </div>
          <dl className="p pfacts">
            <div>
              <dt>Đích</dt>
              <dd>{g.doneWhen}</dd>
            </div>
            {g.due && (
              <div>
                <dt>Hạn</dt>
                <dd>
                  {dm(g.due)}
                  {goalRel && <span className={'due-rel' + (goalRel.late ? ' late' : '')}>{goalRel.text}</span>}
                </dd>
              </div>
            )}
            <div>
              <dt>Mỗi tuần</dt>
              <dd>{g.hours} giờ</dd>
            </div>
          </dl>
          <GoalHabits goal={g} td={td} />
          {g.done ? (
            <button className="done-btn" type="button" onClick={() => toggleGoalDone(g.id)}>
              Mở lại mục tiêu
            </button>
          ) : (
            !allStagesDone && (
              <button className="done-lnk" type="button" onClick={() => toggleGoalDone(g.id)}>
                Đã đạt sớm? Đánh dấu hoàn thành
              </button>
            )
          )}
        </aside>
      </div>
    </>
  );
}

const PRESET_HOURS = [1, 2, 3, 5, 8];

function GoalForm({ editing, labels, td, onClose, onSaved }: { editing: Goal | null; labels: Label[]; td: IsoDate; onClose: () => void; onSaved: (id: string | null) => void }) {
  const defLabel = defaultGoalLabel(labels);
  const [title, setTitle] = useState(editing?.title ?? '');
  const [doneWhen, setDoneWhen] = useState(editing?.doneWhen ?? '');
  const [why, setWhy] = useState(editing?.why ?? '');
  const [due, setDue] = useState<IsoDate>(editing?.due ?? addMonthsKeepDay(td, 3));
  const [hours, setHours] = useState(editing?.hours ?? DEFAULT_GOAL_HOURS);
  const [labelId, setLabelId] = useState(editing?.labelId ?? defLabel);
  const [hOpen, setHOpen] = useState(!PRESET_HOURS.includes(editing?.hours ?? DEFAULT_GOAL_HOURS));
  // Mỗi tuần, Nhãn, Lý do gấp sau "Thêm chi tiết"; sửa mục tiêu có giá trị khác mặc định thì mở sẵn
  const [more, setMore] = useState(() => !!editing && hasGoalExtras({ hours: editing.hours ?? DEFAULT_GOAL_HOURS, labelId: editing.labelId, why: editing.why ?? '' }, defLabel));
  const nameRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const caretToEnd = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [hDraft, setHDraft] = useState(String(editing?.hours ?? DEFAULT_GOAL_HOURS));
  const hints = validateGoalForm({ title, doneWhen, due, hours }, td);
  const color = labels.find((l) => l.id === labelId)?.color ?? '#7CE3B0';
  const showExamples = !editing && !title.trim() && !doneWhen.trim();

  // chỉ đưa con trỏ vào ô Tên một lần khi mở form
  useEffect(() => {
    const id = setTimeout(() => nameRef.current?.focus(), 50);
    return () => clearTimeout(id);
  }, []);

  // sau khi bấm một ví dụ: con trỏ về cuối ô Tên để sửa tiếp ngay
  useEffect(() => {
    if (!caretToEnd.current) return;
    caretToEnd.current = false;
    const el = nameRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });

  const applyExample = (ex: GoalExample) => {
    setTitle(ex.title);
    setDoneWhen(ex.doneWhen);
    setDue(addMonthsKeepDay(td, ex.months));
    setHours(ex.hours);
    setHDraft(String(ex.hours));
    setHOpen(!PRESET_HOURS.includes(ex.hours));
    setLabelId((cur) => exampleLabelId(ex, labels, cur));
    caretToEnd.current = true;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      // có hộp thoại khác phủ lên (Ctrl K...) thì Esc thuộc về hộp thoại đó
      const dlgs = document.querySelectorAll('[aria-modal="true"]');
      if (dlgs.length && dlgs[dlgs.length - 1] !== formRef.current) return;
      closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hints.valid) return;
    const input = { title, doneWhen, hours, labelId, why, due };
    if (editing) {
      updateGoal(editing.id, input);
      onSaved(null);
    } else onSaved(createGoal(input));
  };

  return createPortal(
    <div className="pg-goals" style={{ display: 'contents' }}>
      <div
        className="scrim show"
        id="scrim"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <form ref={formRef} className="fm" role="dialog" aria-modal="true" aria-labelledby="fmT" autoComplete="off" onSubmit={submit} style={{ ['--fc' as string]: color }}>
          <div className="top">
            <div className="fm-hd">
              <i className="dot" style={{ background: color }} aria-hidden="true" />
              <h4 id="fmT">{editing ? 'Sửa mục tiêu' : 'Mục tiêu mới'}</h4>
              <button type="button" className="nx" aria-label="Đóng" onClick={onClose}>
                <Icon name="x" size={16} />
              </button>
            </div>
            <input ref={nameRef} className="big" placeholder="Tên mục tiêu, ví dụ: Thi TOEIC" aria-label="Tên mục tiêu" value={title} onChange={(e) => setTitle(e.target.value)} />
            {showExamples && (
              <div className="gex" role="group" aria-label="Ví dụ mục tiêu">
                <span>Thử ví dụ</span>
                {GOAL_EXAMPLES.map((ex) => (
                  <button key={ex.title} type="button" title={`Xong khi đạt: ${ex.doneWhen}`} onClick={() => applyExample(ex)}>
                    {ex.title}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="props">
            <div className="pr2">
              <span>
                <svg viewBox="0 0 24 24">
                  <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
                </svg>
                Xong khi đạt
              </span>
              <input className="tx" placeholder="750 điểm, chạy 5 km, đọc 6 cuốn…" aria-label="Xong khi đạt" value={doneWhen} onChange={(e) => setDoneWhen(e.target.value)} />
              {hints.doneWhen && <div className="hint w">{hints.doneWhen}</div>}
            </div>
            <div className="pr2">
              <span>
                <svg viewBox="0 0 24 24">
                  <rect x="3.5" y="5" width="17" height="15" rx="3" />
                  <path d="M3.5 10h17M8 3v4M16 3v4" />
                </svg>
                Hạn chót
              </span>
              <GoalDuePicker value={due} today={td} onChange={setDue} />
              {/* tổng giờ tính từ hạn và số giờ mỗi tuần; để ở đây nên vẫn thấy khi phần chi tiết thu gọn */}
              <div className={'hint ' + (hints.time.tone === 'ok' ? 'ok' : 'w')}>{hints.time.text}</div>
            </div>
            <button type="button" className={'fmore' + (more ? ' on' : '')} aria-expanded={more} aria-controls={more ? 'fmMore' : undefined} onClick={() => setMore((v) => !v)}>
              <span className="chev" aria-hidden="true">
                <Icon name="chevR" size={14} />
              </span>
              Thêm chi tiết
              {!more && <span className="sum">{goalExtrasSummary({ hours, labelId, why }, labels)}</span>}
            </button>
            {more && (
              <div id="fmMore">
                <div className="pr2">
                  <span>
                    <svg viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="8.5" />
                      <path d="M12 7.5V12l3 2" />
                    </svg>
                    Mỗi tuần
                  </span>
                  <div className="pls">
                    {PRESET_HOURS.map((h) => (
                      <button
                        key={h}
                        type="button"
                        className={!hOpen && hours === h ? 'on' : ''}
                        onClick={() => {
                          setHours(h);
                          setHDraft(String(h));
                          setHOpen(false);
                        }}
                      >
                        {h} giờ
                      </button>
                    ))}
                    {!hOpen && (
                      <button type="button" onClick={() => setHOpen(true)}>
                        Khác
                      </button>
                    )}
                    {hOpen && (
                      <label className="hin">
                        <input
                          type="number"
                          min={1}
                          max={MAX_HOURS_PER_WEEK}
                          step={1}
                          aria-label="Số giờ mỗi tuần"
                          value={hDraft}
                          autoFocus
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => {
                            setHDraft(e.target.value);
                            const v = Math.round(+e.target.value);
                            if (e.target.value !== '' && v >= 1 && v <= MAX_HOURS_PER_WEEK) setHours(v);
                          }}
                          onBlur={() => setHDraft(String(hours))}
                        />{' '}
                        giờ
                      </label>
                    )}
                  </div>
                </div>
                <div className="pr2">
                  <span>
                    <svg viewBox="0 0 24 24">
                      <path d="M3 12V4h8l10 10-8 8L3 12z" />
                      <circle cx="7.5" cy="8.5" r="1.3" />
                    </svg>
                    Nhãn
                  </span>
                  <div className="pls">
                    {labels.map((l) => (
                      <button key={l.id} type="button" className={l.id === labelId ? 'on' : ''} aria-pressed={l.id === labelId} onClick={() => setLabelId(l.id)}>
                        <i style={{ background: l.color }} />
                        {l.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="pr2">
                  <span>
                    <svg viewBox="0 0 24 24">
                      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
                    </svg>
                    Lý do
                  </span>
                  <input className="tx" placeholder="Không bắt buộc — giúp bạn nhớ vì sao bắt đầu" aria-label="Lý do" value={why} onChange={(e) => setWhy(e.target.value)} />
                </div>
              </div>
            )}
          </div>
          <div className="fa">
            <span className="kb">
              <b>Enter</b> để lưu · <b>Esc</b> để đóng
            </span>
            {editing && (
              <button
                className="b"
                type="button"
                style={{ color: '#FFB4A4' }}
                onClick={() => {
                  deleteGoal(editing.id);
                  onSaved(null);
                }}
              >
                Xóa
              </button>
            )}
            <button className="b" type="button" onClick={onClose}>
              Hủy
            </button>
            <button className="b w" type="submit" disabled={!hints.valid}>
              {editing ? 'Lưu' : 'Tạo mục tiêu'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
