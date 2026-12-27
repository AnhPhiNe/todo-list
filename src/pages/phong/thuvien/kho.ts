import { create } from 'zustand';
import type { Canh } from '../../../lib/canh';
import { useHieuUng, useMay } from '../../../lib/mayYeu';
import { useState } from 'react';
import type { Gio, ThuVien } from './canh';

/** Máy đã thử mà không vẽ nổi: dùng hình cũ tới lần mở app sau. */
const useHong = create<{ hong: boolean }>(() => ({ hong: false }));
export const baoHong = () => useHong.setState({ hong: true });

const veDuoc = () => typeof WebGL2RenderingContext !== 'undefined' && typeof DecompressionStream !== 'undefined' && !useMay.getState().mem;

/** Phần phòng học này vẽ bằng thư viện 3D hay bằng căn phòng gỗ cũ. */
export function useCoBa(): boolean {
  const hong = useHong((s) => s.hong);
  const muc = useHieuUng();
  // mức hiệu ứng tự hạ giữa chừng thì không đổi cả căn phòng
  const [dau] = useState(() => veDuoc() && muc !== 'off');
  return dau && !hong;
}

export const GIO: Record<Canh, Gio> = { dawn: 'sang', day: 'ngay', sunset: 'chieu', night: 'dem', rain: 'mua' };
/** Màu tường: phòng bạn bè và phòng chung dùng màu đầu, sau đó theo thứ tự CHU_DE. */
const SON = ['#7fa394', '#c98268', '#8f7fb0', '#7f93b8', '#6f9fa8', '#d3a55c', '#b58a6a'] as const;
export const sonCua = (chuDe?: number): string => SON[chuDe ?? 0] ?? SON[0];

/* Một bộ vẽ cho cả phần phòng học: màn chọn phòng, trong phòng, tủ đồ. Rời hẳn một lúc mới trả bộ nhớ. */
const GIU_MS = 4000;
let dang: Promise<ThuVien> | null = null;
let soNguoi = 0;
let hen = 0;
const dung = async (): Promise<ThuVien> => {
  const { dungCanh } = await import('./canh');
  const cv = document.createElement('canvas');
  const c = await dungCanh(cv, {
    nhe: useMay.getState().bac > 0 || window.innerWidth < 900,
    giam: matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  await c.san();
  cv.addEventListener('webglcontextlost', () => {
    if (!c.T.bo) baoHong();
  });
  return c;
};

/** Mượn bộ vẽ; gọi hàm trả về khi rời. `co` không chạy nữa nếu đã trả. */
export function muon(co: (c: ThuVien) => void): () => void {
  let bo = false;
  soNguoi++;
  window.clearTimeout(hen);
  dang ??= dung();
  const p = dang;
  p.then(
    (c) => !bo && co(c),
    () => {
      if (dang === p) dang = null;
      if (!bo) baoHong();
    },
  );
  return () => {
    if (bo) return;
    bo = true;
    if (--soNguoi) return;
    hen = window.setTimeout(() => {
      dang = null;
      p.then((c) => c.huy(), () => undefined);
    }, GIU_MS);
  };
}

/* việc vẽ hình nhỏ xếp hàng: mỗi khung hình chỉ làm vài việc cho khỏi khựng, xong thì vẽ lại cảnh chính */
const viec: { c: ThuVien; f: () => void }[] = [];
let chay = 0;
const lam = () => {
  const het = performance.now() + 7;
  const c = new Set<ThuVien>();
  do {
    const v = viec.shift();
    if (!v || v.c.T.bo) continue;
    v.f();
    c.add(v.c);
  } while (viec.length && performance.now() < het);
  c.forEach((x) => x.ve());
  chay = viec.length ? requestAnimationFrame(lam) : 0;
};
export const xepHang = (c: ThuVien, f: () => void) => {
  viec.push({ c, f });
  chay ||= requestAnimationFrame(lam);
};
