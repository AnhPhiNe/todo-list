import { useLayoutEffect, useRef } from 'react';
import { itChuyenDong } from './Xo';

/** Bản sao đứng yên của một phần tử sắp bị gỡ: không bấm được, trình đọc màn hình bỏ qua, giữ nguyên chữ đang gõ và chỗ đang cuộn. */
function banSao(goc: HTMLElement): { ma: HTMLElement; gan: () => void } {
  const con = [...goc.querySelectorAll<HTMLElement>('*')];
  const cuon = con.map((e) => e.scrollTop);
  const o = [...goc.querySelectorAll<HTMLInputElement>('input, textarea, select')].map((e) => e.value);
  const ma = goc.cloneNode(true) as HTMLElement;
  const veGoc = [...goc.querySelectorAll('canvas')];
  ma.querySelectorAll('canvas').forEach((e, i) => {
    if (veGoc[i]?.width) e.getContext('2d')?.drawImage(veGoc[i], 0, 0);
  });
  // khung nhúng (nhạc) mà chép thì sẽ tải lại từ đầu
  ma.querySelectorAll('iframe').forEach((e) => e.remove());
  for (const e of [ma, ...ma.querySelectorAll('*')]) for (const t of ['id', 'role', 'aria-modal', 'aria-label', 'aria-labelledby', 'aria-live', 'data-dialog-portal']) e.removeAttribute(t);
  ma.setAttribute('aria-hidden', 'true');
  ma.setAttribute('inert', '');
  ma.classList.add('dang-tan');
  return {
    ma,
    gan: () => {
      ma.querySelectorAll<HTMLInputElement>('input, textarea, select').forEach((e, i) => { e.value = o[i] ?? ''; });
      ma.querySelectorAll<HTMLElement>('*').forEach((e, i) => { if (cuon[i]) e.scrollTop = cuon[i]; });
    },
  };
}

/**
 * Đặt trong khung ngoài cùng của một hộp trên máy tính. Hộp bị gỡ khỏi trang là biến mất ngay, nên để lại một bản sao tan dần
 * (css `.dang-tan`) cho lúc đóng cũng êm như lúc mở. Hộp thật đã đi rồi nên bấm tiếp được luôn, không phải chờ.
 * Phải là phần tử nằm bên trong: chỉ khi đó React mới báo trước lúc gỡ, còn kịp ghi lại chỗ đang cuộn.
 */
export function TanDi() {
  const moc = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const goc = moc.current?.parentElement;
    if (!goc) return;
    return () => {
      if (typeof goc.animate !== 'function' || itChuyenDong() || !goc.isConnected || document.hidden) return;
      const { ma, gan } = banSao(goc);
      queueMicrotask(() => {
        if (goc.isConnected) return; // chỉ dựng lại hiệu ứng chứ không phải đóng
        document.body.append(ma);
        gan();
        window.setTimeout(() => ma.remove(), 200);
      });
    };
  }, []);
  return <i ref={moc} hidden />;
}
