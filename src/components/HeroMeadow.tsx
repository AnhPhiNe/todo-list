import { useEffect, useRef, useState } from 'react';
import type { ClockInfo } from '../types';
import { clamp, fmtDur, getGreeting } from '../utils/dates';
import { Ic } from './IconSprite';

const MEADOW_XS = [462, 500, 538, 580, 618, 776, 812, 848, 880, 732];
const MEADOW_CS = ['#d95d39', '#e5a922', '#ffffff', '#1f7a73', '#ff8a3d', '#d95d39', '#e5a922', '#ffffff', '#1f7a73', '#ff8a3d'];
const FG_BLADES = [600, 630, 662, 720, 752, 790];

const STARS = [...Array(56)].map((_, i) => ({
  lx: ((i * 37) % 97) + 1.5,
  ty: ((i * 23) % 66) + 2,
  delay: (i % 7) * 0.45,
  scale: 0.6 + (i % 4) * 0.22,
}));

export function HeroMeadow({
  clk,
  name,
  onChangeName,
  onCycleSky,
  pct,
  tasksDone,
  tasksTotal,
  habitsDone,
  habitsTotal,
  focusMins,
  primaryCta,
  secondaryCta,
  editableName = true,
  uid = 'hero',
}: {
  clk: ClockInfo;
  name: string;
  onChangeName?: (v: string) => void;
  onCycleSky: () => void;
  pct: number;
  tasksDone: number;
  tasksTotal: number;
  habitsDone: number;
  habitsTotal: number;
  focusMins: number;
  primaryCta: { label: string; icon: 'plus' | 'sparkles' | 'arrow-r'; onClick: () => void };
  secondaryCta: { label: string; icon: 'sprout' | 'play'; onClick: () => void };
  editableName?: boolean;
  uid?: string;
}) {
  const [shownPct, setShownPct] = useState(pct);
  const [petalsBurst, setPetalsBurst] = useState<number>(0);
  const prevPctRef = useRef(pct);
  const shownRef = useRef(pct);

  useEffect(() => {
    const from = shownRef.current;
    const to = pct;
    if (from === to) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = clamp((t - t0) / 620, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      const val = Math.round(from + (to - from) * e);
      shownRef.current = val;
      setShownPct(val);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [pct]);

  useEffect(() => {
    if (pct === 100 && prevPctRef.current < 100) {
      setPetalsBurst((b) => b + 1);
    }
    prevPctRef.current = pct;
  }, [pct]);

  const total = tasksTotal + habitsTotal;
  const left = tasksTotal - tasksDone + (habitsTotal - habitsDone);
  const subtitle = !total
    ? 'Khu vườn đang chờ hạt giống đầu tiên. Bắt đầu bằng một việc nhỏ nhé.'
    : pct === 100
      ? 'Hoa đã nở rộ! Hôm nay bạn hoàn thành trọn vẹn, hãy tự thưởng cho mình.'
      : pct >= 70
        ? `Sắp nở hoa rồi, chỉ còn ${left} bước nhỏ nữa thôi.`
        : pct >= 35
          ? `Cây đang lớn rất tốt. Còn ${left} bước nữa để cả vườn nở rộ.`
          : 'Mầm non đã nhú. Mỗi việc xong là một giọt nước cho khu vườn.';

  const p = clk.period;
  const h = clk.h;
  let celX: number;
  let celY: number;
  if (p === 'night') {
    const t = clamp(((h < 5 ? h + 24 : h) - 19) / 10, 0, 1);
    celX = 440 + t * 320;
    celY = 294 - Math.sin(t * Math.PI) * 42;
  } else {
    const t = clamp((h - 5.5) / 13, 0, 1);
    celX = 440 + t * 320;
    celY = 294 - Math.sin(t * Math.PI) * 44;
  }

  const stemScale = 0.18 + (0.82 * pct) / 100;
  const stemH = 190;
  const bloomScale = clamp((pct - 50) / 40, 0, 1);
  const meadowCount = Math.round((pct / 100) * MEADOW_XS.length);
  const skyIcon = p === 'night' ? 'moon' : p === 'day' ? 'sun' : 'dawn';
  const periodLabel = { dawn: 'Bình minh', day: 'Ban ngày', dusk: 'Hoàng hôn', night: 'Ban đêm' }[p];

  return (
    <section className={`hero sky-${p} ${pct >= 100 ? 'full' : ''}`}>
      <div className="stars" aria-hidden="true">
        {STARS.map((st, idx) => (
          <i
            key={idx}
            style={{
              left: `${st.lx}%`,
              top: `${st.ty}%`,
              animationDelay: `${st.delay}s`,
              transform: `scale(${st.scale})`,
            }}
          />
        ))}
      </div>

      {petalsBurst > 0 && (
        <div key={petalsBurst} aria-hidden="true">
          {[...Array(34)].map((_, i) => {
            const cs = ['#d95d39', '#e5a922', '#ff8a3d', '#1f7a73', '#2fa865'];
            return (
              <i
                key={i}
                className="petal"
                style={{
                  left: `${(i * 29 + 7) % 98}%`,
                  background: cs[i % 5],
                  animationDuration: `${3 + (i % 5) * 0.55}s`,
                  animationDelay: `${(i % 7) * 0.14}s`,
                  transform: `rotate(${i * 37}deg)`,
                }}
              />
            );
          })}
        </div>
      )}

      <button
        type="button"
        className="skybtn"
        onClick={onCycleSky}
        aria-label="Đổi thời điểm trong ngày"
        title="Bấm để đổi ánh sáng bầu trời (Tự động / Bình minh / Ban ngày / Hoàng hôn / Ban đêm)"
      >
        <Ic name={skyIcon} />
        <span>Bầu trời: {clk.label}</span>
      </button>

      <svg className="scene" viewBox="0 0 900 520" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <defs>
          <radialGradient id={`${uid}Glow`}>
            <stop offset="0" stopColor="#fff6c8" stopOpacity=".95" />
            <stop offset=".5" stopColor="#ffe28a" stopOpacity=".35" />
            <stop offset="1" stopColor="#ffe28a" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}MGlow`}>
            <stop offset="0" stopColor="#cfe0ff" stopOpacity=".6" />
            <stop offset="1" stopColor="#cfe0ff" stopOpacity="0" />
          </radialGradient>
        </defs>

        <g id="cel" style={{ transform: `translate(${celX.toFixed(1)}px,${celY.toFixed(1)}px)` }}>
          <g className="sunG">
            <circle r="120" fill={`url(#${uid}Glow)`} />
            <g className="rays" stroke="#ffd23f" strokeWidth="5" strokeLinecap="round">
              <path d="M0 -58V-76M0 58V76M-58 0H-76M58 0H76M41 -41l12 -12M-41 41l-12 12M41 41l12 12M-41 -41l-12 -12" />
            </g>
            <circle r="42" fill="#ffd84d" />
            <circle r="42" fill="none" stroke="#ffb520" strokeWidth="3" opacity=".6" />
            <circle cx="-14" cy="-4" r="4" fill="#8a4b00" />
            <circle cx="14" cy="-4" r="4" fill="#8a4b00" />
            <path d="M-12 10q12 12 24 0" stroke="#8a4b00" strokeWidth="3.5" fill="none" strokeLinecap="round" />
            <circle cx="-26" cy="8" r="6" fill="#ff8a65" opacity=".55" />
            <circle cx="26" cy="8" r="6" fill="#ff8a65" opacity=".55" />
          </g>
          <g className="moonG">
            <circle r="110" fill={`url(#${uid}MGlow)`} />
            <path d="M-6 -42A42 42 0 1 0 38 14A34 34 0 0 1 -6 -42Z" fill="#fff4c9" />
          </g>
        </g>

        <g transform="translate(0 120)"><g className="cloud c1"><g fill="#fff"><ellipse cx="60" cy="40" rx="62" ry="22" /><circle cx="40" cy="26" r="26" /><circle cx="82" cy="22" r="32" /></g></g></g>
        <g transform="translate(0 205)"><g className="cloud c2"><g fill="#fff"><ellipse cx="50" cy="30" rx="48" ry="16" /><circle cx="34" cy="20" r="18" /><circle cx="64" cy="16" r="22" /></g></g></g>
        <g transform="translate(0 70)"><g className="cloud c3"><g fill="#fff"><ellipse cx="50" cy="30" rx="54" ry="18" /><circle cx="30" cy="20" r="20" /><circle cx="68" cy="14" r="26" /></g></g></g>
        <g transform="translate(0 110)"><path className="bird" d="M0 0q8-9 16 0q8-9 16 0" style={{ animationDuration: '46s' }} /></g>
        <g transform="translate(0 160)"><path className="bird" d="M0 0q7-8 14 0q7-8 14 0" style={{ animationDuration: '60s', animationDelay: '-20s' }} /></g>

        <path d="M0 340C150 296 300 332 450 340S760 306 900 336V520H0Z" style={{ fill: 'var(--h1)', transition: 'fill 1s' }} />
        <path d="M0 396C200 350 380 410 560 392S800 366 900 392V520H0Z" style={{ fill: 'var(--h2)', transition: 'fill 1s' }} />
        <path d="M0 440C220 408 420 462 640 436S820 424 900 436V520H0Z" style={{ fill: 'var(--h3)', transition: 'fill 1s' }} />

        <g>
          {MEADOW_XS.map((x, i) => {
            const mh = 34 + ((i * 37) % 30);
            const my = 448 + ((i * 13) % 14);
            return (
              <g key={i} className={`mf ${i < meadowCount ? 'on' : ''}`} style={{ transform: `translate(${x}px,${my}px)` }}>
                <g className="grow">
                  <g className="sway" style={{ animationDelay: `${-i * 0.5}s`, animationDuration: `${3 + (i % 3)}s` }}>
                    <path d={`M0 0V-${mh}`} stroke="#2e9b55" strokeWidth="3.5" strokeLinecap="round" />
                    <path d={`M0 -${mh * 0.4}q-12 -4 -14 -14q12 2 14 14z`} fill="#3dbb6a" />
                    <g transform={`translate(0 -${mh})`}>
                      {[0, 72, 144, 216, 288].map((a) => (
                        <circle key={a} cx="0" cy="-8" r="6.5" fill={MEADOW_CS[i]} transform={`rotate(${a})`} />
                      ))}
                      <circle r="5" fill="#ffd84d" />
                    </g>
                  </g>
                </g>
              </g>
            );
          })}
        </g>

        <ellipse cx="690" cy="476" rx="66" ry="9" fill="#000" opacity=".2" />
        <g id="plant">
          <path d="M-46 0H46L36 66Q35 72 28 72H-28Q-35 72 -36 66Z" fill="#e8663d" />
          <path d="M-52 -4Q-52 -16 -40 -16H40Q52 -16 52 -4V6H-52Z" fill="#f47a4d" />
          <path d="M-40 -16H40Q52 -16 52 -4V0H-52V-4Q-52 -16 -40 -16Z" fill="#ff9366" opacity=".7" />
          <path d="M-30 8L-26 62" stroke="#fff" strokeOpacity=".28" strokeWidth="6" strokeLinecap="round" />
          <ellipse cx="0" cy="-14" rx="42" ry="7" fill="#5a3320" />
          <rect x="-4.5" y="-190" width="9" height="190" rx="4.5" fill="#2e9b55" style={{ transform: `scaleY(${stemScale})`, transformOrigin: '0 0' }} />

          <g>
            {[
              [0.3, 0],
              [0.55, 22],
              [0.78, 48],
            ].map(([f, thr], i) => {
              const sc = i === 0 ? Math.max(0.45, clamp((pct - thr) / 20, 0, 1)) : clamp((pct - thr) / 22, 0, 1);
              const fillL = i % 2 ? '#3dbb6a' : '#47c775';
              const fillR = i % 2 ? '#2fa865' : '#3dbb6a';
              return (
                <g key={i} style={{ transform: `translateY(${-stemH * stemScale * f}px) scale(${sc})` }}>
                  <g style={{ transform: `scale(${1 - i * 0.12})` }}>
                    <g transform="rotate(-8)">
                      <path d="M0 0C-24 -30 -66 -28 -82 -4C-58 16 -18 16 0 0Z" fill={fillL} />
                      <path d="M-6 -2C-26 -10 -48 -10 -68 -4" stroke="#1d7a47" strokeWidth="2" fill="none" opacity=".5" />
                    </g>
                    <g transform="scale(-1 1) rotate(-8)">
                      <path d="M0 0C-24 -30 -66 -28 -82 -4C-58 16 -18 16 0 0Z" fill={fillR} />
                      <path d="M-6 -2C-26 -10 -48 -10 -68 -4" stroke="#1d7a47" strokeWidth="2" fill="none" opacity=".5" />
                    </g>
                  </g>
                </g>
              );
            })}
          </g>

          <g style={{ transform: `translateY(${-stemH * stemScale}px)` }}>
            <g style={{ opacity: pct >= 10 && pct < 52 ? 1 : 0 }}>
              <ellipse cy="-16" rx="15" ry="22" fill="#ff5c93" />
              <path d="M-16 -2Q0 -26 16 -2Q0 8 -16 -2Z" fill="#2e9b55" />
            </g>
            <g style={{ transform: `scale(${bloomScale})`, opacity: bloomScale > 0.01 ? 1 : 0 }}>
              <g>
                {[...Array(10)].map((_, i) => (
                  <ellipse key={i} cx="0" cy="-44" rx="17" ry="30" fill="#ff4f8b" transform={`rotate(${(i * 360) / 10})`} />
                ))}
              </g>
              <g>
                {[...Array(10)].map((_, i) => (
                  <ellipse key={i} cx="0" cy="-38" rx="14" ry="24" fill="#ff8fb5" transform={`rotate(${(i * 360) / 10 + 18})`} />
                ))}
              </g>
              <circle r="22" fill="#ffc233" />
              <circle r="22" fill="none" stroke="#e9a000" strokeWidth="3" opacity=".5" />
              <circle cx="-8" cy="-3" r="3" fill="#6b3a00" />
              <circle cx="8" cy="-3" r="3" fill="#6b3a00" />
              <path d="M-7 5q7 7 14 0" stroke="#6b3a00" strokeWidth="2.6" fill="none" strokeLinecap="round" />
              <circle cx="-14" cy="5" r="3.5" fill="#ff7a59" opacity=".6" />
              <circle cx="14" cy="5" r="3.5" fill="#ff7a59" opacity=".6" />
            </g>
          </g>

          <g className="spark" fill="#fff3a0">
            <path d="M-90 -170l4 12 12 4-12 4-4 12-4-12-12-4 12-4z" />
            <path d="M90 -200l5 14 14 5-14 5-5 14-5-14-14-5 14-5z" />
            <path d="M-60 -250l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" />
            <path d="M70 -120l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" />
          </g>
        </g>

        <g>
          <path d="M0 484C300 464 600 492 900 474V520H0Z" style={{ fill: 'var(--h4)', transition: 'fill 1s' }} />
          {FG_BLADES.map((x, i) => (
            <path
              key={x}
              d={`M${x} 484q${i % 2 ? -6 : 6} -${18 + (i % 3) * 5} ${i % 2 ? -14 : 14} -${24 + (i % 2) * 6}M${x + 6} 484q2 -${20 + (i % 2) * 6} ${i % 2 ? 10 : -8} -${28 + (i % 3) * 4}`}
              stroke="var(--h4)"
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
              style={{ transition: 'stroke 1s' }}
            />
          ))}
        </g>

        <g transform="translate(520 300)"><g className="bfly"><g className="wing"><ellipse cx="-9" cy="-4" rx="9" ry="6" fill="#ff8a3d" transform="rotate(-20 -9 -4)" /><ellipse cx="9" cy="-4" rx="9" ry="6" fill="#ff8a3d" transform="rotate(20 9 -4)" /></g><rect x="-1.5" y="-8" width="3" height="14" rx="1.5" fill="#4a2a10" /></g></g>
        <g transform="translate(790 330)"><g className="bfly b2"><g className="wing"><ellipse cx="-8" cy="-4" rx="8" ry="5" fill="#a78bfa" transform="rotate(-20 -8 -4)" /><ellipse cx="8" cy="-4" rx="8" ry="5" fill="#a78bfa" transform="rotate(20 8 -4)" /></g><rect x="-1.5" y="-8" width="3" height="14" rx="1.5" fill="#3a2a66" /></g></g>

        <circle className="ff" cx="560" cy="380" r="4" />
        <circle className="ff" cx="610" cy="330" r="3" style={{ animationDelay: '-1.5s' }} />
        <circle className="ff" cx="820" cy="360" r="4" style={{ animationDelay: '-2.5s' }} />
        <circle className="ff" cx="500" cy="420" r="3" style={{ animationDelay: '-3s' }} />
        <circle className="ff" cx="760" cy="300" r="3" style={{ animationDelay: '-.8s' }} />
      </svg>

      <div className="hero-in">
        <div className="kicker">
          <Ic name={skyIcon} />
          <span>{periodLabel} · {clk.clock}</span>
        </div>
        <h1>
          <span>{getGreeting(h)}</span>,<br />
          {editableName && onChangeName ? (
            <span
              className="name"
              contentEditable
              suppressContentEditableWarning
              spellCheck={false}
              role="textbox"
              aria-label="Tên của bạn (bấm để sửa)"
              title="Bấm để đổi tên"
              onBlur={(e) => {
                const v = (e.currentTarget.textContent || '').trim().slice(0, 24) || 'bạn';
                e.currentTarget.textContent = v;
                onChangeName(v);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
            >
              {name}
            </span>
          ) : (
            <span className="name">{name}</span>
          )}
          .
        </h1>
        <p className="sub">{subtitle}</p>
        <div className="cta">
          <button type="button" className="btn pri" onClick={primaryCta.onClick}>
            <Ic name={primaryCta.icon} />
            {primaryCta.label}
          </button>
          <button type="button" className="btn gh" onClick={secondaryCta.onClick}>
            <Ic name={secondaryCta.icon} />
            {secondaryCta.label}
          </button>
        </div>
        <div className="hstats">
          <div className="big">
            <span>{shownPct}</span>
            <sup>%</sup>
          </div>
          <div className="chips tnum">
            <div className="chip"><b>{tasksDone}/{tasksTotal}</b>việc hôm nay</div>
            <div className="chip"><b>{habitsDone}/{habitsTotal}</b>thói quen</div>
            <div className="chip"><b>{fmtDur(focusMins)}</b>tập trung</div>
          </div>
        </div>
      </div>
    </section>
  );
}
