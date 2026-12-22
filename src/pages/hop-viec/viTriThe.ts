import type { CSSProperties } from 'react';

/** Chỗ đặt thẻ bay theo tay khi kéo: bên phải dưới con trỏ; sát mép phải hay mép dưới màn hình thì lật sang phía kia, thẻ không bị bóp hẹp hay khuất. */
export function viTriThe(p: { x: number; y: number }, lech = 12): CSSProperties {
  const { innerWidth: w, innerHeight: h } = window;
  return {
    ...(p.x + lech + 268 > w && p.x > w / 2 ? { right: w - p.x + lech } : { left: p.x + lech }),
    ...(p.y + lech + 124 > h ? { bottom: h - p.y + lech } : { top: p.y + lech }),
  };
}
