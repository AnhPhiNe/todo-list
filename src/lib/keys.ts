import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

/**
 * Enter thật sự (không phải Enter dùng để chốt chữ đang gõ bằng bộ gõ tiếng Việt).
 * Bộ gõ có vùng soạn thảo gửi Enter với isComposing = true hoặc keyCode 229.
 */
export function isRealEnter(e: ReactKeyboardEvent | KeyboardEvent): boolean {
  const n = 'nativeEvent' in e ? e.nativeEvent : e;
  return e.key === 'Enter' && !n.isComposing && n.keyCode !== 229;
}

/** Máy Apple (Mac, iPad có bàn phím) dùng phím ⌘ thay cho Ctrl. */
export function isApplePlatform(nav: Pick<Navigator, 'userAgent'> & { platform?: string } = navigator): boolean {
  return /Mac|iPhone|iPad|iPod/i.test(nav.platform || nav.userAgent);
}

/** Nhãn phím tắt theo máy: "⌘K" trên máy Apple, "Ctrl K" ở máy khác. */
export function modKeyLabel(key: string, nav?: Pick<Navigator, 'userAgent'> & { platform?: string }): string {
  return isApplePlatform(nav) ? `⌘${key}` : `Ctrl ${key}`;
}
