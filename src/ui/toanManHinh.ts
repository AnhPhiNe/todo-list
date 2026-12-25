import { useCallback, useEffect, useState } from 'react';
import { laApp } from '../lib/laApp';

const thoat = () => {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
};

/** Máy giấu được khung trình duyệt không. iPhone và app Android thì không. */
export const coToan = (): boolean => !laApp() && typeof document.documentElement.requestFullscreen === 'function';

/**
 * Toàn màn hình: giấu cả khung trình duyệt nếu máy cho phép. iPhone và app Android không có chức năng đó
 * thì vẫn bật được, trang chỉ giấu bớt nút của mình. Esc hoặc rời trang là thoát.
 */
export function useToan(): [boolean, (bat: boolean) => void] {
  const [toan, setToan] = useState(false);
  const dat = useCallback((bat: boolean) => {
    setToan(bat);
    if (!bat) thoat();
    else if (coToan()) void document.documentElement.requestFullscreen().catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!toan) return;
    const doi = () => !document.fullscreenElement && setToan(false);
    const phim = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      dat(false);
    };
    document.addEventListener('fullscreenchange', doi);
    document.addEventListener('keydown', phim);
    return () => {
      document.removeEventListener('fullscreenchange', doi);
      document.removeEventListener('keydown', phim);
      thoat();
    };
  }, [toan, dat]);
  return [toan, dat];
}

/** Bật là lặng ngay để thấy có tác dụng; ai chạm, rê chuột hay bấm phím thì thức, để yên `ms` lại lặng. */
export function useLang(bat: boolean, ms = 3500): boolean {
  const [lang, setLang] = useState(false);
  useEffect(() => {
    if (!bat) return;
    let id = 0;
    const thuc = () => {
      setLang(false);
      window.clearTimeout(id);
      id = window.setTimeout(() => setLang(true), ms);
    };
    setLang(true);
    const loai = ['pointermove', 'pointerdown', 'keydown'] as const;
    loai.forEach((l) => window.addEventListener(l, thuc, { passive: true }));
    return () => {
      window.clearTimeout(id);
      loai.forEach((l) => window.removeEventListener(l, thuc));
      setLang(false);
    };
  }, [bat, ms]);
  return lang;
}
