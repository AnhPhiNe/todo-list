import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { oTranh } from '../../lib/ho';
import { prefetchRoute } from '../../lib/routeChunks';
import { useSoBanHoc } from '../../store/useSoBanHoc';

/** Căn nhà bên hồ là phòng học: nhãn nằm ngay chân nhà, ở mọi cỡ màn; điện thoại thì nép mép phải cho khỏi chạm thuyền. */
export function NhaPhong() {
  const { mo, n, phong } = useSoBanHoc();
  const [co, setCo] = useState(() => [window.innerWidth, window.innerHeight] as const);
  useEffect(() => {
    const on = () => setCo([window.innerWidth, window.innerHeight]);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  if (!mo) return null;
  const [W, H] = co;
  const t = oTranh(W, H);
  return createPortal(
    <Link to="/phong" className="nha-phong" style={W <= 900 ? { left: W - 8, top: t.y + t.h * 0.675 } : { left: Math.min(t.x + t.w * 0.858, W - 84), top: t.y + t.h * 0.677 }} onPointerEnter={() => prefetchRoute('/phong')} onFocus={() => prefetchRoute('/phong')}>
      Học cùng bạn ›{phong && <span>{n ? `${n} bạn đang học` : 'chưa ai học'}</span>}
    </Link>,
    document.body,
  );
}
