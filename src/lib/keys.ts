import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

/**
 * Enter thật sự (không phải Enter dùng để chốt chữ đang gõ bằng bộ gõ tiếng Việt).
 * Bộ gõ có vùng soạn thảo gửi Enter với isComposing = true hoặc keyCode 229.
 */
export function isRealEnter(e: ReactKeyboardEvent | KeyboardEvent): boolean {
  const n = 'nativeEvent' in e ? e.nativeEvent : e;
  return e.key === 'Enter' && !n.isComposing && n.keyCode !== 229;
}
