import { useEffect, useState } from 'react';

/** Điện thoại và máy tính bảng hẹp, kể cả điện thoại lớn xoay ngang (màn thấp, chạm thô). */
export const MOBILE_Q = '(max-width: 900px), (pointer: coarse) and (max-height: 520px)';

export const isMobileNow = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(MOBILE_Q).matches;

/** Chú thích hiện khi rê chuột. Máy cảm ứng thì bỏ: Android bật nó thành một mẩu chữ ngay dưới ngón tay khi nhấn hơi lâu. */
export const tenKhiRe = (ten: string) => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches ? undefined : ten);

/** Theo dõi một media query, tự cập nhật khi xoay màn hình hoặc đổi kích thước. */
export function useMedia(query: string = MOBILE_Q): boolean {
  const get = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  const [m, setM] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    on();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', on);
      return () => mq.removeEventListener('change', on);
    }
    // Safari đời cũ (< 14) chỉ có addListener/removeListener
    mq.addListener(on);
    return () => mq.removeListener(on);
  }, [query]);
  return m;
}
