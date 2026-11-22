import { useMemo, useState, type CSSProperties } from 'react';
import type { AppState, WeekDaySummary, WeekSummary } from '../types';
import {
  clamp,
  dateKey,
  fmtDur,
  formatShortDate,
  getMondayIndex,
  getNiceScale,
  getTodayDate,
  getWeekDates,
  MON_WD,
  WD_FULL,
} from '../utils/dates';
import { Ic } from '../components/IconSprite';

function buildWeekSummary(state: AppState, weekOffset: number): WeekSummary {
  const td = getTodayDate();
  const tk = dateKey(td);
  const dates = getWeekDates(weekOffset);

  const buildDays = (ds: Date[]): WeekDaySummary[] =>
    ds.map((d, i) => {
      const dk = dateKey(d);
      const isToday = dk === tk;
      const isFut = dk > tk;
      const full = isToday ? `${WD_FULL[d.getDay()]} · Hôm nay` : `${WD_FULL[d.getDay()]} · ${formatShortDate(d)}`;
      if (isFut) {
        return { d: MON_WD[i], full, dk, isToday, isFut, focus: 0, rate: 0, tDone: 0, tAll: 0, hBits: state.habits.map(() => 0), topTask: 'Chưa diễn ra' };
      }

      const focus = state.focusLog[dk] || 0;
      const hBits: number[] = state.habits.map((h) => (h.log[dk] ? 1 : 0));
      const hDone = hBits.reduce((a, b) => a + b, 0);

      const dateTasks = state.tasksByDate[dk];
      let tDone: number;
      let tAll: number;
      let topTask: string;

      if (dateTasks && dateTasks.length > 0) {
        tDone = dateTasks.filter((t) => t.done).length;
        tAll = dateTasks.length;
        const bestT = dateTasks.find((t) => t.done && t.prio === 'high') || dateTasks.find((t) => t.done) || dateTasks[0];
        topTask = bestT ? bestT.text : 'Hoàn thành kế hoạch ngày';
      } else {
        const th = state.taskHist[dk] || { done: 0, all: 0, top: 'Chưa ghi nhận việc làm' };
        tDone = th.done;
        tAll = th.all;
        topTask = th.top;
      }

      const tot = tAll + state.habits.length;
      const rate = tot ? Math.round(((tDone + hDone) / tot) * 100) : 0;
      return { d: MON_WD[i], full, dk, isToday, isFut, focus, rate, tDone, tAll, hBits, topTask };
    });

  const days = buildDays(dates);
  const elapsed = days.filter((x) => !x.isFut);
  const totalFocus = elapsed.reduce((a, x) => a + x.focus, 0);
  const avgRate = elapsed.length ? Math.round(elapsed.reduce((a, x) => a + x.rate, 0) / elapsed.length) : 0;
  const bestFocus = elapsed.reduce((a, x) => (x.focus >= a.focus ? x : a), elapsed[0] || days[0]);

  // Compare against previous week's matching elapsed days
  const prevDays = buildDays(getWeekDates(weekOffset - 1)).slice(0, Math.max(1, elapsed.length));
  const prevFocus = prevDays.reduce((a, x) => a + x.focus, 0) || 230;
  const prevRate = prevDays.length ? Math.round(prevDays.reduce((a, x) => a + x.rate, 0) / prevDays.length) : 64;
  const focusDelta = Math.round(((totalFocus - prevFocus) / prevFocus) * 100);
  const rateDelta = avgRate - prevRate;

  const wkTarget = state.goalMins * 5;
  const wkGoalPct = Math.min(100, Math.round((totalFocus / wkTarget) * 100));
  const rangeLabel = `${formatShortDate(dates[0])} – ${formatShortDate(dates[6])}`;

  return {
    rangeLabel,
    days,
    totalFocus,
    avgRate,
    bestFocus,
    focusDelta,
    rateDelta,
    wkTarget,
    wkGoalPct,
    elapsedCount: elapsed.length,
  };
}

function W1SkyAtmosphere({ W }: { W: number }) {
  return (
    <g pointerEvents="none">
      <g transform={`translate(${W - 58} 34)`} opacity=".88">
        <circle r="24" fill="#ffd966" opacity=".18" />
        <circle r="14.5" fill="#ffd966" />
        <g className="sun-rays" stroke="#f5b82e" strokeWidth="2" strokeLinecap="round" opacity=".82">
          <line y1="-23" y2="-19" /><line y1="19" y2="23" /><line x1="-23" x2="-19" /><line x1="19" x2="23" />
          <line x1="-16.5" y1="-16.5" x2="-13.5" y2="-13.5" /><line x1="13.5" y1="13.5" x2="16.5" y2="16.5" />
          <line x1="16.5" y1="-16.5" x2="13.5" y2="-13.5" /><line x1="-13.5" y1="13.5" x2="-16.5" y2="16.5" />
        </g>
      </g>
      <g className="cloud-drift svg-cloud" opacity=".76">
        <ellipse cx="148" cy="30" rx="30" ry="10" fill="#fff" />
        <ellipse cx="168" cy="25" rx="20" ry="9" fill="#fff" />
      </g>
    </g>
  );
}

function W1MiniBloom({ isSel }: { isSel: boolean }) {
  const col = isSel ? '#d94826' : '#1c7d4b';
  const hi = isSel ? '#ffa37a' : '#7ae0a5';
  return (
    <>
      {isSel && <circle r="15" fill="#d94826" opacity=".16" />}
      <path d="M-2 7 C-9 6, -13 2, -13 -2 C-8 -2, -4 1, -2 7 Z" fill="#2ea866" />
      <path d="M2 7 C9 6, 13 2, 13 -2 C8 -2, 4 1, 2 7 Z" fill="#1c7d4b" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <ellipse key={a} cx="0" cy="-6.2" rx={isSel ? 3.4 : 2.9} ry={isSel ? 5.2 : 4.5} fill={col} transform={`rotate(${a})`} />
      ))}
      <circle r={isSel ? 4.2 : 3.5} fill="#ffd84d" />
      <circle cx="-1" cy="-1" r="1.2" fill={hi} opacity=".85" />
    </>
  );
}

export function WeekView({
  state,
  onCycleGoal,
}: {
  state: AppState;
  onCycleGoal: () => void;
}) {
  const [tab, setTab] = useState<'focus' | 'rate'>('focus');
  const [weekOffset, setWeekOffset] = useState(0);
  const [selDay, setSelDay] = useState(getMondayIndex(getTodayDate()));

  const summary = useMemo(() => buildWeekSummary(state, weekOffset), [state, weekOffset]);
  const maxDayIdx = Math.max(0, summary.elapsedCount - 1);
  const safeSelIdx = clamp(selDay, 0, maxDayIdx);
  const sel = summary.days[safeSelIdx];
  const isFocus = tab === 'focus';

  const ringPct = isFocus ? summary.wkGoalPct : summary.avgRate;
  const r = 30;
  const circ = 2 * Math.PI * r;
  const off = (circ * (1 - ringPct / 100)).toFixed(1);
  const focusBarPct = Math.min(100, Math.round((sel.focus / state.goalMins) * 100));
  const taskBarPct = sel.tAll ? Math.round((sel.tDone / sel.tAll) * 100) : 0;
  const hDoneCnt = sel.hBits.reduce((a, b) => a + b, 0);
  const hTotal = state.habits.length;
  const goalHitDays = summary.days.filter((d) => !d.isFut && d.focus >= state.goalMins).length;

  // Bar Chart Geometry
  const W = 640;
  const H = 290;
  const padL = 44;
  const padR = 24;
  const padT = 58;
  const padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;
  const step = plotW / summary.days.length;
  const barW = Math.min(50, step * 0.5);
  const { ceiling, ticks, fmtTick } = getNiceScale(summary.days.map((x) => x.focus), state.goalMins);
  const goalY = padT + plotH * (1 - state.goalMins / ceiling);

  // Wave Chart Geometry
  const xs = summary.days.map((_, i) => padL + step * i + step / 2);
  const ys = summary.days.map((x) => padT + plotH * (1 - x.rate / 100));
  const lastElapsedIdx = Math.max(0, summary.elapsedCount - 1);
  let waveSegs = '';
  for (let i = 0; i < lastElapsedIdx; i++) {
    const mx = ((xs[i] + xs[i + 1]) / 2).toFixed(1);
    waveSegs += ` C ${mx} ${ys[i].toFixed(1)}, ${mx} ${ys[i + 1].toFixed(1)}, ${xs[i + 1].toFixed(1)} ${ys[i + 1].toFixed(1)}`;
  }
  const waveStroke = `M ${padL} ${(ys[0] + 14).toFixed(1)} Q ${((padL + xs[0]) / 2).toFixed(1)} ${ys[0].toFixed(1)}, ${xs[0].toFixed(1)} ${ys[0].toFixed(1)}${waveSegs}`;
  const waveArea = `${waveStroke} L ${xs[lastElapsedIdx].toFixed(1)} ${baseY} L ${padL} ${baseY} Z`;
  const backHill = `M ${padL} ${(padT + plotH * 0.74).toFixed(1)} Q ${(W * 0.3).toFixed(1)} ${(padT + plotH * 0.46).toFixed(1)}, ${(W * 0.58).toFixed(1)} ${(padT + plotH * 0.62).toFixed(1)} T ${W - padR} ${(padT + plotH * 0.74).toFixed(1)} L ${W - padR} ${baseY} L ${padL} ${baseY} Z`;

  const futRemaining = summary.days.length - 1 - lastElapsedIdx;

  return (
    <section className="sec-view fade-in" aria-label="Nhịp tuần và thống kê">
      <div className="sec-h">
        <div>
          <div className="sec-h-top">
            <h2>{weekOffset === 0 ? 'Tuần này' : weekOffset === -1 ? 'Tuần trước' : `${Math.abs(weekOffset)} tuần trước`}</h2>
            <div className="date-pill-nav" role="group" aria-label="Chọn tuần">
              <button
                type="button"
                className="dnav-btn"
                onClick={() => { setWeekOffset((w) => w - 1); setSelDay(6); }}
                disabled={weekOffset <= -2}
                title="Xem tuần trước"
              >
                <Ic name="l" />
              </button>
              <button
                type="button"
                className={`dnav-mid ${weekOffset === 0 ? 'is-td' : ''}`}
                onClick={() => { setWeekOffset(0); setSelDay(getMondayIndex(getTodayDate())); }}
              >
                <b>{weekOffset === 0 ? 'Tuần hiện tại' : 'Xem lại'}</b>
                <span className="tnum">{summary.rangeLabel}</span>
              </button>
              <button
                type="button"
                className="dnav-btn"
                onClick={() => { setWeekOffset((w) => Math.min(0, w + 1)); setSelDay(getMondayIndex(getTodayDate())); }}
                disabled={weekOffset >= 0}
                title="Tuần kế tiếp"
              >
                <Ic name="r" />
              </button>
            </div>
          </div>
          <p>Tự động đồng bộ từ đồng hồ tập trung, việc làm và sổ thói quen — chạm từng ngày để soi chi tiết</p>
        </div>

        <div className="ctrl-row">
          {isFocus && (
            <button type="button" className="goal-btn tnum" onClick={onCycleGoal} title="Bấm để đổi mục tiêu tập trung mỗi ngày (45p / 60p / 90p)">
              <Ic name="target" /> Mục tiêu: {state.goalMins}p/ngày
            </button>
          )}
          <div className="vseg" role="tablist" aria-label="Chế độ biểu đồ tuần">
            <button type="button" className={`vseg-btn ${isFocus ? 'on' : ''}`} onClick={() => setTab('focus')}>
              <Ic name="clock" /> Cột tập trung
            </button>
            <button type="button" className={`vseg-btn ${!isFocus ? 'on' : ''}`} onClick={() => setTab('rate')}>
              <Ic name="wave" /> Đồi % hoàn thành
            </button>
          </div>
        </div>
      </div>

      <div className="w1-sheet">
        <div className="w1-left">
          <div className="w1-l-top">
            <div>
              <b>{isFocus ? 'Cột tập trung nở hoa (7 ngày)' : 'Đồi sóng nhịp hoàn thành'}</b>
              <small>
                {isFocus
                  ? `Ngày đạt từ ${state.goalMins}p sẽ tự bung hoa — chạm "Mục tiêu" phía trên để đổi ngưỡng`
                  : 'Đường sóng tự cập nhật ngay khi bạn tick việc làm hoặc tưới thói quen'}
              </small>
            </div>
          </div>

          {isFocus ? (
            <svg key={`bars-${weekOffset}-${state.goalMins}`} className="chart-svg" viewBox={`0 0 ${W} ${H}`} aria-label="Biểu đồ cột tập trung nở hoa">
              <defs>
                <linearGradient id="w1SelGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#22965b" /><stop offset="100%" stopColor="#145c38" /></linearGradient>
                <linearGradient id="w1HitGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#37b373" /><stop offset="100%" stopColor="#1b7a49" /></linearGradient>
                <linearGradient id="w1WarmGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f0b649" /><stop offset="100%" stopColor="#cf7b0e" /></linearGradient>
              </defs>
              <W1SkyAtmosphere W={W} />
              <path
                d={`M ${padL} ${baseY} Q ${(W * 0.28).toFixed(1)} ${(baseY - 34).toFixed(1)}, ${(W * 0.56).toFixed(1)} ${(baseY - 16).toFixed(1)} T ${W - padR} ${(baseY - 26).toFixed(1)} L ${W - padR} ${baseY} Z`}
                fill="var(--leaf)"
                opacity=".065"
              />
              {ticks.map((v) => {
                const y = +(padT + plotH * (1 - v / ceiling)).toFixed(1);
                return (
                  <g key={v}>
                    <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--line)" strokeDasharray={v === 0 ? undefined : '4 5'} />
                    <text x={padL - 10} y={y + 4} textAnchor="end" fontFamily="DM Sans, sans-serif" fontSize="11" fontWeight="700" fill="var(--mute)">{fmtTick(v)}</text>
                  </g>
                );
              })}

              <line x1={padL} y1={goalY} x2={W - padR} y2={goalY} stroke="var(--coral)" strokeWidth="1.6" strokeDasharray="5 5" opacity=".78" />
              <rect x={W - padR - 88} y={goalY - 22} width="88" height="19" rx="9.5" fill="var(--coral-soft)" stroke="var(--coral-bd)" strokeWidth="1" />
              <text x={W - padR - 44} y={goalY - 9} textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontSize="10.2" fontWeight="800" fill="var(--coral)">
                Mục tiêu {state.goalMins}p
              </text>

              {summary.days.map((x, i) => {
                const cx = padL + step * i + step / 2;
                const bx = cx - barW / 2;
                const isSel = i === safeSelIdx;

                if (x.isFut) {
                  const ghostH = Math.max(36, Math.round(plotH * 0.25));
                  const gy = baseY - ghostH;
                  return (
                    <g key={x.dk} opacity=".78">
                      <rect x={bx} y={gy} width={barW} height={ghostH} rx="11" fill="color-mix(in srgb,var(--leaf) 4%,transparent)" stroke="var(--line2)" strokeWidth="1.3" strokeDasharray="4 4" />
                      <circle cx={cx} cy={baseY - 12} r="3.2" fill="var(--line2)" />
                      <text x={cx} y={H - 11} textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontSize="11.6" fontWeight="700" fill="var(--mute)">{x.d}</text>
                    </g>
                  );
                }

                const bh = x.focus > 0 ? Math.max(16, (x.focus / ceiling) * plotH) : 6;
                const by = baseY - bh;
                const hitGoal = x.focus >= state.goalMins;
                const fill = isSel ? 'url(#w1SelGrad)' : hitGoal ? 'url(#w1HitGrad)' : 'url(#w1WarmGrad)';
                const lblY = hitGoal ? by - 31 : by - 9;

                return (
                  <g key={x.dk} className="day-hit" onClick={() => setSelDay(i)}>
                    <rect x={cx - step / 2} y={padT - 20} width={step} height={plotH + padB + 20} fill="transparent" />
                    {isSel && (
                      <rect x={bx - 3.5} y={by - 3.5} width={barW + 7} height={bh + 7} rx="14" fill="none" stroke="var(--ink)" strokeWidth="2" opacity=".75" />
                    )}
                    <g className="anim-bar" style={{ animationDelay: `${(i * 0.05).toFixed(2)}s` }}>
                      <rect className="bar-body" x={bx} y={by} width={barW} height={bh} rx="11" fill={fill} />
                    </g>
                    {hitGoal && (
                      <g transform={`translate(${cx.toFixed(1)} ${(by - 15).toFixed(1)})`}>
                        <g className="anim-bloom" style={{ animationDelay: `${(0.24 + i * 0.06).toFixed(2)}s` }}>
                          <g className={isSel ? 'bloom-sway' : ''}><W1MiniBloom isSel={isSel} /></g>
                        </g>
                      </g>
                    )}
                    <text x={cx} y={lblY} textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontSize="11.8" fontWeight="800" fill={isSel ? 'var(--ink)' : 'var(--ink-2)'} style={{ paintOrder: 'stroke', stroke: 'var(--paper)', strokeWidth: '4px', strokeLinejoin: 'round' }}>
                      {fmtDur(x.focus)}
                    </text>
                    <text x={cx} y={H - 11} textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontSize="11.8" fontWeight={isSel || x.isToday ? '800' : '700'} fill={isSel ? 'var(--ink)' : x.isToday ? 'var(--leaf)' : 'var(--mute)'}>
                      {x.d}{x.isToday ? ' · Nay' : ''}
                    </text>
                  </g>
                );
              })}
            </svg>
          ) : (
            <svg key={`wave-${weekOffset}`} className="chart-svg" viewBox={`0 0 ${W} ${H}`} aria-label="Đồi sóng hoàn thành 7 ngày">
              <defs>
                <linearGradient id="w1HillGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1c7d4b" stopOpacity=".34" />
                  <stop offset="100%" stopColor="#1c7d4b" stopOpacity=".03" />
                </linearGradient>
              </defs>
              <W1SkyAtmosphere W={W} />
              {[0, 50, 100].map((v) => {
                const y = +(padT + plotH * (1 - v / 100)).toFixed(1);
                return (
                  <g key={v}>
                    <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--line)" strokeDasharray={v === 0 ? undefined : '4 5'} />
                    <text x={padL - 9} y={y + 4} textAnchor="end" fontFamily="DM Sans, sans-serif" fontSize="10.5" fontWeight="700" fill="var(--mute)">{v}%</text>
                  </g>
                );
              })}
              <path d={backHill} fill="var(--leaf)" opacity=".06" />
              <path className="anim-area" d={waveArea} fill="url(#w1HillGrad)" />

              {futRemaining > 0 && (() => {
                const fx0 = xs[lastElapsedIdx];
                const fy0 = ys[lastElapsedIdx];
                const fxEnd = xs[summary.days.length - 1];
                const futMidY = Math.min(baseY - 40, Math.max(padT + 26, fy0 + 8));
                const futPath = `M ${fx0.toFixed(1)} ${fy0.toFixed(1)} C ${(fx0 + 48).toFixed(1)} ${fy0.toFixed(1)}, ${((fx0 + fxEnd) / 2).toFixed(1)} ${futMidY.toFixed(1)}, ${fxEnd.toFixed(1)} ${futMidY.toFixed(1)}`;
                const badgeX = (xs[lastElapsedIdx + 1] + fxEnd) / 2;
                const badgeY = Math.max(padT + 30, futMidY - 26);
                return (
                  <g>
                    <path d={futPath} fill="none" stroke="var(--leaf)" strokeWidth="2" strokeDasharray="5 6" opacity=".36" strokeLinecap="round" />
                    <rect x={badgeX - 42} y={badgeY - 12} width="84" height="20" rx="10" fill="var(--paper)" stroke="var(--line2)" strokeWidth="1" opacity=".9" />
                    <text x={badgeX} y={badgeY + 1.5} textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontSize="10" fontWeight="800" fill="var(--mute)">
                      {futRemaining} ngày sắp tới
                    </text>
                  </g>
                );
              })()}

              <path className="anim-wave" d={waveStroke} fill="none" stroke="var(--leaf)" strokeWidth="3.6" strokeLinecap="round" />

              {summary.days.map((x, i) => {
                const cx = xs[i];
                const cy = ys[i];
                const isSel = i === safeSelIdx;
                if (x.isFut) {
                  return (
                    <g key={x.dk}>
                      <line x1={cx} y1={baseY - 18} x2={cx} y2={baseY} stroke="var(--line2)" strokeWidth="1.2" strokeDasharray="2 3" />
                      <circle cx={cx} cy={baseY - 18} r="4.2" fill="var(--paper)" stroke="var(--line2)" strokeWidth="1.5" />
                      <text x={cx} y={H - 11} textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontSize="11.6" fontWeight="700" fill="var(--mute)">{x.d}</text>
                    </g>
                  );
                }
                return (
                  <g key={x.dk} className="day-hit" onClick={() => setSelDay(i)}>
                    <rect x={cx - step / 2} y={padT - 18} width={step} height={plotH + padB + 18} fill="transparent" />
                    <line x1={cx} y1={cy} x2={cx} y2={baseY} stroke={isSel ? 'var(--coral)' : 'var(--leaf)'} strokeWidth={isSel ? '1.8' : '1.4'} strokeDasharray="3 3" opacity={isSel ? '.6' : '.28'} />
                    <g transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)})`}>
                      <g className="anim-bloom" style={{ animationDelay: `${(0.26 + i * 0.07).toFixed(2)}s` }}>
                        <g className={isSel ? 'bloom-sway' : ''}><W1MiniBloom isSel={isSel} /></g>
                      </g>
                    </g>
                    <text x={cx} y={cy - 19} textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontSize="12" fontWeight="800" fill={isSel ? 'var(--coral)' : 'var(--ink)'} style={{ paintOrder: 'stroke', stroke: 'var(--paper)', strokeWidth: '4px', strokeLinejoin: 'round' }}>
                      {x.rate}%
                    </text>
                    <text x={cx} y={H - 11} textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontSize="11.8" fontWeight={isSel || x.isToday ? '800' : '700'} fill={isSel ? 'var(--ink)' : x.isToday ? 'var(--leaf)' : 'var(--mute)'}>
                      {x.d}{x.isToday ? ' · Nay' : ''}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}

          <div className="w1-foot-leg">
            <div className="w1-leg-l">
              {isFocus ? (
                <>
                  <span><i style={{ background: 'var(--leaf)' }} />Đạt mục tiêu ({goalHitDays}/{summary.elapsedCount} ngày nở hoa)</span>
                  <span><i style={{ background: 'var(--morn)' }} />Dưới mục tiêu</span>
                </>
              ) : (
                <>
                  <span><i style={{ background: 'var(--leaf)' }} />Nhịp hoàn thành</span>
                  <span><i style={{ background: 'var(--coral)' }} />Ngày đang soi</span>
                </>
              )}
            </div>
            <span>Bấm vào bất kỳ ngày nào để xem chi tiết →</span>
          </div>
        </div>

        <div className="w1-right">
          {/* HERO WEEKLY ACHIEVEMENT HEADER */}
          <div className="w1-kpi-hero">
            <div className="w1-kpi-left">
              <div className="w1-kpi-lbl">{isFocus ? 'Tổng tập trung tuần' : 'Nhịp hoàn thành TB'}</div>
              <div className="w1-kpi-num tnum">{isFocus ? fmtDur(summary.totalFocus) : `${summary.avgRate}%`}</div>
              <div className="w1-kpi-badges">
                <span className={`w1-delta-chip tnum ${(isFocus ? summary.focusDelta : summary.rateDelta) < 0 ? 'neg' : ''}`}>
                  {(isFocus ? summary.focusDelta : summary.rateDelta) >= 0 ? '+' : ''}
                  {isFocus ? summary.focusDelta : summary.rateDelta}% vs tuần trước
                </span>
              </div>
              <div className="w1-kpi-sub tnum">
                {isFocus
                  ? summary.totalFocus < summary.wkTarget
                    ? `Đạt ${goalHitDays}/${summary.elapsedCount} ngày · Còn ${fmtDur(summary.wkTarget - summary.totalFocus)} chạm 100%`
                    : `Đạt ${goalHitDays}/${summary.elapsedCount} ngày · Đã chạm mốc mục tiêu tuần!`
                  : `Trung bình ${summary.elapsedCount} ngày · Đỉnh ${Math.max(...summary.days.map((d) => d.rate))}%`}
              </div>
            </div>

            <div
              className="w1-hero-ring"
              title={isFocus ? `Tiến độ mục tiêu tập trung cả tuần (${fmtDur(summary.wkTarget)})` : 'Nhịp hoàn thành trung bình tuần'}
            >
              <svg viewBox="0 0 74 74">
                <circle cx="37" cy="37" r={r} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="6" />
                <circle
                  cx="37"
                  cy="37"
                  r={r}
                  fill="none"
                  stroke="#ffe27a"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circ.toFixed(1)}
                  strokeDashoffset={off}
                />
              </svg>
              <div className="mid tnum">
                <b>{ringPct}%</b>
                <span>{isFocus ? 'mục tiêu' : 'nhịp TB'}</span>
              </div>
            </div>
          </div>

          {/* CRISP WHITE DAILY DETAIL CARD ON COOL SAGE SURFACE */}
          <div className="w1-day-card fade-in" key={sel.dk}>
            <div className="w1-dc-head">
              <b>{sel.full}</b>
              <div className="day-step">
                <button type="button" className="dstep-btn" onClick={() => setSelDay((d) => Math.max(0, d - 1))} disabled={safeSelIdx === 0} aria-label="Ngày trước">
                  <Ic name="l" />
                </button>
                <button type="button" className="dstep-btn" onClick={() => setSelDay((d) => Math.min(maxDayIdx, d + 1))} disabled={safeSelIdx >= maxDayIdx} aria-label="Ngày sau">
                  <Ic name="r" />
                </button>
              </div>
            </div>

            <div className="w1-m-list tnum">
              <div>
                <div className="w1-m-h">
                  <span>Tập trung</span>
                  <strong>{fmtDur(sel.focus)} {sel.focus >= state.goalMins ? '(Đạt)' : `/ ${state.goalMins}p`}</strong>
                </div>
                <div className="w1-m-bar">
                  <i style={{ width: `${focusBarPct}%`, background: sel.focus >= state.goalMins ? 'var(--leaf)' : 'var(--morn)' }} />
                </div>
              </div>
              <div>
                <div className="w1-m-h">
                  <span>Việc trong ngày</span>
                  <strong>{sel.tDone}/{sel.tAll} việc · {taskBarPct}%</strong>
                </div>
                <div className="w1-m-bar">
                  <i style={{ width: `${taskBarPct}%`, background: 'var(--eve)' }} />
                </div>
              </div>
              <div>
                <div className="w1-m-h">
                  <span>Thói quen nở hoa</span>
                  <strong>{hDoneCnt}/{hTotal} loài cây</strong>
                </div>
                <div className="w1-hdots">
                  {state.habits.map((h, idx) => {
                    const isDone = Boolean(sel.hBits[idx]);
                    return (
                      <span
                        key={h.id}
                        className={`w1-hd ${isDone ? 'on' : 'off'}`}
                        style={{ '--hc': h.color } as CSSProperties}
                      >
                        {isDone ? (
                          <span className="w1-hd-chk" style={{ background: h.color }}>
                            <Ic name="check" />
                          </span>
                        ) : (
                          <i className="w1-hd-dot" />
                        )}
                        {h.short || h.text.slice(0, 10)}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* TIGHT HIGHLIGHT FOOTER STRIP WITH SVG ICONS */}
          <div className="w1-meta-cards tnum">
            <div className="w1-meta-pill">
              <span className="w1-mp-ic star">
                <Ic name="star-f" />
              </span>
              <div className="w1-mp-txt">
                <small>Việc nổi bật ngày {sel.d}</small>
                <b title={sel.topTask}>{sel.topTask}</b>
              </div>
            </div>
            <div className="w1-meta-pill">
              <span className="w1-mp-ic flame">
                <Ic name="flame" />
              </span>
              <div className="w1-mp-txt">
                <small>Ngày sâu nhất tuần</small>
                <b>{summary.bestFocus.d} · {fmtDur(summary.bestFocus.focus)}</b>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
