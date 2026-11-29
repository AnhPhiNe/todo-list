import { useMemo } from 'react';
import { computeSky } from '../lib/sky';
import { useClock } from '../lib/useClock';

/** Dải trời ở đầu các trang phụ: màu theo giờ (biến --s0..--s2 do Scene đặt), mặt trời hoặc trăng đi trên đường chân trời, một mầm nhỏ. */
export function SkyBand() {
  const { now } = useClock();
  const sky = useMemo(() => computeSky(now), [now]);
  const orbY = 82 - Math.sin(sky.arc * Math.PI) * 22;
  return (
    <div className="page-horizon" aria-hidden="true">
      <i className={'sb-orb' + (sky.isMoon ? ' moon' : '')} style={{ left: `${(6 + sky.arc * 88).toFixed(1)}%`, top: orbY }} />
      <svg viewBox="0 0 1200 120" preserveAspectRatio="none">
        <path d="M0 92 Q280 42 620 74 T1200 58 L1200 120 L0 120 Z" fill={sky.hills[1]} opacity=".7" />
        <path d="M0 104 Q380 68 780 90 T1200 80 L1200 120 L0 120 Z" fill={sky.hills[2]} opacity=".85" />
      </svg>
      <svg className="sb-sprout" viewBox="0 0 22 26">
        <path d="M11 26V12" stroke={sky.hills[3]} strokeWidth="2" strokeLinecap="round" fill="none" />
        <path d="M11 13C11 8 8 5 3 5c0 4 3 8 8 8zM11 15c0-4 3-7 8-7 0 4-3 7-8 7z" fill="#7CE3B0" opacity=".9" />
      </svg>
    </div>
  );
}
