import { useEffect, useRef, useState } from 'react';
import { HANG } from '../../lib/hang';
import { chuDau } from '../../lib/phong';
import './huy-hieu.css';

/** Huy hiệu tĩnh, nhẹ (khoảng 15 KB): dùng trong dòng chữ và danh sách. */
export const HuyHieu = ({ b, co }: { b: number; co: number }) => <img className="hg-hh" src={`/ranks/light/${HANG[b].anh}.webp`} width={co} height={co} alt="" aria-hidden="true" />;

/** Huy hiệu lớn chuyển động; chưa tải xong thì hiện ảnh tĩnh cùng chỗ. */
export function HuyHieuDong({ b }: { b: number }) {
  const khung = useRef<HTMLSpanElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [co, setCo] = useState(false);
  useEffect(() => {
    let bo = false;
    let huy: (() => void) | undefined;
    setCo(false);
    const c = cv.current;
    const gan = () =>
      void import('./nhipRanks').then(({ NhipRanks }) => {
        if (bo || !c || !khung.current) return;
        const h = NhipRanks.mount(c, b + 1, Math.round(khung.current.clientWidth * 0.98));
        huy = h.destroy;
        h.ready.then(() => !bo && setCo(true)).catch(() => undefined);
      });
    gan();
    // trình duyệt mất rồi có lại đồ họa thì vẽ lại từ đầu
    c?.addEventListener('contextrestored', gan);
    return () => {
      bo = true;
      c?.removeEventListener('contextrestored', gan);
      huy?.();
    };
  }, [b]);
  return (
    <span ref={khung} className={'hg-dong' + (co ? ' co' : '')} aria-hidden="true">
      <img src={`/ranks/${b === 7 ? 'light' : 'previous'}/${HANG[b].anh}.webp`} alt="" />
      <canvas ref={cv} />
    </span>
  );
}

export const Sao = ({ n }: { n: number }) => (
  <span className="hg-sao" role="img" aria-label={`${n} trên 3 sao`}>
    {[1, 2, 3].map((i) => (
      <svg key={i} viewBox="0 0 24 24" className={i <= n ? 'on' : undefined} aria-hidden="true">
        <path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4-5.8-3-5.8 3 1.1-6.4L2.6 9.4l6.5-.9z" />
      </svg>
    ))}
  </span>
);

/** Ảnh Google (hoặc chữ cái tên khi không có ảnh, ảnh không tải được) trong khung của hạng; `b` null (ẩn hạng) thì không có khung. */
export function HuyHieuTen({ ten, b, lon, anh }: { ten: string; b: number | null; lon?: boolean; anh?: string }) {
  const [hong, setHong] = useState('');
  return (
    <span className={'hg-ten' + (lon ? ' lon' : '')} aria-hidden="true">
      <s>{anh && anh !== hong ? <img src={anh.replace(/=s\d+(-c)?$/, '=s256-c')} alt="" referrerPolicy="no-referrer" onError={() => setHong(anh)} /> : chuDau(ten)}</s>
      {b !== null && HANG[b] && <img src={`/ranks/avatars/${HANG[b].anh}.webp`} alt="" />}
    </span>
  );
}
