import { useSapLai } from '../ui/sapLai';
import { useCoGoc } from '../lib/coGoc';
import { useLuiRa } from '../ui/truot';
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
} from '../lib/goals';
import { DEFAULT_GOAL_HOURS, GOAL_EXAMPLES, type GoalExample } from '../lib/goalForm';
import { habitsOfGoal, weekCount } from '../lib/habits';
import { isRealEnter } from '../lib/keys';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
import { focusUrl, type FocusTarget } from '../lib/focus';
import { diffDays, fmtDuration, WEEKDAY_SHORT, weekday, type IsoDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import { acceptSuggestion, addFirstGoalTask, deleteGoal, addGoalTask, addMilestone, rejectSuggestion, toggleGoalDone, toggleGoalTask } from '../store/goals';
import { useStore } from '../store/store';
import type { Goal, Label } from '../store/types';
import { ThemViec } from './goals/ThemViec';
import { GoalForm } from './goals/GoalForm';
import { SchedSheet, TaskSheet, type TaskTarget } from './goals/TaskSheets';
import { Bar, Chev, TickBtn, cuonToi } from './habits/s3';
import { EM, itChuyenDong, Xo } from '../ui/Xo';
import './goals.css';
import './muc-tieu-chi-tiet.css';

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

  const trangRef = useRef<HTMLDivElement>(null);
  useSapLai(trangRef);
  return (
    <div ref={trangRef} className="s3 s3page pg-goals">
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
              onFocus={(t) => nav(focusUrl({ ...t, minutes: 25, labelId: g.labelId }))}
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
  onFocus: (t: FocusTarget) => void;
}

function Detail({ g, td, open, label, tasksIdx, onBack, onPin, onEdit, onFocus }: DetailProps) {
  const c = label.color;
  const mobile = useMedia(MOBILE_Q);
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
  const [addingMs, setAddingMs] = useState(false);
  const [msName, setMsName] = useState('');
  const coGoiY = g.milestones.some((m) => m.tasks.some((t) => t.suggested));
  /** chặng đang mở phần việc đã xong */
  const [xemXong, setXemXong] = useState<Record<string, boolean>>({});
  const [taskT, setTaskT] = useState<TaskTarget | null>(null);
  const [schedT, setSchedT] = useState<TaskTarget | null>(null);
  const [hoiXoa, setHoiXoa] = useState(false);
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

  const { lui, ra } = useLuiRa(det, onBack);
  useCoGoc('co-chi-tiet', open && !ra);
  const nutSua = (
    <>
      <button type="button" className="gBut" onClick={onEdit} aria-label={`Sửa mục tiêu ${g.title}`} title="Sửa">
        <Icon name="pen" />
        Sửa
      </button>
      <button type="button" className="gBut gXoa" onClick={() => setHoiXoa((v) => !v)} aria-expanded={hoiXoa} aria-label={`Xóa mục tiêu ${g.title}`}>
        <Icon name="trash" />
        Xóa
      </button>
    </>
  );

  return (
    <div ref={det} className={'det' + (open ? ' open' : '')} style={{ ['--lc' as string]: c }} aria-label="Chi tiết mục tiêu" role="region">
      {mobile && (
        <div className="dTop">
          <button type="button" className="back" onClick={lui}>
            <Icon name="chevL" />
            Mục tiêu
          </button>
          {nutSua}
        </div>
      )}
      {!mobile && <div className="gNut">{nutSua}</div>}
      {hoiXoa && (
        <div ref={cuonToi} className="conf" role="alertdialog" aria-label="Xác nhận xóa mục tiêu" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setHoiXoa(false))}>
          Xóa mục tiêu <b>“{g.title}”</b>? Các chặng sẽ mất, việc đã đưa lên Lịch hoặc Hộp việc vẫn còn. Bạn có thể Hoàn tác ngay sau đó.
          <div className="row">
            <button
              type="button"
              className="tbtn lte"
              onClick={() => {
                setHoiXoa(false);
                deleteGoal(g.id);
                onBack();
              }}
            >
              Xóa mục tiêu
            </button>
            <button type="button" className="tbtn" autoFocus onClick={() => setHoiXoa(false)}>
              Giữ lại
            </button>
          </div>
        </div>
      )}
      <div className="gDau2">
      {(counts.taskTotal > 0 || g.done) && (
        <div className="ring" role="progressbar" aria-label="Tiến độ mục tiêu" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" className="rt" />
            <circle cx="60" cy="60" r="52" className={'rv' + (pct ? '' : ' rong')} style={{ strokeDashoffset: 326.7 * (1 - pct / 100) }} />
          </svg>
          <span className="n" aria-hidden="true">
            <b className="num">
              {pct}
              <i>%</i>
            </b>
          </span>
        </div>
      )}
      <div className="gChu">
      <h2>{g.title}</h2>
      {g.doneWhen && <p className="gDich">Đích: {g.doneWhen}</p>}
      <p className="gDong num">
        {(counts.taskTotal > 0 || g.done) && <span>{counts.taskTotal > 0 ? `${counts.taskDone}/${counts.taskTotal} việc` : 'Đã xong'}</span>}
        {!g.done && dueRel && (
          <>
            {counts.taskTotal > 0 && <i>, </i>}
            <span className={overdue ? 'lte' : undefined} title={`Hạn ${fullDate(g.due!)}`}>{counts.taskTotal > 0 ? dueRel : dueRel.replace(/^./, (x) => x.toUpperCase())}</span>
          </>
        )}
        {nhip && (
          <>
            <i>, </i>
            <b className={som! < 0 ? 'lte' : undefined}>{nhip}</b>
          </>
        )}
      </p>
      {!g.done && (
        <p className="gTuan num">
          <span className={tuan >= gio ? 'du' : undefined}>
            Tuần này đã tập trung <b>{tuan ? fmtDuration(tuan) : '0'}/{fmtDuration(gio)}</b>
          </span>
          {kem.map((h) => {
            const n = weekCount(h, td);
            return (
              <span key={h.id} className={n >= h.perWeek ? 'du' : undefined}>
                {h.name} <b>{n}/{h.perWeek} buổi</b>
              </span>
            );
          })}
        </p>
      )}
      </div>
      </div>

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
              <button type="button" className="btn" onClick={() => onFocus({ title: nxTitle, taskId: nx?.task.taskId })}>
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

      {counts.taskTotal === 0 && !g.done && !coGoiY && (
        <section className="gDau">
          <h3>Việc đầu tiên là gì?</h3>
          <p>Chọn một việc nhỏ làm được ngay tuần này.</p>
          <ThemViec
            nhan="Thêm việc đầu tiên"
            onThem={(v) => {
              const m0 = g.milestones[0];
              const id = m0 ? (addGoalTask(g.id, m0.id, v), m0.id) : addFirstGoalTask(g.id, v);
              if (id) {
                setOvr((o) => ({ ...o, [id]: true }));
                setAddingTo(id);
              }
            }}
          />
        </section>
      )}

      <div className="gCols">
      <div className="gMain">
        <ul className="rows">
          {g.milestones.map((m, i) => {
            const realTasks = m.tasks.filter((t) => !t.suggested);
            const nDone = realTasks.filter((t) => goalTaskDone(t, tasksIdx)).length;
            const isDone = milestoneDone(m, tasksIdx);
            const isActive = i === ci && !g.done;
            const isOpen = ovr[m.id] ?? ((isActive || one) && (counts.taskTotal > 0 || coGoiY));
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
                  <span className="gMoc" aria-hidden="true" style={{ ['--p' as string]: realTasks.length ? nDone / realTasks.length : 0 }}>
                    {isDone ? <Icon name="check" /> : i + 1}
                  </span>
                  <span className="tx">{heading}</span>
                  <span className={'val num' + (lateS ? ' lte' : '')} aria-label={isDone ? 'Đã xong' : `${nDone} trên ${realTasks.length} việc${lateS ? ', quá hạn' : ''}`}>
                    {isDone ? 'Xong' : realTasks.length ? `${nDone}/${realTasks.length}` : isOpen ? '' : 'chưa có việc'}
                  </span>
                  <Chev />
                </button>
                <Xo open={isOpen}>
                  <div className="tasks">
                    {isActive && realTasks.length > 1 && realTasks.length <= 16 && (
                      <div className="gVach" aria-hidden="true">
                        {realTasks.map((t, k) => (
                          <i key={t.id} className={k < nDone ? 'x' : undefined} />
                        ))}
                      </div>
                    )}
                    {conLai.length > 0 && <ul data-ngan={conLai.length > 2 && conLai.every((t) => !t.suggested && targetOf(m.id, t).title.length <= 22) ? '' : undefined}>{conLai.map(hang)}</ul>}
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
                          <ThemViec autoFocus nhan="Thêm việc" onThem={(v) => addGoalTask(g.id, m.id, v)} onDong={() => setAddingTo(null)} />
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
            <div className="gThem">
              <div className="gThemO">
                <input
                  autoFocus
                  value={msName}
                  placeholder="Tên chặng, vd: Luyện 5 đề ETS"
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
                <button type="button" className="gThemX" onClick={() => setAddingMs(false)}>
                  Hủy
                </button>
                <button type="button" className="gThemN" disabled={!msName.trim()} onClick={submitStage}>
                  Thêm
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="gAddS" onClick={() => setAddingMs(true)}>
              <Icon name="plus" />
              {g.milestones.length > 1 ? 'Thêm chặng' : 'Chia thành nhiều chặng'}
            </button>
          ))}
      </div>
      </div>

      {taskT && (
        <TaskSheet
          goalId={g.id}
          target={taskT}
          onClose={() => setTaskT(null)}
          onFocus={() => {
            const t = { title: taskT.title, taskId: g.milestones.flatMap((m) => m.tasks).find((x) => x.id === taskT.gtId)?.taskId };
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
