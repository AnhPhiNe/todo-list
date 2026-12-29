import { useTruot } from '../../ui/truot';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { BatDauStrip, useGuideStatus } from '../../components/BatDauStrip';
import { bietMeo, useDaBiet } from '../../ui/MeoNho';
import { Icon } from '../../components/Icon';
import { ReplanDialog } from '../../components/ReplanDialog';
import { TaskForm } from '../../components/task-form/TaskForm';
import { CANH_LIST, canhDaChon, canhGhiDe, canhHienTai, isCanh } from '../../lib/canh';
import { lazyPage } from '../../lib/lazyRoute';
import { useHieuUng } from '../../lib/mayYeu';
import { cauHo, gioCanh, vatCua } from '../../lib/ho';
import { hoBus, useHoFeed } from '../../components/ho/feed';
import { greetingName } from '../../lib/greetingName';
import { focusUrl } from '../../lib/focus';
import { fmtClock, WEEKDAY_NAME, fromIso, weekday, addDays, fmtDayMonth } from '../../lib/time';
import { unscheduledTasks } from '../../lib/agentViews';
import { parseQuickAdd } from '../../lib/quickadd';
import { fmtHm, isLate, isLive } from '../../lib/todayState';
import { haptic } from '../../lib/useDragMove';
import { daHoiNhac } from '../../lib/nhac';
import { LoiMoiNhac, NutLoa } from '../../components/am-thanh/AmThanh';
import { useAuth } from '../../store/auth';
import { toggleHabitDay } from '../../store/habits';
import { useStore } from '../../store/store';
import { useTodayUi } from '../../store/todayUi';
import { DoneBar, type LoaiBar } from './DoneBar';
import { HoHits } from './HoHits';
import { planIntoToday, slotToday } from './xepHomNay';
import { KhepNgay, type KhepBuoc } from './KhepNgay';
import { HabitSheet } from './HabitSheet';
import { DayListSheet, LightenSheet, ScenePanel, type DayFilter, type NhomViec } from './TodaySheets';
import { toDayTask, useToday, type TodayModel } from './useToday';
import { WorkBlock, type WorkActions } from './WorkBlock';
import { coTinMoi } from '../../lib/updates';
import './today.css';

const UpdatesDialog = lazyPage(() => import('../GopYPage').then((m) => ({ default: m.UpdatesDialog })), null);

/** Khóa localStorage của bản Hôm nay cũ (đồng hồ mặt trời kéo được, vườn cây, gợi ý): xóa một lần khi mở Hôm nay. */
const OLD_KEYS = ['nhip_today_v1', 'nhip_sky_t', 'nhip.hint.today-garden'];
export function clearOldTodayKeys(): void {
  try {
    for (const k of OLD_KEYS) localStorage.removeItem(k);
  } catch {
    /* bộ nhớ bị chặn: bỏ qua */
  }
}


/**
 * Trang Hôm nay, dùng chung cho máy tính và điện thoại: mỗi việc là một chiếc thuyền (tối là đèn) trên hồ (LakeScene do khung ứng dụng vẽ),
 * một câu lớn cho biết còn bao nhiêu, một khối việc chính (chọn bởi stateOf, hoặc chiếc vừa chạm).
 */
export function TodayView({ mobile }: { mobile: boolean }) {
  const guide = useGuideStatus();
  const nav = useNavigate();
  const [pinned, setPinned] = useState<string | null>(null);
  const [keepPlan, setKeepPlan] = useState(false);
  const day = useToday(pinned, keepPlan);
  // chạm một chiếc: việc của chiếc đó lên khối chính (câu lớn vẫn nói về cả ngày)
  const [picked, setPicked] = useState<string | null>(null);
  const m = useMemo<TodayModel>(() => {
    const t = picked && !day.session ? day.tasks.find((x) => x.id === picked && x.status !== 'done') : undefined;
    if (!t) return day;
    const chosen = toDayTask(t);
    return { ...day, chosen, key: isLive(chosen, day.now) ? 'dang-lam' : isLate(chosen, day.now) ? 'tre' : 'sap-toi' };
  }, [day, picked]);
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const patchTask = useStore((s) => s.patchTask);
  const say = useStore((s) => s.say);
  const name = greetingName(data.settings, useAuth((s) => s.profile));
  const canh = canhGhiDe() ?? canhHienTai(data.settings, m.now);
  const level = useHieuUng();
  const ngam = useTodayUi((s) => s.ngam);
  const setNgam = useTodayUi((s) => s.setNgam);
  const scenePanel = useTodayUi((s) => s.scenePanel);
  const setScenePanel = useTodayUi((s) => s.setScenePanel);
  const [hoiNhac, setHoiNhac] = useState(() => !daHoiNhac());
  const [listOpen, setListOpen] = useState(false);
  /** mở từ thẻ trên hồ: chỉ hiện đúng nhóm việc của thẻ đó */
  const [nhom, setNhom] = useState<NhomViec | null>(null);
  const [listFilter, setListFilter] = useState<DayFilter>('all');
  const [habitOpen, setHabitOpen] = useState(false);
  const [lightenOpen, setLightenOpen] = useState(false);
  const [replan, setReplan] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const doneRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    clearOldTodayKeys();
    return () => {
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
  // bản cập nhật: nút nhỏ cạnh ngày, xem rồi thì mất
  const [coTin, setCoTin] = useState(coTinMoi);
  const [xemTin, setXemTin] = useState(false);
  // chọn chiếc khác trên hồ: tên việc hiện dần thay vì đổi chữ cái rụp; xong việc thì đã có chuyển động riêng bên dưới
  const vuaChon = useRef('');
  if (picked) vuaChon.current = picked;
  useTruot(workRef, vuaChon.current);
  const lockUntil = useRef(0);
  const [ghost, setGhost] = useState<string | null>(null);
  const [workIn, setWorkIn] = useState(false);
  const [bar, setBar] = useState<{ key: number; loai: LoaiBar; name: string; sub: string; hlen: number } | null>(null);
  const [closed, setClosed] = useState(false);
  /** đang mở màn Khép ngày, ở bước nào */
  const [khep, setKhep] = useState<KhepBuoc | null>(null);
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
  const showBar = (loai: LoaiBar, name: string, sub: string) => {
    useStore.getState().dismissToast();
    setBar({ key: ++seq.current, loai, name, sub, hlen: useStore.getState().history.length });
  };
  const undoBar = () => {
    const st = useStore.getState();
    if (bar && st.history.length === bar.hlen) st.undo();
    st.dismissToast();
    setBar(null);
    setGhost(null);
    setWorkIn(false);
    setClosed(false);
  };

  // Khép ngày trên điện thoại cất đầu trang và thanh dưới (khep-ngay.css)
  const dangKhep = khep !== null;
  useEffect(() => {
    if (!dangKhep) return;
    const root = document.documentElement;
    root.dataset.khep = '1';
    return () => {
      delete root.dataset.khep;
    };
  }, [dangKhep]);

  const doneTask = useCallback(
    (id: string, from: Element | null) => {
      const t = m.byId.get(id);
      if (!t) return;
      if (t.status === 'done') {
        patchTask(id, { status: 'scheduled' }, 'Đã mở lại việc');
        return;
      }
      // chặn chạm lặp: nút Xong của việc mới nằm đúng chỗ ngón tay vừa bấm
      const main = from?.closest('.hn-work') ? workRef.current : null;
      if (main) {
        if (Date.now() < lockUntil.current) return;
        lockUntil.current = Date.now() + 700;
      }
      const snap = main && motion && main.querySelector('.hn-done') ? main.innerHTML.replace(/ data-tour="[^"]*"/g, '') : null;
      setPicked(null);
      patchTask(id, { status: 'done' }, 'Xong');
      haptic(14);
      const con = m.tasks.filter((x) => x.id !== id && x.status !== 'done').length;
      showBar('xong', t.title, con ? `Đã xong, còn ${con} việc` : 'Đã xong hết việc hôm nay');
      if (motion && snap) {
        setGhost(snap);
        setWorkIn(true);
      }
    },
    [m.byId, m.tasks, patchTask, motion],
  );

  const addSeed = (text: string) => {
    const st = useStore.getState();
    const r = parseQuickAdd(text, { today: m.today, labels: st.data.labels, now: m.now });
    if (!r.title) return;
    // người dùng đã ghi giờ hay ngày thì giữ đúng như vậy; không thì tìm chỗ trống hôm nay
    const ngay = r.date ?? m.today;
    const at = r.start === undefined && ngay === m.today ? slotToday(st.data.tasks, m.today, m.now, r.duration ?? 30) : null;
    const gio = r.start ?? at ?? undefined;
    const luc = [ngay === m.today ? 'hôm nay' : ngay === addDays(m.today, 1) ? 'ngày mai' : fmtDayMonth(ngay), gio === undefined ? '' : fmtClock(gio)].filter(Boolean).join(', ');
    if (st.addQuickTask(r, ngay, at ?? undefined)) showBar('them', r.title, `Đã thêm vào ${luc}`);
  };
  const planToday = () => {
    const st = useStore.getState();
    const inbox = st.data.tasks.filter((t) => t.status === 'inbox');
    const plan = planIntoToday(inbox, st.data.tasks, m.today, m.now);
    if (!plan.placed) {
      st.say('Hôm nay không còn chỗ trống. Thử xếp sang ngày mai trong Hộp việc.');
      return;
    }
    st.change(`Đã xếp ${plan.placed} việc vào hôm nay`, (d) => ({ ...d, tasks: d.tasks.map((t) => (plan.patches.has(t.id) ? { ...t, ...plan.patches.get(t.id) } : t)) }));
    showBar('them', `Đã xếp ${plan.placed} việc`, plan.left ? `Vào hôm nay, còn ${plan.left} việc chưa vừa` : 'Vào hôm nay');
  };

  const openList = (filter: DayFilter = 'all') => {
    setNhom(null);
    setListFilter(filter);
    setListOpen(true);
  };
  const openNhom = (n: NhomViec) => {
    setNhom(n);
    setListOpen(true);
  };

  const theBar = bar && <DoneBar loai={bar.loai} name={bar.name} sub={bar.sub} barKey={bar.key} onUndo={undoBar} onClose={closeBar} />;
  // người mới dùng điện thoại: gợn nước quanh một chiếc để chỉ chỗ chạm, chạm một lần là thôi
  const bietThuyen = useDaBiet('ho-thuyen');
  const meo = !bietThuyen && mobile && !guide.visible && !m.session && m.tasks.filter((t) => t.status !== 'done').length > 1;

  const actions: WorkActions = {
    focus: (t) => nav(t ? focusUrl({ title: t.title, taskId: t.id }) : '/tap-trung'),
    done: doneTask,
    edit: setEditId,
    pin: setPinned,
    openList: (f) => openList(f),
    lighten: () => setLightenOpen(true),
    keepPlan: () => setKeepPlan(true),
    replan: () => setReplan(true),
    add: () => window.dispatchEvent(new Event('nhip:add')),
    go: (p) => nav(p),
    ngam: () => setNgam(true),
    openScenes: () => setScenePanel(true),
    close: () => {
      setPicked(null);
      setBar(null);
      setKhep('viec');
    },
    tomorrow: () => nav(`/lich?v=d&date=${addDays(m.today, 1)}`),
    seed: addSeed,
    planToday,
  };

  // Phím tắt (Layout chuyển tiếp): F tập trung, D hoàn thành, V ngắm cảnh, 1 đến 4 tưới thói quen
  const live = useRef({ m, actions, data, dangKhep });
  live.current = { m, actions, data, dangKhep };
  useEffect(() => {
    const on = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      const { m: mm, actions: aa, data: dd, dangKhep: kk } = live.current;
      if (kk) return;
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

  const chuaGio = unscheduledTasks(data.tasks).length; // cùng số với Hộp việc ở thanh bên
  const inboxN = m.key === 'trong' ? data.tasks.filter((t) => t.status === 'inbox').length : 0;
  const d = fromIso(m.today);
  const dateText = mobile ? `${WEEKDAY_NAME[weekday(m.today)]} ${d.getDate()}/${d.getMonth() + 1}` : `${WEEKDAY_NAME[weekday(m.today)]}, ${d.getDate()} tháng ${d.getMonth() + 1}`;
  const tinMoi = coTin && (
    <button type="button" className="hn-tin" onPointerDown={UpdatesDialog.preload} onClick={() => setXemTin(true)}>
      <i aria-hidden="true" />
      Có gì mới
    </button>
  );
  const sceneLabel = CANH_LIST.find((c) => c.key === canh)?.ten ?? '';
  const { h: gio, rain, tuyet } = gioCanh(canh, !canhGhiDe() && !isCanh(canhDaChon(data.settings)), m.now);
  const openN = day.total - day.doneCount;
  const cau = cauHo({ key: day.key, open: openN, done: day.doneCount, late: day.late.length, toi: day.open.filter((t) => (t.start as number) > m.now).length, h: gio, rain, tuyet, name, hour: Math.floor(m.now / 60) });

  // hồ: mỗi việc hôm nay một chiếc; việc đầu tiên còn ở Hộp việc cũng thả sẵn một chiếc
  const setFeed = useHoFeed((s) => s.setFeed);
  const nen = day.key === 'viec-dau' && day.firstTask ? [day.firstTask] : m.tasks;
  const feedKey = JSON.stringify({
    tasks: nen.map((t) => {
      const x = toDayTask(t);
      return { id: x.id, t: x.start === undefined ? undefined : x.start / 60, done: x.done, late: isLate(x, m.now), live: isLive(x, m.now) ? (m.now - (x.start as number)) / x.duration : undefined };
    }),
    sel: m.chosen?.id ?? null,
    session: Boolean(m.session),
    khep: khep ? (khep === 'xong' ? 'bay' : 'xem') : undefined,
  });
  useEffect(() => setFeed(JSON.parse(feedKey)), [feedKey, setFeed]);
  useEffect(() => () => setFeed(null), [setFeed]);

  // dòng nhỏ dưới câu lớn: ngày, việc (có việc lỡ thì mở thẳng nhóm Đã lỡ), thói quen
  const lateN = day.late.length;
  const showSummary = day.total > 0;
  let summary = `${day.doneCount}/${day.total} việc đã xong`;
  let summaryFilter: DayFilter = 'all';
  if (openN && day.key !== 'khuya') {
    if (day.live.length > 1) summary += ` · ${day.live.length} việc trùng giờ`;
    else if (lateN) {
      summary += ` · ${lateN} việc đã lỡ`;
      summaryFilter = 'late';
    }
  }
  const habitN = data.habits.length;
  const habitDone = data.habits.filter((x) => x.log[m.today]).length;
  const moi = day.key === 'lan-dau' || day.key === 'viec-dau';

  const editing = editId ? <TaskForm taskId={editId} onClose={() => setEditId(null)} /> : null;

  // người đã dùng Nhịp từ trước khi có nhạc: mời một lần, khi hồ đang yên
  const moiNhac = hoiNhac && !guide.visible && !m.session && !ngam;

  // chạm mặt nước thì gợn sóng, chạm cành hoa thì rụng cánh (bấm trúng nút thì thôi)
  const trong = (e: { target: EventTarget }) => !(e.target as Element).closest('button,a,input,form,[role=dialog]');
  const cham = (e: MouseEvent<HTMLElement>) => {
    if (trong(e)) hoBus.poke?.(e.clientX, e.clientY, false);
  };
  const luot = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && trong(e)) hoBus.poke?.(e.clientX, e.clientY, true);
  };

  return (
    <div className="hn" data-state={day.key} data-mobile={mobile ? 'c' : undefined} data-ngam={ngam ? '1' : undefined} data-bar={bar ? '1' : undefined} data-khep={khep ? '1' : undefined} onClick={ngam ? () => setNgam(false) : cham} onPointerMove={ngam ? undefined : luot}>
      {!mobile && !khep && (
        <header className="hn-bar">
          <div className="hn-tools">
            <button type="button" className="hn-glass" onClick={() => setScenePanel(true)} aria-label={`Đổi cảnh, đang là ${sceneLabel}`}>
              <Icon name="canh" />
              Đổi cảnh
            </button>
            <button type="button" className="hn-glass" onClick={() => setNgam(true)}>
              <Icon name="eye" />
              Ngắm cảnh
            </button>
            <NutLoa className="hn-glass" chu />
          </div>
        </header>
      )}

      <HoHits tasks={m.tasks} sel={m.chosen?.id ?? null} now={m.now} off={ngam || dangKhep || Boolean(m.session)} goi={meo && !bar} onPick={(id) => { bietMeo('ho-thuyen'); if (id === m.chosen?.id) setEditId(id); else setPicked(id); }} onMore={(ids) => openNhom({ k: 'nua', ids })} onDone={() => openNhom({ k: 'xong' })} />
      {xemTin && (
        <UpdatesDialog
          open
          onClose={() => {
            setXemTin(false);
            setCoTin(false);
          }}
        />
      )}
      {khep && (
        <KhepNgay
          today={m.today}
          toi={m.now >= 18 * 60 || m.now < 240}
          onBuoc={setKhep}
          onClose={() => setKhep(null)}
          onXong={() => {
            setKhep(null);
            setClosed(true);
          }}
        />
      )}
      {!khep && <div className="hn-main">
        <section className="hn-hero">
          <div className="hn-chao">
            {mobile ? (
              <p className="hn-gio nho">
                <time>{fmtClock(m.now)}</time>
                <span>{dateText}</span>
                {tinMoi}
              </p>
            ) : (
              <time className="hn-gio">{fmtClock(m.now)}</time>
            )}
            <h1>
              <span>{cau[0]}</span> <em>{cau[1]}</em>
            </h1>
          </div>
          <div className="hn-sub">
            {!mobile && <span>{dateText}</span>}
            {!mobile && tinMoi}
            {showSummary && (
              <button type="button" onClick={() => openList(summaryFilter)} aria-label={`${summary} · Xem lịch hôm nay`}>
                {day.doneCount}/{day.total} việc
              </button>
            )}
            {!moi && (
              <button type="button" onClick={() => setHabitOpen(true)} aria-label={habitN ? `Thói quen: ${habitDone} trên ${habitN} đã xong. Mở danh sách` : 'Thêm thói quen'}>
                {habitN ? `${habitDone}/${habitN} thói quen` : 'Thêm thói quen'}
              </button>
            )}
            {!mobile && chuaGio > 0 && m.key !== 'trong' && (
              <button type="button" onClick={() => nav('/hop-viec')} aria-label={`${chuaGio} việc chưa có giờ. Mở Hộp việc`}>
                {chuaGio} việc chưa có giờ
              </button>
            )}
            {day.nudge && (
              <button type="button" className="hn-nhac" onClick={() => setLightenOpen(true)} title={`Lịch dày · còn ${fmtHm(day.load.min)} việc`} aria-label={`Lịch dày, còn ${fmtHm(day.load.min)} việc. Nhẹ bớt`}>
                Nhẹ bớt
              </button>
            )}
          </div>
          {/* điện thoại: thẻ vừa xong nằm ở khoảng trời này, không che nút đầu trang; các hộp khác cùng chỗ tạm nhường */}
          {mobile && theBar && <div className="hn-bao">{theBar}</div>}
          <div className={'hn-moi' + (mobile && bar ? ' nhuong' : '')}>
          <BatDauStrip />
          {/* neo ngay dưới dòng ngày: lời chào dài mấy dòng cũng không bị thẻ đè */}
          {moiNhac && (
            <div className="hn-inst">
              <LoiMoiNhac onXong={() => setHoiNhac(false)} />
            </div>
          )}
          </div>
          <div className={'hn-work' + (workIn ? ' is-in' : '')} id="work" ref={workRef}>
            <WorkBlock m={m} a={actions} doneRef={doneRef} mobile={mobile} closed={closed} inboxN={inboxN} />
            {ghost && <div className="hn-out" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ghost }} />}
            {!mobile && theBar}
          </div>
        </section>
      </div>}

      <button type="button" className="hn-restore" onClick={() => setNgam(false)} hidden={!ngam}>
        <Icon name="eye" />
        Hiện lại
      </button>
      {ngam && (
        <NutLoa className="hn-glass ico hn-ngam-sound" />
      )}

      <ScenePanel open={scenePanel} onClose={() => setScenePanel(false)} current={canh} chosen={canhDaChon(data.settings)} onNgam={mobile ? () => setNgam(true) : undefined} />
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
        nhom={nhom}
        onCaNgay={() => setNhom(null)}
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
