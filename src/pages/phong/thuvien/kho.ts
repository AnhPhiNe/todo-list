import { create } from 'zustand';
import type { Canh } from '../../../lib/canh';
import { hieuUngCuaSettings } from '../../../lib/canh';
import { useMay } from '../../../lib/mayYeu';
import { useStore } from '../../../store/store';
import { useState } from 'react';
import type { Gio, ThuVien } from './canh';

/* Vẽ hỏng thì dùng hình cũ, nhưng chỉ nghỉ một lúc: lần mở màn sau lại thử. Riêng máy không có WebGL thì thôi hẳn.
 * `tat`: cả phần phòng học; `cham`: chỉ căn phòng đang cử động, hình nhỏ đứng yên vẫn vẽ được. */
const useNghi = create<{ tat: number; cham: number }>(() => ({ tat: 0, cham: 0 }));
const NGHI_MS = 20_000;
const CHAM_MS = 180_000;
export const baoHong = (vi: 'loi' | 'cham' | 'han' = 'loi') =>
  useNghi.setState(vi === 'cham' ? { cham: Date.now() + CHAM_MS } : { tat: vi === 'loi' ? Date.now() + NGHI_MS : Infinity });

const veDuoc = () => typeof WebGL2RenderingContext !== 'undefined' && typeof DecompressionStream !== 'undefined' && !useMay.getState().mem;

/** Phần phòng học này vẽ bằng thư viện 3D hay bằng căn phòng gỗ cũ. `dong`: cảnh cử động liên tục. */
export function useCoBa(dong = false): boolean {
  const den = useNghi((s) => Math.max(s.tat, dong ? s.cham : 0));
  const chon = useStore((s) => s.data.settings.hieuUng);
  // chỉ xét lúc mở màn; đang xem mà hỏng thì chuyển, hết hạn nghỉ thì không đổi cả căn phòng giữa chừng
  const [dau] = useState(() => ({ duoc: veDuoc() && hieuUngCuaSettings({ hieuUng: chon }) !== 'off' && Date.now() >= den, den }));
  return dau.duoc && den === dau.den;
}

export const GIO: Record<Canh, Gio> = { dawn: 'sang', day: 'ngay', sunset: 'chieu', night: 'dem', rain: 'mua', snow: 'tuyet' };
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
    if (c.T.bo) return;
    // trình duyệt thu lại card hình (mở nhiều thẻ, máy vừa ngủ): bỏ bộ vẽ này, lần sau dựng bộ mới
    dang = null;
    baoHong();
    window.setTimeout(() => c.huy(), 1000);
  });
  return c;
};

const LOI_TEP = /dynamically imported module|Importing a module script|Loading chunk/i;
const cho = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
/** Mạng chập chờn thì thử lại vài lần rồi mới chịu thua. */
const dungBen = async (): Promise<ThuVien> => {
  for (let lan = 0; ; lan++)
    try {
      return await dung();
    } catch (e) {
      if (lan >= 2 || /webgl/i.test(String(e))) throw e;
      await cho(700 * (lan + 1));
    }
};

const KHOA_TAI = 'nhip-phong-tai-lai';
/** Trang mở từ trước khi có bản mới thì tệp cũ không còn trên máy chủ: tải lại trang một lần là có. */
const banMoi = async (): Promise<boolean> => {
  try {
    if (Date.now() - Number(sessionStorage.getItem(KHOA_TAI) ?? 0) < 600_000) return false;
    const html = await (await fetch('/index.html', { cache: 'no-store' })).text();
    const moi = /\/assets\/index-[^"]+\.js/.exec(html)?.[0];
    if (!moi || [...document.scripts].some((x) => x.src.endsWith(moi))) return false;
    sessionStorage.setItem(KHOA_TAI, String(Date.now()));
    return true;
  } catch {
    return false;
  }
};

/** Mượn bộ vẽ; gọi hàm trả về khi rời. `co` không chạy nữa nếu đã trả. `taiLai`: được phép tải lại trang khi app đã có bản mới. */
export function muon(co: (c: ThuVien) => void, taiLai?: () => void): () => void {
  let bo = false;
  soNguoi++;
  window.clearTimeout(hen);
  dang ??= dungBen();
  const p = dang;
  p.then(
    (c) => !bo && !c.T.bo && co(c),
    async (e) => {
      if (dang === p) dang = null;
      if (bo) return;
      if (taiLai && LOI_TEP.test(String(e)) && (await banMoi())) return taiLai();
      baoHong(/webgl/i.test(String(e)) ? 'han' : 'loi');
    },
  );
  return () => {
    if (bo) return;
    bo = true;
    if (--soNguoi) return;
    hen = window.setTimeout(() => {
      if (dang === p) dang = null;
      p.then((c) => !c.T.bo && c.huy(), () => undefined);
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
