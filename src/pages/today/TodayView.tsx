import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BatDauStrip } from '../../components/BatDauStrip';
import { Icon } from '../../components/Icon';
import { ReplanDialog } from '../../components/ReplanDialog';
import { TaskForm } from '../../components/task-form/TaskForm';
import { CANH_LIST, canhGhiDe, canhHienTai, hieuUngCuaSettings, type HieuUng } from '../../lib/canh';
import { greetingName } from '../../lib/greetingName';
import { fmtClock, WEEKDAY_NAME, fromIso, weekday, addDays } from '../../lib/time';
import { parseQuickAdd } from '../../lib/quickadd';
import { currentGoogleBusy } from '../../lib/googleCalendar';
import { fmtHm, type DayTask } from '../../lib/todayState';
import { isLive } from '../../lib/todayState';
import { useMedia, MOBILE_Q } from '../../lib/useMedia';
import { haptic } from '../../lib/useDragMove';
import { stopSong, toggleSong, useSongOn } from '../../lib/tiengSong';
import { useAuth } from '../../store/auth';
import { toggleHabitDay } from '../../store/habits';
import { useStore } from '../../store/store';
import { useTodayUi } from '../../store/todayUi';
import { Garden } from './Garden';
import { DoneBar } from './DoneBar';
import { Lake, LAKE_MAX } from './Lake';
import { planIntoToday, slotToday } from './xepHomNay';
import { HabitSheet } from './HabitSheet';
import { DayListSheet, LightenSheet, ScenePanel, type DayFilter } from './TodaySheets';
import { useToday } from './useToday';
import { WorkBlock, type WorkActions } from './WorkBlock';
import './today.css';

/** Khóa localStorage của bản Hôm nay cũ (đồng hồ mặt trời kéo được, vườn cây, gợi ý): xóa một lần khi mở Hôm nay. */
const OLD_KEYS = ['nhip_today_v1', 'nhip_sky_t', 'nhip.hint.today-garden'];
export function clearOldTodayKeys(): void {
  try {
    for (const k of OLD_KEYS) localStorage.removeItem(k);
  } catch {
    /* bộ nhớ bị chặn: bỏ qua */
  }
}

const HELLO: Record<string, string> = {
  dawn: 'Ngày mới rồi,',
  day: 'Chào buổi sáng,',
  sunset: 'Chiều chậm lại,',
  rain: 'Mưa rồi,',
  night: 'Tối rồi,',
};

const LEVELS: HieuUng[] = ['full', 'light', 'off'];
const LEVEL_TEXT: Record<HieuUng, string> = { full: 'Hiệu ứng: đầy đủ', light: 'Hiệu ứng: nhẹ', off: 'Hiệu ứng: tắt' };

/**
 * Trang Hôm nay, dùng chung cho máy tính và điện thoại: lời chào theo cảnh, một khối việc chính (chọn bởi stateOf),
 * ô "Tiếp theo", thói quen. Nền là tranh (SceneArt) cộng hiệu ứng (SceneFx) do khung ứng dụng vẽ.
 */
export function TodayView({ mobile }: { mobile: boolean }) {
  const nav = useNavigate();
  const [pinned, setPinned] = useState<string | null>(null);
  const [keepPlan, setKeepPlan] = useState(false);
  const m = useToday(pinned, keepPlan);
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const patchTask = useStore((s) => s.patchTask);
  const patchTasks = useStore((s) => s.patchTasks);
  const say = useStore((s) => s.say);
  const name = greetingName(data.settings, useAuth((s) => s.profile));
  const canh = canhGhiDe() ?? canhHienTai(data.settings, m.now);
  const level = hieuUngCuaSettings(data.settings);
  const isMobileMq = useMedia(MOBILE_Q);
  const ngam = useTodayUi((s) => s.ngam);
  const setNgam = useTodayUi((s) => s.setNgam);
  const scenePanel = useTodayUi((s) => s.scenePanel);
  const setScenePanel = useTodayUi((s) => s.setScenePanel);
  const song = useSongOn();
  const [listOpen, setListOpen] = useState(false);
  const [listFilter, setListFilter] = useState<DayFilter>('all');
  const [habitOpen, setHabitOpen] = useState(false);
  const [lightenOpen, setLightenOpen] = useState(false);
  const [replan, setReplan] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const doneRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    clearOldTodayKeys();
    return () => {
      stopSong();
      useTodayUi.getState().setNgam(false);
      useTodayUi.getState().setScenePanel(false);
    };
  }, []);

  // Ngắm cảnh: ẩn cả thanh bên và thanh dưới (CSS theo html[data-ngam])
  useEffect(() => {
    const root = document.documentElement;
    if (ngam) root.dataset.ngam = '1';
    else delete root.dataset.ngam;
    return () => {
      delete root.dataset.ngam;
    };
  }, [ngam]);
  useEffect(() => {
    if (!ngam) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNgam(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ngam, setNgam]);

  // ----- Xong: việc cũ trượt mờ trái, việc kế tiếp nổi lên; thanh "Xong · tên việc  Hoàn tác" thay thông báo nổi -----
  const workRef = useRef<HTMLDivElement>(null);
  const lockUntil = useRef(0);
  const [ghost, setGhost] = useState<string | null>(null);
  const [workIn, setWorkIn] = useState(false);
  const [pulse, setPulse] = useState<{ i: number; key: number } | null>(null);
  const [bar, setBar] = useState<{ key: number; lead: string; name: string; hlen: number } | null>(null);
  const [closed, setClosed] = useState(false);
  const seq = useRef(0);
  const motion = level !== 'off' && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const closeBar = useCallback(() => setBar(null), []);
  useEffect(() => {
    if (!ghost && !workIn) return;
    const id = setTimeout(() => {
      setGhost(null);
      setWorkIn(false);
    }, 520);
    return () => clearTimeout(id);
  }, [ghost, workIn]);
  useEffect(() => {
    if (!pulse) return;
    const id = setTimeout(() => setPulse(null), 1600);
    return () => clearTimeout(id);
  }, [pulse]);
  const showBar = (lead: string, name: string) => {
    useStore.getState().dismissToast();
    setBar({ key: ++seq.current, lead, name, hlen: useStore.getState().history.length });
  };
  const undoBar = () => {
    const st = useStore.getState();
    if (bar && st.history.length === bar.hlen) st.undo();
    st.dismissToast();
    setBar(null);
    setPulse(null);
    setGhost(null);
    setWorkIn(false);
    setClosed(false);
  };

  const doneTask = useCallback(
    (id: string, from: Element | null) => {
      const t = m.byId.get(id);
      if (!t) return;
      if (t.status === 'done') {
        patchTask(id, { status: 'scheduled' }, 'Đã mở lại việc');
        return;
      }
      // chặn chạm lặp: nút Hoàn thành của việc mới nằm đúng chỗ ngón tay vừa bấm
      if (Date.now() < lockUntil.current) return;
      lockUntil.current = Date.now() + 700;
      const main = from?.closest('.hn-work') ? workRef.current : null;
      const snap = main && motion && main.querySelector('.hn-done') ? main.innerHTML.replace(/ data-tour="[^"]*"/g, '') : null;
      patchTask(id, { status: 'done' }, 'Xong');
      haptic(14);
      showBar('Xong', t.title);
      const n = m.doneCount + 1;
      if (motion) {
        setPulse({ i: Math.min(n, LAKE_MAX) - 1, key: ++seq.current });
        if (snap) {
          setGhost(snap);
          setWorkIn(true);
        }
      }
    },
    [m.byId, m.doneCount, patchTask, motion],
  );

  const addSeed = (text: string) => {
    const st = useStore.getState();
    const r = parseQuickAdd(text, { today: m.today, labels: st.data.labels, now: m.now });
    if (!r.title) return;
    const at = slotToday(st.data.tasks, m.today, m.now, r.duration ?? 30, currentGoogleBusy());
    if (st.addQuickTask(r, m.today, at ?? undefined)) showBar('Đã thêm', r.title);
  };
  const planToday = () => {
    const st = useStore.getState();
    const inbox = st.data.tasks.filter((t) => t.status === 'inbox');
    const plan = planIntoToday(inbox, st.data.tasks, m.today, m.now, currentGoogleBusy());
    if (!plan.placed) {
      st.say('Hôm nay không còn chỗ trống. Thử xếp sang ngày mai trong Hộp việc.');
      return;
    }
    st.change(`Đã xếp ${plan.placed} việc vào hôm nay`, (d) => ({ ...d, tasks: d.tasks.map((t) => (plan.patches.has(t.id) ? { ...t, ...plan.patches.get(t.id) } : t)) }));
    showBar('Đã xếp', `${plan.placed} việc vào hôm nay${plan.left ? `, ${plan.left} chưa vừa` : ''}`);
  };

  const openList = (filter: DayFilter = 'all') => {
    setListFilter(filter);
    setListOpen(true);
  };

  const actions: WorkActions = {
    focus: (t) => nav(t ? `/tap-trung?task=${encodeURIComponent(t.title)}` : '/tap-trung'),
    done: doneTask,
    edit: setEditId,
    pin: setPinned,
    openList: (f) => openList(f),
    lighten: () => setLightenOpen(true),
    keepPlan: () => setKeepPlan(true),
    replan: () => setReplan(true),
    add: () => window.dispatchEvent(new Event('nhip:add')),
    moveTomorrow: (ids) => patchTasks(ids, { date: addDays(m.today, 1) }, `Đã dời ${ids.length} việc sang mai`),
    go: (p) => nav(p),
    ngam: () => setNgam(true),
    openScenes: () => setScenePanel(true),
    close: () => setClosed(true),
    tomorrow: () => nav(`/lich?v=d&date=${addDays(m.today, 1)}`),
    seed: addSeed,
    planToday,
  };

  const toggleSound = async () => {
    const r = await toggleSong();
    if (r === 'error') say('Không bật được tiếng sóng trên thiết bị này.');
  };
  const cycleLevel = () => {
    const nextLevel = LEVELS[(LEVELS.indexOf(level) + 1) % LEVELS.length];
    change(LEVEL_TEXT[nextLevel], (d) => ({ ...d, settings: { ...d.settings, hieuUng: nextLevel } }));
  };

  // Phím tắt (Layout chuyển tiếp): F tập trung, D hoàn thành, V ngắm cảnh, 1 đến 4 tưới thói quen
  const live = useRef({ m, actions, data });
  live.current = { m, actions, data };
  useEffect(() => {
    const on = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      const { m: mm, actions: aa, data: dd } = live.current;
      if (key === 'v') return setNgam(!useTodayUi.getState().ngam);
      if (key === 'f') {
        if (mm.chosen) aa.focus(mm.chosen);
        else if (mm.session) aa.focus(null);
        return;
      }
      if (key === 'd') {
        if (mm.chosen && !mm.session) aa.done(mm.chosen.id, doneRef.current);
        return;
      }
      const i = Number(key) - 1;
      const h = dd.habits[i];
      if (h) toggleHabitDay(h.id, mm.today, mm.today);
    };
    window.addEventListener('nhip:hn-key', on);
    return () => window.removeEventListener('nhip:hn-key', on);
  }, [setNgam]);

  const unscheduledN = data.tasks.filter((t) => t.status === 'inbox').length;
  const d = fromIso(m.today);
  const dateText = `${WEEKDAY_NAME[weekday(m.today)]}, ${d.getDate()} tháng ${d.getMonth() + 1}`;
  const sceneLabel = CANH_LIST.find((c) => c.key === canh)?.ten ?? '';
  const first = m.key === 'lan-dau';
  const inboxN = m.key === 'trong' ? unscheduledN : 0;
  const khep = (m.key === 'xong' && closed) || (m.key === 'khuya' && !m.tasks.some((t) => t.status === 'scheduled'));
  const hello = m.key === 'khuya' ? 'Khuya rồi,' : m.key === 'xong' ? 'Thảnh thơi rồi,' : first ? `Chào ${name},` : HELLO[canh];
  const em = first ? 'mình là Nhịp.' : `${name} ơi.`;

  // dòng tóm tắt
  const lateN = m.late.length;
  const showSummary = m.total > 0 || Boolean(m.session);
  let summary = 'Lịch hôm nay đang trống';
  let more = 'Xem lịch';
  // "N việc đã lỡ ›" mở thẳng danh sách đã lọc "Đã lỡ" (như mockup: chỉ khi không có việc trùng giờ)
  let summaryFilter: DayFilter = 'all';
  if (m.total) {
    const open = m.total - m.doneCount;
    if (!open) summary = `Đã xong cả ${m.doneCount} việc hôm nay`;
    else {
      summary = `${m.doneCount}/${m.total} việc đã xong`;
      if (m.key !== 'khuya') {
        if (m.live.length > 1) more = `${m.live.length} việc trùng giờ`;
        else if (lateN) {
          more = `${lateN} việc đã lỡ`;
          summaryFilter = 'late';
        }
      }
    }
  }

  // ô "Tiếp theo"
  let nextKicker = 'Lịch hôm nay';
  let nextTitle = 'Xem lịch hôm nay';
  let nextTime: string | null = null;
  let nextClick: () => void = () => openList();
  let nextIcon: 'cal' | 'book' | 'clock' | 'sun' | 'inbox' = 'cal';
  const unscheduled = unscheduledN;
  switch (m.key) {
    case 'lan-dau':
      nextKicker = 'Không gian';
      nextTitle = 'Chọn cảnh bạn thích';
      nextIcon = 'sun';
      nextClick = () => setScenePanel(true);
      break;
    case 'viec-dau':
      nextKicker = 'Hộp việc';
      nextTitle = unscheduled ? `${unscheduled} việc chưa xếp` : 'Mở Hộp việc';
      nextIcon = 'inbox';
      nextClick = () => nav('/hop-viec');
      break;
    case 'trong':
      nextKicker = 'Hộp việc';
      nextTitle = unscheduled ? `${unscheduled} việc chưa xếp` : 'Ghi nhanh một việc';
      nextIcon = 'inbox';
      nextClick = () => (unscheduled ? nav('/hop-viec') : window.dispatchEvent(new Event('nhip:add')));
      break;
    case 'xong':
      nextKicker = 'Nhìn lại hôm nay';
      nextTitle = 'Xem thống kê';
      nextIcon = 'book';
      nextClick = () => nav('/nhin-lai');
      break;
    case 'khuya':
      nextKicker = 'Ngày mai';
      nextTitle = m.tomorrowCount ? `${m.tomorrowCount} việc đã chờ sẵn` : 'Xem lịch ngày mai';
      nextIcon = 'clock';
      nextClick = () => nav('/lich');
      break;
    case 'trung-gio':
      nextKicker = 'Lịch hôm nay';
      nextTitle = 'Xem và dời việc';
      break;
    default: {
      const nx: DayTask | null = m.next;
      if (nx) {
        const st = nx.start as number;
        nextKicker = isLive(nx, m.now) ? 'Trùng giờ' : st > m.now ? 'Tiếp theo' : 'Đã lỡ';
        nextTime = fmtClock(st);
        nextTitle = nx.title;
        nextIcon = 'clock';
      }
    }
  }

  const editing = editId ? <TaskForm taskId={editId} onClose={() => setEditId(null)} /> : null;

  return (
    <div className="hn" data-state={m.key} data-mobile={mobile ? 'c' : undefined} data-ngam={ngam ? '1' : undefined} data-bar={bar ? '1' : undefined} onClick={ngam ? () => setNgam(false) : undefined}>
      {!mobile && (
        <header className="hn-bar">
          <div className="hn-meta">
            <Icon name="cal" />
            {dateText}
            <span>{fmtClock(m.now)}</span>
            <button type="button" className="hn-sky" onClick={() => setScenePanel(true)} aria-label={`Đổi cảnh, đang là ${sceneLabel}`}>
              <Icon name="horizon" />
              {sceneLabel}
              <Icon name="chevD" />
            </button>
          </div>
          <div className="hn-tools">
            <button type="button" className="hn-glass" onClick={() => setNgam(true)}>
              <Icon name="eye" />
              Ngắm cảnh
            </button>
            <button type="button" className="hn-glass ico" aria-pressed={song} aria-label={song ? 'Tắt tiếng sóng' : 'Bật tiếng sóng'} title={song ? 'Tắt tiếng sóng' : 'Bật tiếng sóng'} onClick={toggleSound}>
              <Icon name={song ? 'sound' : 'mute'} />
            </button>
            <button type="button" className="hn-glass ico" data-level={level} aria-label={`${LEVEL_TEXT[level]}. Bấm để đổi`} title={LEVEL_TEXT[level]} onClick={cycleLevel}>
              <Icon name="wind" />
            </button>
          </div>
        </header>
      )}

      <Lake count={m.doneCount} pulse={pulse} khep={khep} />
      <div className="hn-main">
        <section className="hn-hero">
          {mobile && (
            /* đợt wow 21/12: giờ to là điểm nhìn chính, ngày nhỏ bên cạnh */
            <div className="hn-meta hn-meta--m">
              <b className="hn-big">{fmtClock(m.now)}</b>
              <span className="hn-day">
                {WEEKDAY_NAME[weekday(m.today)]}
                <br />
                {dateText.split(', ')[1]}
              </span>
            </div>
          )}
          <h1>
            {hello}
            <br /> <em>{em}</em>
          </h1>
          {/* một dòng tóm tắt: "2/5 việc đã xong · Xem lịch ›"; lịch dày thì thay "Xem lịch" bằng "Lịch dày · Nhẹ bớt ›" */}
          {(showSummary || m.nudge) && (
            <div className="hn-sumrow">
              {showSummary && (
                <button type="button" className="hn-sum" onClick={() => openList(summaryFilter)} aria-label={`${summary}${m.nudge && more === 'Xem lịch' ? '' : ` · ${more}`} · Xem lịch hôm nay`}>
                  <span>{summary}</span>
                  {!(m.nudge && more === 'Xem lịch') && (
                    <span className="hn-open">
                      {more}
                      <Icon name="chevR" />
                    </span>
                  )}
                </button>
              )}
              {m.nudge && (
                <button type="button" className="hn-nhac" onClick={() => setLightenOpen(true)} title={`Lịch dày · còn ${fmtHm(m.load.min)} việc`} aria-label={`Lịch dày, còn ${fmtHm(m.load.min)} việc. Nhẹ bớt`}>
                  <span className="dot" aria-hidden="true" />
                  Lịch dày · <b>Nhẹ bớt</b>
                  <Icon name="chevR" />
                </button>
              )}
            </div>
          )}
          <BatDauStrip />
          <div className={'hn-work' + (workIn ? ' is-in' : '')} id="work" ref={workRef}>
            <WorkBlock m={m} a={actions} doneRef={doneRef} mobile={mobile} closed={closed} inboxN={inboxN} />
            {ghost && <div className="hn-out" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ghost }} />}
            {bar && <DoneBar lead={bar.lead} name={bar.name} barKey={bar.key} onUndo={undoBar} onClose={closeBar} />}
          </div>
        </section>

        <section className="hn-strip">
          {/* Điện thoại: bỏ hàng "Tiếp theo" (việc sắp tới đã ở giữa màn, việc sau đó xem trong Lịch); chỉ giữ hàng Thói quen. */}
          {!mobile && (
            <button type="button" className="hn-next" id="next" onClick={nextClick}>
            <span className="cue">
              <Icon name={nextIcon} />
            </span>
            <span className="peek">
              <span className="kicker">
                {nextKicker}
                {nextTime && <time> · {nextTime}</time>}
              </span>
              <span className="peekTitle">
                <strong>{nextTitle}</strong>
                <Icon name="chevR" />
              </span>
            </span>
            </button>
          )}
          <Garden today={m.today} mobile={mobile} onOpen={() => setHabitOpen(true)} />
        </section>
      </div>

      <button type="button" className="hn-restore" onClick={() => setNgam(false)} hidden={!ngam}>
        <Icon name="eye" />
        Hiện lại
      </button>
      {ngam && (
        <button
          type="button"
          className="hn-glass ico hn-ngam-sound"
          aria-pressed={song}
          aria-label={song ? 'Tắt tiếng sóng' : 'Bật tiếng sóng'}
          onClick={(e) => {
            e.stopPropagation();
            void toggleSound();
          }}
        >
          <Icon name={song ? 'sound' : 'mute'} />
        </button>
      )}

      <ScenePanel open={scenePanel} onClose={() => setScenePanel(false)} current={canh} chosen={data.settings.canh ?? 'auto'} />
      <HabitSheet
        open={habitOpen}
        onClose={() => setHabitOpen(false)}
        today={m.today}
        onNew={() => {
          setHabitOpen(false);
          nav('/thoi-quen?them=1');
        }}
        onOpenPage={() => {
          setHabitOpen(false);
          nav('/thoi-quen');
        }}
      />
      <DayListSheet
        filter={listFilter}
        open={listOpen}
        onClose={() => setListOpen(false)}
        tasks={m.tasks}
        now={m.now}
        focusId={m.chosen?.id}
        onReplan={() => setReplan(true)}
        onDone={(t) => doneTask(t.id, null)}
      />
      <LightenSheet open={lightenOpen} onClose={() => setLightenOpen(false)} day={m.tasks.map((t) => ({ id: t.id, title: t.title, start: t.start, duration: t.duration, done: t.status === 'done' }))} today={m.today} now={m.now} />
      {replan && <ReplanDialog date={m.today} onClose={() => setReplan(false)} />}
      {editing}
    </div>
  );
}
