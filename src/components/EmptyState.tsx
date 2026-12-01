import type { ReactNode } from 'react';
import './empty-state.css';

export type EmptyArt = 'goal' | 'inbox' | 'habit' | 'journal';

const MINT = '#7CE3B0';
const GOLD = '#FFD27A';
const SOIL = 'rgba(255,255,255,.1)';
const LINE = 'rgba(255,255,255,.55)';
const PAPER = 'rgba(255,255,255,.07)';

/** Một mầm hai lá, gốc ở (x, y), cao `h`. Phần mọc có lớp es-grow để nảy mầm nhẹ khi xuất hiện. */
function Sprout({ x, y, h, s = 1 }: { x: number; y: number; h: number; s?: number }) {
  const w = 12 * s;
  return (
    <g className="es-grow">
      <path d={`M${x} ${y}V${y - h}`} stroke={MINT} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <path d={`M${x} ${y - h + 2}c0-${8 * s}-${w * 0.7}-${12 * s}-${w * 1.6}-${12 * s} 0 ${7 * s} ${w * 0.7} ${12 * s} ${w * 1.6} ${12 * s}z`} fill={MINT} />
      <path d={`M${x} ${y - h + 8}c0-${6 * s} ${w * 0.7}-${10 * s} ${w * 1.6}-${10 * s} 0 ${6 * s}-${w * 0.7} ${10 * s}-${w * 1.6} ${10 * s}z`} fill={MINT} opacity=".8" />
    </g>
  );
}

/** Hình minh họa theo chất "vườn" của Nhịp, hai tông (mint và vàng nắng) trên nền trung tính; vẽ bằng SVG inline, không dùng emoji. */
function Art({ kind }: { kind: EmptyArt }) {
  return (
    <svg className="es-art" viewBox="0 0 120 100" focusable="false" aria-hidden="true">
      <ellipse cx="60" cy="90" rx="38" ry="6" fill={SOIL} />
      {kind === 'goal' && (
        <>
          <Sprout x={40} y={88} h={30} />
          <path d="M44 56C54 40 62 38 76 36" stroke={MINT} strokeWidth="1.8" strokeLinecap="round" strokeDasharray="1 6" fill="none" opacity=".8" />
          <path d="M84 90V26" stroke={LINE} strokeWidth="2.2" strokeLinecap="round" />
          <path className="es-flag" d="M84 26l20 7-20 8z" fill={GOLD} />
          <circle cx="84" cy="25" r="2.4" fill={GOLD} />
        </>
      )}
      {kind === 'inbox' && (
        <>
          <path d="M26 58l9-18h50l9 18v24a4 4 0 0 1-4 4H30a4 4 0 0 1-4-4z" fill={PAPER} stroke={LINE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M26 58h22l4 7h16l4-7h22" fill="none" stroke={LINE} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
          <Sprout x={60} y={64} h={20} s={0.9} />
          <circle cx="92" cy="28" r="2.6" fill={GOLD} />
          <path d="M92 20v-3M92 39v-3M84 28h-3M103 28h-3" stroke={GOLD} strokeWidth="1.8" strokeLinecap="round" opacity=".85" />
        </>
      )}
      {kind === 'habit' && (
        <>
          <path d="M26 46h30a5 5 0 0 1 5 5v22a5 5 0 0 1-5 5H26a5 5 0 0 1-5-5V51a5 5 0 0 1 5-5z" fill={PAPER} stroke={LINE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M61 56l20-12" stroke={LINE} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M21 54c-9 0-9 14 0 14" fill="none" stroke={LINE} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M26 46c0-4 4-6 8-6h6c4 0 8 2 8 6" fill="none" stroke={LINE} strokeWidth="1.8" strokeLinecap="round" />
          <g fill={GOLD}>
            <circle cx="86" cy="50" r="2.6" />
            <circle cx="92" cy="60" r="2.6" opacity=".85" />
            <circle cx="86" cy="70" r="2.6" opacity=".7" />
          </g>
          <Sprout x={92} y={88} h={16} s={0.85} />
        </>
      )}
      {kind === 'journal' && (
        <>
          <path d="M60 46C50 40 36 40 26 44v36c10-4 24-4 34 2z" fill={PAPER} stroke={LINE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M60 46c10-6 24-6 34-2v36c-10-4-24-4-34 2z" fill={PAPER} stroke={LINE} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M60 46v36" stroke={LINE} strokeWidth="1.8" />
          <path d="M34 54c6-1 12-1 18 1M34 62c6-1 12-1 18 1M68 55c6-2 12-2 18-1M68 63c6-2 12-2 18-1" stroke="rgba(255,255,255,.28)" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          <Sprout x={60} y={46} h={16} s={0.85} />
          <path d="M92 22a8 8 0 1 0 8 10 6.5 6.5 0 0 1-8-10z" fill={GOLD} />
        </>
      )}
    </svg>
  );
}

/**
 * Trạng thái rỗng dùng chung cho desktop và điện thoại: hình vườn nhỏ, tiêu đề, mô tả, một hành động.
 * Hình chỉ để trang trí (aria-hidden); nảy mầm nhẹ một lần khi hiện, tắt hẳn khi người dùng chọn giảm chuyển động.
 */
export function EmptyState({
  art,
  title,
  description,
  action,
  as: Heading = 'h3',
  className = '',
}: {
  art: EmptyArt;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  as?: 'h2' | 'h3';
  className?: string;
}) {
  return (
    <div className={`es ${className}`.trim()}>
      <Art kind={art} />
      <Heading className="es-title">{title}</Heading>
      {description && <p className="es-desc">{description}</p>}
      {action && <div className="es-act">{action}</div>}
    </div>
  );
}
