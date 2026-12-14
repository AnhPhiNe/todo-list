import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ReplanDialog } from '../components/ReplanDialog';
import { useFirstViewToday } from '../lib/feedback';
import { TaskEditor } from '../components/TaskEditor';
import { greetFor } from '../lib/greeting';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { hasConsent } from '../lib/agentActions';
import { isLiveAt, isPastAt } from '../lib/nextUp';
import { computeSky, mix } from '../lib/sky';
import { WEEKDAY_LONG, fmtClock, fromIso, weekday } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useAssistant } from '../store/assistant';
import { toggleHabitDay } from '../store/habits';
import { streak } from '../lib/habits';
import { bushLabel, bushStage, fmtCompact, focusDeltaText } from '../lib/insights';
import { useWeekCard } from '../lib/useWeekCard';
import { DeltaArrow } from '../components/DeltaArrow';
import { greetingName } from '../lib/greetingName';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { BottomSheet, useOpenSheets } from './BottomSheet';
import { MobileInstallCard } from '../components/InstallPrompt';
import { StartGuideCard } from '../components/StartGuide';
import { isWelcomed } from '../components/Welcome';
import { MIcon } from './MobileIcons';
import { MobileQuickTaskSheet } from './MobileQuickTaskSheet';
import type { MobileOutletCtx } from './MobileShell';
import './goals-habits-m.css';


/** Mây trôi qua lại: dx là quãng trôi (đơn vị viewBox), dur giây, ph lệch pha ban đầu. */
const CLOUDS = [
  { x: -6, y: 246, s: 0.72, dx: 72, dur: 24, ph: 0.2 },
  { x: 228, y: 288, s: 0.58, dx: -64, dur: 28, ph: 0.55 },
  { x: 118, y: 226, s: 0.46, dx: 54, dur: 32, ph: 0.8 },
  { x: 296, y: 244, s: 0.62, dx: -48, dur: 36, ph: 0.4 },
];

const cssVars = (v: Record<string, string>) => v as CSSProperties;

/** Mỗi cây một nhịp lắc riêng để vườn không đung đưa đều tăm tắp. */
const swayStyle = (i: number): CSSProperties => ({ animationDuration: `${(3.1 + (i % 4) * 0.45).toFixed(2)}s`, animationDelay: `${-(i * 0.7).toFixed(1)}s` });

const growStyle = (i: number): CSSProperties => ({ animationDelay: `${i * 70}ms` });

/** Bướm lượn quanh vườn vào ban ngày. */
const BUTTERFLIES = [
  { left: '16%', bottom: 96, color: '#FFE27A', dur: 13, delay: -2 },
  { left: '62%', bottom: 132, color: '#FF9AC6', dur: 17, delay: -9 },
  { left: '80%', bottom: 64, color: '#C9B6FF', dur: 15, delay: -5 },
];

/** Rung rất ngắn khi hoàn thành; trình duyệt không hỗ trợ (iPhone) thì bỏ qua. */
const buzz = () => navigator.vibrate?.(12);

export function MobileToday() {
  const navigate = useNavigate();
  const { openSearch, openMenu } = useOutletContext<MobileOutletCtx>();
  const { today, now } = useClock();

  const data = useStore((s) => s.data);
  const patchTask = useStore((s) => s.patchTask);
  const name = greetingName(data.settings, useAuth((s) => s.profile));
  const setAgentPanel = useAssistant((s) => s.setPanel);

  const [pickedId, setPickedId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [replanOpen, setReplanOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [bloomedId, setBloomedId] = useState<string | null>(null);
  const [weekOpen, setWeekOpen] = useState(false);
  const [wateredId, setWateredId] = useState<string | null>(null);
  // lần đầu mở trang trong ngày: cả vườn mọc lên lần lượt
  const growIn = useFirstViewToday('m-garden', today);
  useEffect(() => {
    if (!wateredId) return;
    const id = setTimeout(() => setWateredId(null), 900);
    return () => clearTimeout(id);
  }, [wateredId]);
  // việc đang mở trình sửa ngay trong bảng Lịch hôm nay
  const [editId, setEditId] = useState<string | null>(null);
  // bụi đã tưới vừa được chạm: hiện thẻ nhỏ có nút Bỏ tưới; pokedId để bụi nảy nhẹ
  const [bushTipId, setBushTipId] = useState<string | null>(null);
  const [pokedId, setPokedId] = useState<string | null>(null);
  const week = useWeekCard(today);
  // lời mời cài chỉ hiện khi không có toast, bảng trượt, Trợ lý, màn chào hay đăng nhập đang mở
  const toastOn = useStore((s) => Boolean(s.toast));
  const sheetsOpen = useOpenSheets((s) => s.count > 0);
  const user = useAuth((s) => s.user);
  const authOpen = useAuth((s) => s.authModalOpen || s.feedbackModalOpen);
  const assistantOpen = useAssistant((s) => s.panelOpen);
  const inviteBusy = toastOn || sheetsOpen || authOpen || assistantOpen || !(user || isWelcomed());

  const sky = useMemo(() => computeSky(now), [now]);
  const panelOpen = useAssistant((s) => s.panelOpen);
  const agentOn = panelOpen || hasConsent();
  const dObj = fromIso(today);
  const datePill = `${WEEKDAY_LONG[weekday(today)]} · ${dObj.getDate()} thg ${dObj.getMonth() + 1} · ${fmtClock(now)}`;

  const labelsById = new Map(data.labels.map((l) => [l.id, l]));
  const todayTasks = data.tasks
    .filter((t) => t.date === today && (t.status === 'scheduled' || t.status === 'done'))
    .sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999));

  const gardenTasks = todayTasks.slice(0, 6);
  const doneCnt = todayTasks.filter((t) => t.status === 'done').length;
  // việc có giờ đã trôi qua mà chưa xong: lý do để mở Xếp lại hôm nay
  const missed = todayTasks.filter((t) => t.status === 'scheduled' && t.start !== undefined && isPastAt(t.start, t.duration, now));
  const habShow = data.habits.slice(0, 4);

  const activeTask = todayTasks.find((t) => t.status !== 'done' && t.start !== undefined && isLiveAt(t.start, t.duration, now));
  const upcomingTask = todayTasks.find((t) => t.status !== 'done' && t.start !== undefined && t.start > now);
  const focusCandidate = activeTask ?? upcomingTask ?? todayTasks.find((t) => t.status !== 'done') ?? todayTasks[0] ?? null;

  let focusStatus = 'Cần hoàn tất';
  if (focusCandidate?.start !== undefined) {
    if (isLiveAt(focusCandidate.start, focusCandidate.duration, now)) focusStatus = 'Đang diễn ra';
    else if (now < focusCandidate.start) focusStatus = 'Sắp tới';
  }
  const focusProgress = focusCandidate?.start !== undefined && focusCandidate.duration > 0
    ? Math.max(0.1, Math.min(1, (now - focusCandidate.start) / focusCandidate.duration))
    : 0.42;

  const pickedIdx = gardenTasks.findIndex((t) => t.id === pickedId);
  const picked = pickedIdx >= 0 ? gardenTasks[pickedIdx] : null;
  const arrowLeftPct = pickedIdx >= 0 ? Math.min(88, Math.max(10, Math.round(((36 + pickedIdx * 63) / 390) * 100))) : 50;

  // Giữ mặt trời / trăng ở khoảng trời giữa (y = 224..278) hoàn toàn tách khỏi tiêu đề lời chào
  const sunX = Math.round(42 + sky.arc * 306);
  // mặt trời đi dưới khối lời chào (đáy khối ≈ 210 đơn vị viewBox) để không đè chữ và nút Xếp lại
  const sunY = Math.round(296 + (1 - Math.sin(sky.arc * Math.PI)) * 40);
  const sunColor = sky.isMoon ? '#E8F0FF' : sky.warm > 0.35 ? '#FFAB6B' : '#FFE180';
  const hillTopMix = 0.14 * sky.day + 0.1 * sky.warm;
  const mistOpacity = 0.14 + 0.38 * sky.warm + 0.16 * sky.day;
  const hillTops = sky.hills.map((h) => mix(h, '#FFFFFF', hillTopMix));
  const hillBots = sky.hills.map((h) => mix(h, '#050A18', 0.22));
  // nước pha màu xanh thẫm theo giờ: ban ngày xanh trong, ban đêm xanh đen, không còn bệt như màu trời
  const waterTint = mix('#1B3F66', '#4FA3C7', sky.day);
  const lakeTop = mix(sky.vars['--s2'], waterTint, 0.45);
  const lakeBot = mix(sky.vars['--s0'], '#071225', 0.35);
  const reflColor = sky.isMoon ? 'rgba(225,236,255,0.52)' : 'rgba(255,226,150,0.68)';

  const bushTip = habShow.find((h) => h.id === bushTipId && h.log[today]) ?? null;
  useEffect(() => {
    if (!bushTipId) return;
    const id = setTimeout(() => setBushTipId(null), 5000);
    return () => clearTimeout(id);
  }, [bushTipId]);
  useEffect(() => {
    if (!pokedId) return;
    const id = setTimeout(() => setPokedId(null), 600);
    return () => clearTimeout(id);
  }, [pokedId]);

  // Chưa tưới thì tưới ngay. Đã tưới thì chạm chỉ nảy nhẹ; bỏ tưới là thao tác có chủ đích qua nút trên thẻ nhỏ.
  const onBush = (id: string, watered: boolean) => {
    if (!watered) {
      setBushTipId(null);
      toggleBush(id, false);
      return;
    }
    setPickedId(null);
    setBushTipId(id);
    setPokedId(id);
  };

  const toggleDone = (id: string) => {
    const t = data.tasks.find((x) => x.id === id);
    if (!t) return;
    const next = t.status === 'done' ? 'scheduled' : 'done';
    patchTask(id, { status: next }, next === 'done' ? 'Một bông hoa vừa nở!' : 'Đã mở lại việc');
    setBloomedId(next === 'done' ? id : null);
    if (next === 'done') buzz();
  };

  const toggleBush = (id: string, wasOn: boolean) => {
    toggleHabitDay(id, today, today);
    setWateredId(wasOn ? null : id);
    if (!wasOn) buzz();
  };

  return (
    <div
      className="m-today"
      style={{ background: `linear-gradient(180deg, ${sky.vars['--s0']} 0%, ${sky.vars['--s1']} 52%, ${sky.vars['--s2']} 100%)` }}
    >
      {/* Living Sky, Mist, Hills & Reflective Lake SVG Scene */}
      <svg viewBox="0 0 390 844" preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
        <defs>
          <radialGradient id="m-sunGlow">
            <stop offset="0%" stopColor={sunColor} stopOpacity={sky.isMoon ? '0.45' : '0.78'} />
            <stop offset="55%" stopColor={sunColor} stopOpacity="0.16" />
            <stop offset="100%" stopColor={sunColor} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="m-sunFill" cx="38%" cy="35%">
            <stop offset="0%" stopColor="#FFF8DF" />
            <stop offset="48%" stopColor="#FFD873" />
            <stop offset="100%" stopColor="#F7A93A" />
          </radialGradient>
          <radialGradient id="m-moonFill" cx="38%" cy="36%">
            <stop offset="0%" stopColor="#FDFCF2" />
            <stop offset="58%" stopColor="#E7E9DA" />
            <stop offset="100%" stopColor="#BFC4B4" />
          </radialGradient>
          <radialGradient id="m-flyGlow">
            <stop offset="0%" stopColor="#FFF0A0" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#FFF0A0" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="m-winHalo">
            <stop offset="0%" stopColor="#FFD982" stopOpacity="0.72" />
            <stop offset="50%" stopColor="#FFB85C" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FFB85C" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="m-mist" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="0" />
            <stop offset="55%" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          {[0, 1, 2, 3].map((idx) => (
            <linearGradient key={idx} id={`m-h${idx}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={hillTops[idx]} />
              <stop offset="72%" stopColor={hillBots[idx]} />
            </linearGradient>
          ))}
          <linearGradient id="m-lake" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lakeTop} />
            <stop offset="60%" stopColor={mix(lakeTop, lakeBot, 0.55)} />
            <stop offset="100%" stopColor={lakeBot} />
          </linearGradient>
          <linearGradient id="m-bank" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#04101C" stopOpacity="0" />
            <stop offset="100%" stopColor="#04101C" stopOpacity="0.32" />
          </linearGradient>
        </defs>

        {sky.day < 0.6 &&
          Array.from({ length: 32 }, (_, i) => (
            <circle
              key={i}
              className={i % 11 === 0 ? 'm-star' : undefined}
              cx={(i * 41 + 19) % 380}
              cy={(i * 53 + 22) % 276}
              r={(i % 3) * 0.45 + 0.65}
              fill="#fff"
              opacity={0.35 + (i % 5) * 0.12}
              style={{ animationDelay: `${-((i % 7) * 0.5).toFixed(1)}s`, animationDuration: `${2.2 + (i % 4) * 0.7}s` }}
            />
          ))}

        <circle cx={sunX} cy={sunY} r="105" fill="url(#m-sunGlow)" />
        {sky.isMoon ? (
          <g>
            <circle cx={sunX} cy={sunY} r="28" fill="rgba(225,236,255,0.12)" />
            <circle cx={sunX} cy={sunY} r="22" fill="url(#m-moonFill)" />
            <circle cx={sunX - 7} cy={sunY + 5} r="3.2" fill="rgba(0,0,0,0.065)" />
            <circle cx={sunX + 6} cy={sunY - 6} r="2.5" fill="rgba(0,0,0,0.055)" />
            <circle cx={sunX + 5} cy={sunY + 8} r="1.9" fill="rgba(0,0,0,0.05)" />
          </g>
        ) : (
          <g>
            <circle cx={sunX} cy={sunY} r="32" fill="rgba(255,220,140,0.22)" />
            <circle cx={sunX} cy={sunY} r="24" fill="url(#m-sunFill)" />
          </g>
        )}

        <g fill="#fff" opacity={sky.isMoon ? 0.16 : 0.84}>
          {CLOUDS.map((c, i) => (
            <g key={i} className="m-cloud" style={{ ...cssVars({ '--dx': `${c.dx}px` }), animationDuration: `${c.dur}s`, animationDelay: `${-(c.dur * c.ph).toFixed(1)}s` }}>
              <g transform={`translate(${c.x},${c.y}) scale(${c.s})`}>
                <circle cx="28" cy="24" r="14" /><circle cx="48" cy="18" r="18" /><circle cx="68" cy="24" r="13" /><rect x="16" y="24" width="62" height="14" rx="7" />
              </g>
            </g>
          ))}
        </g>

        {/* Một đàn chim bay đập cánh (ban ngày), cả đàn dùng chung một nhịp vỗ cánh */}
        {sky.day > 0.5 && (
          <g transform="translate(0,318)" opacity="0.72">
            <g className="m-birds" style={{ animationDuration: '28s', animationDelay: '-5s' }}>
              <g className="m-flap">
                {[0, 1, 2].map((b) => (
                  <path key={b} transform={`translate(${b * 17},${(b % 2) * 8})`} d="M-5.5 0 Q-2.7 -4.2 0 0 Q2.7 -4.2 5.5 0" stroke="#2B3445" strokeWidth="1.4" fill="none" strokeLinecap="round" />
                ))}
              </g>
            </g>
          </g>
        )}

        {/* Khinh khí cầu bay lơ lửng */}
        <g className="m-balloon">
          <g transform="translate(54,296) scale(0.54)" opacity={sky.isMoon ? 0.45 : 0.94}>
            <path d="M25 2C11 2 3 13 3 25c0 12 8 21 15 27h14c7-6 15-15 15-27C47 13 39 2 25 2z" fill="#FF8A6B" />
            <path d="M25 2c-6 6-9 14-9 23 0 12 4 21 8 27h2c4-6 8-15 8-27 0-9-3-17-9-23z" fill="#FFE27A" />
            <rect x="20" y="60" width="10" height="8" rx="2" fill="#8C6A47" />
          </g>
        </g>

        <path d="M0 386 Q85 352 180 376 T390 366 V700 H0 Z" fill="url(#m-h0)" />
        <rect x="0" y="388" width="390" height="72" fill="url(#m-mist)" opacity={mistOpacity.toFixed(2)} />
        <path d="M0 444 Q115 408 230 434 T390 424 V700 H0 Z" fill="url(#m-h1)" />
        <rect x="0" y="450" width="390" height="68" fill="url(#m-mist)" opacity={(mistOpacity * 0.85).toFixed(2)} />
        <path d="M0 506 Q125 476 260 500 T390 488 V700 H0 Z" fill="url(#m-h2)" />
        <path d="M0 582 Q140 558 285 576 T390 568 V700 H0 Z" fill="url(#m-h3)" />

        {/* Calm Reflective Lake at Bottom */}
        <rect x="0" y="624" width="390" height="30" fill="url(#m-bank)" />
        <path d="M0 652 Q50 642 110 651 T230 648 T390 652 V844 H0 Z" fill="url(#m-lake)" />
        <path d="M0 652 Q50 642 110 651 T230 648 T390 652" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.6" strokeLinecap="round" />
        <g className="m-wave">
          {[676, 700, 728, 758, 790, 820].map((ly, li) => (
            <path key={ly} d={`M-24 ${ly} q28 -3.5 56 0 t56 0 t56 0 t56 0 t56 0 t56 0 t56 0 t56 0 t56 0`} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth={li === 0 ? 1.6 : 1.1} strokeLinecap="round" />
          ))}
        </g>
        <g transform="translate(26,764)">
          <g className="m-sail">
            <g opacity={sky.isMoon ? 0.6 : 0.96}>
              <path d="M-10 0h20l-4 5.5h-12z" fill="#7A5A3B" />
              <path d="M0.8 -15v14h9z" fill="#fff" />
              <path d="M-0.8 -12v11h-6.5z" fill="#FFE8A6" />
            </g>
          </g>
        </g>
        <g transform={`translate(${sunX}, 662)`}>
          <g className="m-refl">
            {[
              [2, 46, 0.55],
              [11, 60, 0.7],
              [22, 48, 0.6],
              [34, 36, 0.45],
              [47, 24, 0.35],
              [62, 14, 0.22],
            ].map(([ry, rw, ro], ri) => (
              <rect key={ri} x={-rw / 2} y={ry} width={rw} height="2.4" rx="1.2" fill={reflColor} opacity={ro} />
            ))}
          </g>
        </g>

        <g transform="translate(88,354) scale(0.68)">
          <path d="M13 58l4-30h10l4 30z" fill="#6F6053" /><path d="M12 29l10-8 10 8z" fill="#4D4037" />
          <g className="m-wm-spin"><path d="M22 20L19 0h6zM22 20L44 17v6zM22 20l3 20h-6zM22 20L0 23v-6z" fill="#EFE3CC" /></g>
          <circle cx="22" cy="20" r="3" fill="#4D4037" />
        </g>

        <g transform="translate(274,404) scale(0.74)">
          <rect x="-18" y="-20" width="36" height="22" rx="3" fill={sky.hills[2]} stroke={sky.isMoon ? 'rgba(210,224,255,0.2)' : 'none'} strokeWidth="1" />
          <rect x="8" y="-38" width="7" height="14" rx="1" fill={sky.hills[3]} />
          <path d="M-23 -18L0 -36L23 -18Z" fill={sky.hills[3]} stroke={sky.isMoon ? 'rgba(210,224,255,0.24)' : 'none'} strokeWidth="1" />
          <g fill="#fff" opacity={sky.isMoon ? 0.5 : 0.85}>
            {[0, 1].map((p) => (
              <circle key={p} className="m-smoke" cx="11.5" cy="-40" r="3.4" style={{ animationDelay: `${-(p * 2.5).toFixed(1)}s` }} />
            ))}
          </g>
          {sky.isMoon && <circle cx="-6" cy="-10" r="22" fill="url(#m-winHalo)" />}
          <rect x="-10" y="-14" width="8" height="8" rx="1.5" fill={sky.isMoon ? '#FFD978' : 'rgba(255,255,255,0.48)'} />
        </g>

        {sky.day < 0.45 &&
          Array.from({ length: 3 }, (_, i) => (
            <circle
              key={`fly-${i}`}
              className="m-firefly"
              cx={34 + ((i * 67 + 23) % 322)}
              cy={440 + ((i * 49) % 190)}
              r="10"
              fill="url(#m-flyGlow)"
              style={{ animationDelay: `${-((i % 5) * 1.1).toFixed(1)}s` }}
            />
          ))}

      </svg>

      {/* Header */}
      <header className="m-topbar" style={{ position: 'relative', zIndex: 10 }}>
        <span className="m-pill-scrim m-num">{datePill}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="m-icon-btn m-icon-btn--scrim" onClick={openSearch} aria-label="Tìm nhanh">
            <MIcon name="search" size={17} />
          </button>
          <button type="button" className="m-icon-btn m-icon-btn--scrim" style={{ position: 'relative', color: '#FFD27A' }} onClick={() => setAgentPanel(true)} aria-label="Trợ lý Nhịp">
            <MIcon name="firefly" size={17} />
            {agentOn && <i className="m-ai-dot" aria-hidden="true" />}
          </button>
          <button type="button" className="m-icon-btn m-icon-btn--scrim" onClick={openMenu} aria-label="Menu" aria-haspopup="dialog">
            <MIcon name="more" size={17} />
          </button>
        </div>
      </header>

      {/* Greeting */}
      <div className="m-sky-shadow m-today-greeting">
        <h1 style={{ margin: 0, fontSize: 36, fontWeight: 800, lineHeight: 1.06, letterSpacing: '-0.025em' }}>
          {greetFor(now)},<br />
          <em className="m-serif" style={{ fontWeight: 500, color: '#FFF3C4', fontSize: name.length > 10 ? '0.85em' : undefined }}>{name}.</em>
        </h1>
        {week.visible && (
        <div className="m-today-sub">
            <button type="button" className="m-week-pill" onClick={() => setWeekOpen(true)} aria-label={`Tuần qua: ${week.summary.bloomed} hoa nở. Mở chi tiết`}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 21v-9" />
                <circle cx="12" cy="8" r="3" />
                <path d="M12 5c0-2 1.2-3 2.6-3 0 1.8-.8 3-2.6 3zM9 8c-2 0-3 1.2-3 2.6 1.8 0 3-.8 3-2.6zM15 8c2 0 3 1.2 3 2.6-1.8 0-3-.8-3-2.6z" />
              </svg>
              Tuần qua · <b className="m-num">{week.summary.bloomed}</b> hoa
            </button>
        </div>
        )}
      </div>

      <StartGuideCard />
      <MobileInstallCard busy={inviteBusy} />

      {/* Interactive Garden: Bushes + Flowers + Flower Tip */}
      <div style={{ position: 'relative', zIndex: 10, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', padding: '0 8px 6px' }}>
        {sky.day > 0.5 && BUTTERFLIES.map((b, i) => (
          <span key={i} className="m-butterfly" aria-hidden="true" style={{ left: b.left, bottom: b.bottom, animationDuration: `${b.dur}s`, animationDelay: `${b.delay}s` }}>
            <svg viewBox="-10 -8 20 16" width="17" height="14">
              <g className="m-bfly-wings" fill={b.color}>
                <ellipse cx="-4.2" cy="-2" rx="4.4" ry="3.8" /><ellipse cx="4.2" cy="-2" rx="4.4" ry="3.8" />
                <ellipse cx="-3" cy="3" rx="2.8" ry="2.4" /><ellipse cx="3" cy="3" rx="2.8" ry="2.4" />
              </g>
              <rect x="-0.7" y="-5" width="1.4" height="10" rx="0.7" fill="#3B2F2A" />
            </svg>
          </span>
        ))}
        {habShow.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${habShow.length}, 1fr)`, gap: 2, padding: '0 4px', marginBottom: 6 }}>
            {habShow.map((h, hi) => {
              const on = Boolean(h.log[today]);
              const col = labelsById.get(h.labelId)?.color ?? '#7CE3B0';
              const run = streak(h, today);
              const stage = bushStage(run);
              return (
                <button key={h.id} type="button" className="m-today-bush" aria-pressed={on} aria-label={bushLabel(h.name, on, run)} onClick={() => onBush(h.id, on)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 48, gap: 2 }}>
                  <svg viewBox="-26 -24 52 38" style={{ width: 62, height: 44, overflow: 'visible' }} aria-hidden="true">
                    <ellipse cx="0" cy="10" rx="20" ry="4" fill="rgba(0,0,0,0.2)" />
                    <g className={growIn ? 'm-grow' : undefined} style={growIn ? growStyle(hi) : undefined}>
                    <g className={wateredId === h.id || pokedId === h.id ? 'm-poke' : undefined}>
                    <g className="m-sway m-sway--bush" style={swayStyle(hi + 1)}>
                    <circle cx="-11" cy="1" r="9.5" fill="#357C44" /><circle cx="11" cy="1" r="9.5" fill="#357C44" />
                    <circle cx="0" cy="-7" r="12" fill="#459753" /><circle cx="-6" cy="4" r="8" fill="#53AD5F" /><circle cx="7" cy="4" r="8" fill="#53AD5F" />
                    {/* lớn dần theo chuỗi ngày: thêm lá (3+), nụ (7+), hoa nở (21+); chỉ là nét vẽ, không đổi dữ liệu */}
                    <g className={`m-bush-x${on ? ' on' : ''}`} data-stage={stage}>
                      <g className="m-bx-leaf">
                        {[[-17, -2, -40], [18, -1, 40], [-1, -17, 5]].map(([lx, ly, rot], li) => (
                          <path key={li} transform={`translate(${lx},${ly}) rotate(${rot})`} d="M0 0C-3.4 -3.4 -2.8 -9 0 -12C2.8 -9 3.4 -3.4 0 0Z" fill={li === 2 ? '#7FD488' : '#4FAE5C'} />
                        ))}
                      </g>
                      <g className="m-bx-bud">
                        {[[-6, -14], [8, -11], [-15, -2]].map(([bx, by], bi) => (
                          <g key={bi} transform={`translate(${bx},${by})`}>
                            <path d="M0 -5.4C2.7 -2.7 3 0 0 2C-3 0 -2.7 -2.7 0 -5.4Z" fill={col} />
                            <path d="M-2.4 1Q0 3 2.4 1L0 -0.7Z" fill="#3F8F4E" />
                          </g>
                        ))}
                      </g>
                      <g className="m-bx-bloom">
                        {[[-6, -14], [8, -11], [-15, -2]].map(([bx, by], bi) => (
                          <g key={bi} transform={`translate(${bx},${by - 1})`}>
                            {[0, 60, 120, 180, 240, 300].map((a) => (
                              <ellipse key={a} cx="0" cy="-3.4" rx="2.2" ry="3.6" fill={col} transform={`rotate(${a})`} />
                            ))}
                            <circle r="2" fill="#FFE27A" />
                          </g>
                        ))}
                      </g>
                    </g>
                    </g>
                    </g>
                    </g>
                    {wateredId === h.id && [-13, -2, 10].map((dx, di) => (
                      <circle key={`rain-${di}`} className="m-raindrop" cx={dx} cy="-26" r="2.4" fill="#8BD2FF" style={{ animationDelay: `${di * 90}ms` }} />
                    ))}
                    {on
                      ? (
                        <g className="m-sway m-sway--bush" style={swayStyle(hi + 1)}>
                          {[[-10,-6],[2,-12],[11,-4],[-2,1],[8,3]].map(([bx,by], bi) => (
                            <g key={bi}><circle cx={bx} cy={by} r="2.8" fill={col} /><circle cx={bx} cy={by} r="1.2" fill="#FFE27A" /></g>
                          ))}
                        </g>
                      )
                      : (
                        <g className="m-drop">
                          <path d="M0 -24 C3.5 -19 5 -16 5 -13.5 A5 5 0 0 1 -5 -13.5 C-5 -16 -3.5 -19 0 -24 Z" fill="#8BD2FF" stroke="#fff" strokeWidth="1.2" />
                        </g>
                      )}
                  </svg>
                  <span className="m-today-habit-name">{h.name.replace(/ \d+ (phút|trang)$/i, '')}</span>
                </button>
              );
            })}
          </div>
        )}

        {bushTip && !picked && (
          <div className="m-flower-tip m-bush-tip" role="status">
            <span className="m-bush-tip-text">
              <span className="m-trunc" style={{ display: 'block' }}>{bushTip.name}</span>
              <small>Đã tưới hôm nay · chuỗi {streak(bushTip, today)} ngày</small>
            </span>
            <button
              type="button"
              className="m-btn m-btn--coral"
              style={{ height: 44, padding: '0 14px' }}
              onClick={() => {
                toggleBush(bushTip.id, true);
                setBushTipId(null);
              }}
            >
              Bỏ tưới
            </button>
            <span className="m-flower-caret" style={{ left: `calc(${(((habShow.findIndex((h) => h.id === bushTip.id) + 0.5) / habShow.length) * 100).toFixed(1)}% - 6px)` }} aria-hidden="true" />
          </div>
        )}

        {picked && (
          <div className="m-flower-tip">
            {picked.start !== undefined && <span className="m-num" style={{ fontWeight: 700, color: '#FFD27A', flexShrink: 0 }}>{fmtClock(picked.start)}</span>}
            <span className="m-trunc" style={{ fontWeight: 600, flex: 1 }}>{picked.title}</span>
            <button type="button" className="m-btn m-btn--mint" style={{ height: 44, padding: '0 14px' }} onClick={() => toggleDone(picked.id)}>
              {picked.status === 'done' ? 'Mở lại' : 'Xong'}
            </button>
            <span className="m-flower-caret" style={{ left: `calc(${arrowLeftPct}% - 6px)` }} aria-hidden="true" />
          </div>
        )}

        <svg viewBox="0 0 390 76" style={{ width: '100%', height: 76, overflow: 'visible' }}>
          {gardenTasks.map((t, i) => {
            const col = labelsById.get(t.labelId)?.color ?? '#FF9AC6';
            const x = 36 + i * 63;
            const y = 40 + Math.sin(i * 1.9) * 5;
            const sel = t.id === pickedId;
            const done = t.status === 'done';
            return (
              <g
                key={t.id}
                className="m-flower"
                transform={`translate(${x},${y})`}
                style={{ cursor: 'pointer' }}
                role="button"
                tabIndex={0}
                aria-label={t.title}
                aria-pressed={sel}
                onClick={() => {
                  setBushTipId(null);
                  setPickedId((cur) => (cur === t.id ? null : t.id));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setBushTipId(null);
                    setPickedId((cur) => (cur === t.id ? null : t.id));
                  }
                }}
              >
                {/* vùng chạm rộng (62×72) cho ngón tay */}
                <rect x="-31" y="-42" width="62" height="72" fill="transparent" pointerEvents="all" />
                <ellipse cx="0" cy="24" rx="10" ry="2.8" fill="rgba(0,0,0,0.2)" />
                <g className={growIn ? 'm-grow' : undefined} style={growIn ? growStyle(i + 3) : undefined}>
                <g className={sel ? 'm-poke' : 'm-press'}>
                <g className="m-sway" style={swayStyle(i)}>
                  <path d="M0 24 C-1.5 14 1.5 7 0 0" stroke="#47A258" strokeWidth="3" fill="none" strokeLinecap="round" />
                  <path d="M-1 14 C-9 13 -11 9 -9 6 C-5 8 -3 11 -1 14 Z" fill="#62BF6D" />
                  <path d="M1 11 C8 10 10 7 8 4 C5 6 3 9 1 11 Z" fill="#4DA75A" />
                  {done ? (
                    <g transform="translate(0,-4)"><g className={bloomedId === t.id ? 'm-bloom' : undefined}>
                      <circle r="16" fill={col} opacity="0.18" />
                      {[0, 60, 120, 180, 240, 300].map((a) => (
                        <ellipse key={a} cx="0" cy="-9" rx="5" ry="9" fill={col} opacity="0.94" transform={`rotate(${a})`} />
                      ))}
                      <circle r="5.4" fill="#FFE27A" />
                      <circle r="2.8" fill="#F6B13A" />
                    </g></g>
                  ) : (
                    <g>
                      <path d="M0 -13 C5 -9 6 -3 3 0 C1 1.5 -1 1.5 -3 0 C-6 -3 -5 -9 0 -13 Z" fill={col} />
                      <path d="M-3 0 Q0 2.5 3 0 L0 -2.5 Z" fill="#3F8F4E" />
                    </g>
                  )}
                </g>
                </g>
                </g>
                {done && bloomedId === t.id &&
                  Array.from({ length: 9 }, (_, k) => {
                    const ang = (k / 9) * Math.PI * 2 + 0.3;
                    const dist = 26 + (k % 3) * 9;
                    return (
                      <rect
                        key={`cf-${k}`}
                        className="m-confetti"
                        x="-1.5"
                        y="-8"
                        width="3"
                        height="5"
                        rx="0.8"
                        fill={k % 3 === 0 ? col : k % 3 === 1 ? '#FFE27A' : '#fff'}
                        style={cssVars({ '--dx': `${(Math.cos(ang) * dist).toFixed(1)}px`, '--dy': `${(Math.sin(ang) * dist * 0.8 + 10).toFixed(1)}px`, animationDelay: `${(k % 3) * 40}ms` })}
                      />
                    );
                  })}
                {sel && <circle cx="0" cy="-2" r="21" fill="none" stroke="#fff" strokeWidth="1.8" strokeDasharray="3 3" />}
                {focusCandidate && t.id === focusCandidate.id && t.start !== undefined && (
                  <text x="0" y="37" textAnchor="middle" fontSize="10" fontWeight="700" fill="#FFE8A6">{fmtClock(t.start)}</text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Single 2-Row Focus Dock */}
      <div style={{ position: 'relative', zIndex: 20, padding: '0 12px calc(max(10px, env(safe-area-inset-bottom)) + 74px)' }}>
        <div className="m-focus-dock">
          {focusCandidate ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ position: 'relative', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <svg viewBox="0 0 44 44" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }} aria-hidden="true">
                  <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="4" />
                  <circle cx="22" cy="22" r="18" fill="none" stroke="#FFD27A" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(113 * focusProgress).toFixed(0)} 114`} />
                </svg>
                <span className="m-num" style={{ position: 'absolute', fontSize: 11, fontWeight: 800 }}>{focusCandidate.duration}p</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="m-num" style={{ fontSize: 11.5, fontWeight: 700, color: '#FFD27A' }}>
                  {focusStatus}{focusCandidate.start !== undefined ? ` · ${fmtClock(focusCandidate.start)} – ${fmtClock(focusCandidate.start + focusCandidate.duration)}` : ''}
                </div>
                <div className="m-today-task-name">{focusCandidate.title}</div>
              </div>
              <button
                type="button"
                className="m-icon-btn"
                style={{ background: focusCandidate.status === 'done' ? '#7CE3B0' : 'rgba(255,255,255,0.15)', color: focusCandidate.status === 'done' ? '#0E2417' : '#fff', border: '1px solid rgba(255,255,255,0.25)' }}
                onClick={() => toggleDone(focusCandidate.id)}
                aria-label={focusCandidate.status === 'done' ? 'Mở lại việc này' : 'Đánh dấu xong việc này'}
              >
                <MIcon name="check" size={17} />
              </button>
            </div>
          ) : (
            <div className="m-today-empty">
              <p>Hôm nay chưa có việc nào trên lịch.</p>
              <button type="button" className="m-btn m-btn--primary" onClick={() => setQuickOpen(true)}>
                <MIcon name="plus" size={16} /> {data.tasks.length === 0 ? 'Gieo việc đầu tiên' : 'Gieo việc hôm nay'}
              </button>
            </div>
          )}

          {focusCandidate && (
            <>
              {missed.length > 0 && <p className="m-today-missed">{missed.length} việc đã qua giờ · Mở Lịch hôm nay để xếp lại</p>}
              <div className="m-today-dock-actions">
                <button type="button" className="m-btn" onClick={() => setListOpen(true)} aria-label="Xem việc hôm nay">
                  Lịch hôm nay
                </button>
                <button type="button" className="m-btn" onClick={() => setQuickOpen(true)} aria-label="Thêm việc hôm nay">
                  Thêm việc
                </button>
                <button type="button" className="m-btn m-btn--primary" onClick={() => {
                  navigate(`/tap-trung?task=${encodeURIComponent(focusCandidate.title)}&p=${encodeURIComponent(focusCandidate.labelId)}`);
                }}>
                  Tập trung
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Tuần qua: ba con số tính bằng code */}
      <BottomSheet open={weekOpen} onClose={() => setWeekOpen(false)} label="Tuần qua">
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <h3>Tuần qua</h3>
            <button type="button" className="m-icon-btn" onClick={() => setWeekOpen(false)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          <ul className="m-week-list">
            <li>
              <b className="m-num m-display">{week.summary.bloomed}</b>
              <span>hoa nở<small>việc xong trong 7 ngày qua</small></span>
            </li>
            <li>
              <b className="m-num m-display">{fmtCompact(week.summary.focusMinutes)}</b>
              <span>
                tập trung
                {week.summary.focusDelta !== null && (
                  <small className={`m-week-d${week.summary.focusDelta > 0 ? ' up' : week.summary.focusDelta < 0 ? ' dn' : ''}`}>
                    {week.summary.focusDelta !== 0 && <DeltaArrow up={week.summary.focusDelta > 0} />}
                    {focusDeltaText(week.summary.focusDelta)}
                  </small>
                )}
              </span>
            </li>
            {week.summary.bestHabit && (
              <li>
                <b className="m-num m-display">{week.summary.bestHabit.days}/7</b>
                <span>ngày giữ {week.summary.bestHabit.name}<small>thói quen giữ tốt nhất</small></span>
              </li>
            )}
          </ul>
          <div className="m-week-actions">
            <button type="button" className="m-btn m-btn--primary" onClick={() => navigate('/thong-ke?r=7', { replace: true })}>
              Xem chi tiết
            </button>
            <button
              type="button"
              className="m-btn"
              onClick={() => {
                week.dismiss();
                setWeekOpen(false);
              }}
            >
              Ẩn đến tuần sau
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Today Schedule Sheet */}
      <BottomSheet
        open={listOpen}
        onClose={() => {
          setListOpen(false);
          setEditId(null);
        }}
        label={editId ? 'Sửa việc' : 'Lịch trình hôm nay'}
        tall={Boolean(editId)}
      >
        {editId ? (
          <TaskEditor taskId={editId} variant="sheet" embedded onClose={() => setEditId(null)} />
        ) : (
        <div className="m-sheet-body" style={{ maxHeight: '65dvh' }}>
          <div className="m-sheet-head">
            <h3>Lịch trình hôm nay ({todayTasks.length})</h3>
            <button type="button" className="m-icon-btn" onClick={() => setListOpen(false)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          {todayTasks.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.65)' }}>Chưa có việc nào hôm nay. Mở Hộp việc hoặc Lịch để xếp nhé.</p>
          ) : (
            <div className="m-glass-list">
              {todayTasks.map((t) => {
                const done = t.status === 'done';
                return (
                  <div key={t.id} className="m-list-row m-today-row" style={{ minHeight: 54 }}>
                    {/* chỉ ô tích mới đánh dấu xong; vùng chạm 44px */}
                    <button type="button" className="m-today-chk" aria-pressed={done} aria-label={`${done ? 'Mở lại' : 'Đánh dấu xong'}: ${t.title}`} onClick={() => toggleDone(t.id)}>
                      <span className={`m-chk${done ? ' on' : ''}`} style={{ borderRadius: 999 }}>
                        <MIcon name="check" size={14} />
                      </span>
                    </button>
                    {/* chạm phần còn lại của dòng để xem và sửa việc */}
                    <button type="button" className="m-today-row-body" aria-label={`Sửa việc: ${t.title}`} onClick={() => setEditId(t.id)}>
                      <div>
                        <div className="m-trunc" style={{ fontSize: 14, fontWeight: 600, textDecoration: done ? 'line-through' : 'none', color: done ? 'rgba(255,255,255,0.5)' : '#fff' }}>{t.title}</div>
                        <div className="m-num" style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
                          {t.start !== undefined ? fmtClock(t.start) : 'Hôm nay'} · {t.duration}p
                        </div>
                      </div>
                      <MIcon name="chevR" size={14} style={{ color: 'rgba(255,255,255,0.45)', flexShrink: 0 }} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <div className="m-today-list-actions">
            <button
              type="button"
              className="m-btn"
              onClick={() => {
                setListOpen(false);
                setQuickOpen(true);
              }}
            >
              <MIcon name="plus" size={16} /> Thêm việc
            </button>
            {todayTasks.length > 0 && <button type="button" className="day-replan-trigger" onClick={() => {
              setListOpen(false);
              setReplanOpen(true);
            }}>Xếp lại hôm nay</button>}
          </div>
          {missed.length > 0 && (
            <p className="m-today-list-note">
              <b className="m-num">{missed.length}</b> việc đã qua giờ mà chưa xong. Xếp lại hôm nay để dời vào giờ còn trống, bạn duyệt trước khi lưu.
            </p>
          )}
        </div>
        )}
      </BottomSheet>
      {replanOpen && <ReplanDialog date={today} onClose={() => setReplanOpen(false)} />}
      {quickOpen && <MobileQuickTaskSheet today={today} destination="today" onClose={() => setQuickOpen(false)} />}
    </div>
  );
}
