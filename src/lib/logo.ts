import { useEffect } from 'react';
import type { Canh } from './canh';
import { leNgay, type Le } from './ngayLe';
import { useCanhXem } from './useCanh';
import { useClock } from './useClock';

/** Tệp logo con vịt theo buổi và dịp lễ, do scripts/gen_brand_icons.py sinh. */
export const duongLogo = (canh: Canh, le: Le | null) => `/logo/${canh === 'sunset' ? 'chieu' : canh === 'night' ? 'toi' : 'ngay'}${le ? `-${le}` : ''}.svg?v=1`;

/** Dịp lễ hôm nay, tự đổi khi qua ngày. */
export const useLe = (): Le | null => leNgay(useClock().today);

export function useLogo(): string {
  return duongLogo(useCanhXem(), useLe());
}

/** Giữ biểu tượng trên tab trình duyệt đúng buổi và đúng dịp khi app mở lâu. */
export function BieuTuongTab(): null {
  const src = useLogo();
  useEffect(() => {
    const l = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
    if (l && l.getAttribute('href') !== src) l.href = src;
  }, [src]);
  return null;
}
