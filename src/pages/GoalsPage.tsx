import { VatForm } from '../components/task-form/moi';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { GoalBloom } from '../components/GoalBloom';
import { Icon } from '../components/Icon';
import {
  currentMilestone,
  goalTaskCounts,
  goalTaskDone,
  goalTaskWhen,
  indexTasks,
  milestoneDone,
  nextTask,
  goalWeekMinutes,
  paceDays,
  progress,
  splitTaskDuration,
} from '../lib/goals';
import { DEFAULT_GOAL_HOURS, GOAL_EXAMPLES, type GoalExample } from '../lib/goalForm';
import { habitsOfGoal, weekCount } from '../lib/habits';
import { isRealEnter } from '../lib/keys';
import { diffDays, fmtDuration, WEEKDAY_SHORT, weekday, type IsoDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import { acceptSuggestion, addFirstGoalTask, addGoalTask, addMilestone, rejectSuggestion, toggleGoalDone, toggleGoalTask } from '../store/goals';
import { useStore } from '../store/store';
import type { Goal, Label } from '../store/types';
import { GoalForm } from './goals/GoalForm';
import { SchedSheet, TaskSheet, type TaskTarget } from './goals/TaskSheets';
import { Bar, Chev, TickBtn } from './habits/s3';
import { EM, itChuyenDong, Xo } from '../ui/Xo';
import './goals.css';

/** "T6 15/01/2027" */
const fullDate = (iso: IsoDate) => `${WEEKDAY_SHORT[weekday(iso)]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const isTyping = (el: HTMLElement | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

type Idx = ReturnType<typeof indexTasks>;

function GoalRow({ g, color, td, idx, selected, onSelect }: { g: Goal; color: string; td: IsoDate; idx: Idx; selected: boolean; onSelect: (id: string) => void }) {
  const pc = Math.round((g.done ? 1 : progress(g, idx)) * 100);
  const late = !g.done && !!g.due && diffDays(g.due, td) < 0;
  return (
    <li>
      <button type="button" className="rowBtn" data-id={g.id} aria-current={selected ? 'true' : undefined} style={{ ['--lc' as string]: color }} onClick={() => onSelect(g.id)}>
        <span className="tx">
          <span className="gTen">
            <b>{g.title}</b>
            {late ? <span className="val lte">quá hạn</span> : <span className="val">{pc}%</span>}
          </span>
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
            {!goals.length && <p>Từng bước nhỏ tới đích lớn</p>}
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
          onDone={() => {
            const id = form.editing!.id;
            closeForm();
            setSel(id, mOpen);
            toggleGoalDone(id);
          }}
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
  onFocus: (title: string) => void;
}

function Detail({ g, td, open, label, tasksIdx, onBack, onPin, onEdit, onFocus }: DetailProps) {
  const c = label.color;
  const som = paceDays(g, tasksIdx, td);
  const habits = useStore((st) => st.data.habits);
  const kem = habitsOfGoal(habits, g.id);
  const tuan = goalWeekMinutes(g, tasksIdx, td);
  const gio = (g.hours ?? DEFAULT_GOAL_HOURS) * 60;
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
  /** chặng đang mở phần việc đã xong */
  const [xemXong, setXemXong] = useState<Record<string, boolean>>({});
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
  const nhip = som === null || overdue ? '' : som > 0 ? `sớm hơn kế hoạch ${som} ngày` : som < 0 ? `chậm hơn kế hoạch ${-som} ngày` : 'đúng kế hoạch';

  const submitStage = () => {
    const id = addMilestone(g.id, msName);
    if (!id) return;
    setOvr((o) => ({ ...o, [id]: true }));
    setMsName('');
    setAddingMs(false);
  };

  const nxMs = nx ? g.milestones[nx.milestone] : null;
  const nxTitle = nx ? (nx.task.taskId && tasksIdx.get(nx.task.taskId)?.title) || nx.task.title : '';
  const nxTg = nx && nxMs ? targetOf(nxMs.id, nx.task) : null;

  const one = g.milestones.length === 1;

  // tích xong việc kế tiếp: việc cũ mờ đi, việc sau trượt lên, các hàng bên dưới dồn vào chỗ trống
  const det = useRef<HTMLDivElement>(null);
  const viTri = useRef<Map<Element, number> | null>(null);
  const [vuaXong, setVuaXong] = useState<string | null>(null);
  const hangDuoi = () => det.current?.querySelectorAll('.stgHd,.tsk,.gDa,.stgFoot,.gAddS') ?? [];
  const xongKeTiep = () => {
    if (!nx || !nxMs) return;
    if (!itChuyenDong()) {
      viTri.current = new Map([...hangDuoi()].map((e) => [e, e.getBoundingClientRect().top]));
      setVuaXong(nxTitle);
    }
    toggleGoalTask(g.id, nxMs.id, nx.task.id);
  };
  const nxId = nx?.task.id;
  useLayoutEffect(() => {
    const cu = viTri.current;
    viTri.current = null;
    if (!cu) return;
    for (const e of hangDuoi()) {
      const lech = (cu.get(e) ?? NaN) - e.getBoundingClientRect().top;
      if (lech && typeof e.animate === 'function') e.animate([{ transform: `translateY(${lech}px)` }, { transform: 'none' }], { duration: 360, delay: 120, easing: EM, fill: 'backwards' });
    }
  }, [nxId]);
  useEffect(() => {
    if (vuaXong === null) return;
    const id = window.setTimeout(() => setVuaXong(null), 620);
    return () => window.clearTimeout(id);
  }, [vuaXong, nxId]);

  return (
    <div ref={det} className={'det' + (open ? ' open' : '')} style={{ ['--lc' as string]: c }} aria-label="Chi tiết mục tiêu" role="region">
      <button type="button" className="back" onClick={onBack}>
        <Icon name="chevL" />
        Mục tiêu
      </button>
      <div className="gT">
        <h2>{g.title}</h2>
        <button type="button" className="gBut" onClick={onEdit} aria-label={`Sửa mục tiêu ${g.title}`} title="Sửa">
          <Icon name="pen" />
          Sửa
        </button>
      </div>
      <p className="gDong num">
        {counts.taskTotal > 0 ? `${counts.taskDone}/${counts.taskTotal} việc` : g.done ? 'Đã xong' : 'Chưa có việc'}
        {!g.done && dueRel && (
          <>
            {', '}
            <span className={overdue ? 'lte' : undefined} title={`Hạn ${fullDate(g.due!)}`}>{dueRel}</span>
          </>
        )}
        {nhip && (
          <>
            {', '}
            <b className={som! < 0 ? 'lte' : undefined}>{nhip}</b>
          </>
        )}
      </p>
      <Bar pct={pct} label="Tiến độ mục tiêu" />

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
      ) : nx && nxMs && nxTg ? (
        <div className="gKeO">
          <div key={nxId} className={'gKe' + (vuaXong !== null ? ' moi' : '')}>
            <TickBtn on={false} color={c} label={`Đánh dấu xong ${nxTitle}`} onClick={xongKeTiep} />
            <button type="button" className="gKeT" aria-label={`Việc ${nxTitle}${nxTg.when ? `, ${nxTg.when}` : ''}. Chạm để sửa, xếp lịch hoặc xóa`} onClick={() => setTaskT(nxTg)}>
              <small>Kế tiếp</small>
              <b>{nxTitle}</b>
            </button>
            <div className="gKeN">
              <button type="button" className="gGio" aria-label={nxTg.start !== undefined ? `Đổi giờ, đang là ${nxTg.when}` : 'Xếp giờ'} onClick={() => setSchedT(nxTg)}>
                <Icon name="cal" />
              {nxTg.start !== undefined ? nxTg.when : 'Xếp giờ'}
              </button>
              <button type="button" className="btn" onClick={() => onFocus(nxTitle)}>
                <Icon name="play" />
                Tập trung
              </button>
            </div>
          </div>
          {vuaXong !== null && (
            <div key={`xong-${nxId}`} className="gKe cu" aria-hidden="true">
              <span className="gKeV">
                <Icon name="check" />
              </span>
              <span className="gKeT">
                <small>Vừa xong</small>
                <b>{vuaXong}</b>
              </span>
            </div>
          )}
        </div>
      ) : null}

      <div className="gCols">
      <div className="gMain">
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
            // việc kế tiếp đã đứng riêng ở trên nên không lặp lại; việc xong gom thành một dòng, chạm mới mở
            const conLai = m.tasks.filter((t) => t.suggested || (!goalTaskDone(t, tasksIdx) && t.id !== nx?.task.id));
            const daXong = realTasks.filter((t) => goalTaskDone(t, tasksIdx));
            const moXong = xemXong[m.id] ?? isDone;
            const heading = one && m.title === 'Các việc cần làm' ? 'Danh sách việc' : m.title;
            const hang = (t: (typeof m.tasks)[number]) => {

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
            };
            return (
              <li key={m.id} className={'stg' + (isOpen ? ' open' : '') + (isDone ? ' sDone' : isActive ? ' sCur' : '')}>
                <button type="button" className="stgHd" aria-expanded={isOpen} onClick={() => setOvr((o) => ({ ...o, [m.id]: !isOpen }))}>
                  <span className="tx">{heading}</span>
                  <span className={'val num' + (lateS ? ' lte' : '')} aria-label={isDone ? 'Đã xong' : `${nDone} trên ${realTasks.length} việc${lateS ? ', quá hạn' : ''}`}>
                    {isDone ? 'Xong' : realTasks.length ? `${nDone}/${realTasks.length}` : isOpen ? '' : 'chưa có việc'}
                  </span>
                  <Chev />
                </button>
                <Xo open={isOpen}>
                  <div className="tasks">
                    {conLai.length > 0 && <ul>{conLai.map(hang)}</ul>}
                    {daXong.length > 0 && (
                      <Xo open={moXong}>
                        <ul>{daXong.map(hang)}</ul>
                      </Xo>
                    )}
                    {daXong.length > 0 && !isDone && (
                      <button type="button" className="gDa" aria-expanded={moXong} onClick={() => setXemXong((x) => ({ ...x, [m.id]: !moXong }))}>
                        {moXong ? 'Ẩn việc đã xong' : `Xem ${daXong.length} việc đã xong`}
                        <Chev />
                      </button>
                    )}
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
                            <Icon name="plus" />
                            Thêm việc
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </Xo>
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
              <Icon name="plus" />
              {g.milestones.length > 1 ? 'Thêm chặng' : 'Chia thành nhiều chặng'}
            </button>
          ))}
      </div>

      {!g.done && (
        <div className="gSide">
          <div>
            <p><span>Tập trung tuần này</span><b className="num">{tuan ? fmtDuration(tuan) : '0'} / {fmtDuration(gio)}</b></p>
            <Bar pct={(tuan / gio) * 100} label="Giờ đã làm tuần này" />
          </div>
          {kem.map((h) => {
            const n = weekCount(h, td);
            return (
              <div key={h.id}>
                <p><span>{h.name}</span><b className="num">{n}/{h.perWeek}</b></p>
                <Bar pct={(n / h.perWeek) * 100} label={`${h.name}, số buổi tuần này`} />
              </div>
            );
          })}
        </div>
      )}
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
