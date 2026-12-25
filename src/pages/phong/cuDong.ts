import { useEffect, useMemo, useRef, useState } from 'react';
import { dangHoc, type ThanhVien } from '../../lib/phong';
import { khiVao } from './moCua';

/** Chỉ vài bạn ngồi gần chào thôi, cả phòng cùng vẫy thì rối. */
const CHAO_TOI_DA = 3;
const CHAO_MS = 1900;
const MUNG_MS = 2300;
const KHONG: ReadonlySet<string> = new Set();

/** Ai vừa học hết phiên (không tính người thôi học giữa chừng). `cu`: người đang học ở lần nhìn trước, kèm giờ hết phiên. */
export const vuaXong = (cu: ReadonlyMap<string, number | null>, members: readonly ThanhVien[], now: number): string[] =>
  members.filter((m) => {
    const het = cu.get(m.id);
    return !m.me && het != null && !dangHoc(m, now) && now >= het - 3000;
  }).map((m) => m.id);

/** Cử động theo chuyện vừa xảy ra trong phòng: chào người mới vào, mừng người vừa xong phiên. */
export function useCuDong(members: readonly ThanhVien[], now: number, hopKet: boolean): { vay: ReadonlySet<string>; mung: readonly string[] | null } {
  const [chao, setChao] = useState(KHONG);
  const [xong, setXong] = useState(KHONG);
  const [mung, setMung] = useState<readonly string[] | null>(null);
  const moi = useRef(members);
  moi.current = members;

  useEffect(() => {
    let hen = 0;
    const bo = khiVao(() => {
      hen = window.setTimeout(() => {
        const ds = moi.current.filter((m) => !m.me).slice(0, CHAO_TOI_DA);
        if (!ds.length) return;
        setChao(new Set(ds.map((m) => m.id)));
        hen = window.setTimeout(() => setChao(KHONG), CHAO_MS);
      }, 350);
    });
    return () => {
      bo();
      window.clearTimeout(hen);
    };
  }, []);

  const cu = useRef<ReadonlyMap<string, number | null>>(new Map());
  useEffect(() => {
    const ds = vuaXong(cu.current, members, now);
    cu.current = new Map(members.filter((m) => dangHoc(m, now)).map((m) => [m.id, m.het]));
    if (!ds.length) return;
    setXong(new Set(ds));
    setMung(ds);
  }, [members, now]);
  useEffect(() => {
    if (!xong.size) return;
    const hen = window.setTimeout(() => setXong(KHONG), MUNG_MS);
    return () => window.clearTimeout(hen);
  }, [xong]);

  // mình: hộp kết quả che hết cảnh, nên đợi đóng hộp rồi mới nhảy
  const ketCu = useRef(hopKet);
  useEffect(() => {
    const vua = ketCu.current && !hopKet;
    ketCu.current = hopKet;
    const toi = moi.current.find((m) => m.me);
    if (vua && toi) setMung([toi.id]);
  }, [hopKet]);

  const vay = useMemo(() => new Set([...chao, ...xong]), [chao, xong]);
  return { vay, mung };
}
