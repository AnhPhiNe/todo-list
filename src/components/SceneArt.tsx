import { useEffect, useState } from 'react';
import type { Canh } from '../lib/canh';

const giamChuyenDong = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Thời gian tranh cũ mờ đi khi đổi cảnh (khớp @keyframes saOut trong styles/canh.css). */
const FADE_MS = 700;

function Pic({ canh, hieu }: { canh: Canh; hieu?: 'in' | 'out' }) {
  return (
    <img
      className={'sa-pic' + (hieu ? ` sa-${hieu}` : '')}
      src={`/ho/${canh}.webp`}
      srcSet={`/ho/${canh}-900.webp 900w, /ho/${canh}.webp 1600w`}
      sizes="(max-width: 900px) 140vh, 100vw"
      alt=""
      decoding="async"
      draggable={false}
    />
  );
}

/**
 * Nền của trang Trợ lý: cùng tranh hồ với các trang khác, bản tĩnh (hồ động ở components/ho); chỉ tải một cỡ theo độ rộng màn,
 * và lớp phủ .sa-shade: tranh rõ ở trên, dịu dần xuống vùng nội dung. Màn mở đầu của Trợ lý (html[data-tro-mo]) để tranh sáng hẳn.
 * Đổi cảnh thì tranh mới hiện dần đè lên tranh cũ; bật giảm chuyển động thì đổi ngay, không hiệu ứng.
 */
export function SceneArt({ canh }: { canh: Canh }) {
  const [st, setSt] = useState<{ cur: Canh; prev: Canh | null }>({ cur: canh, prev: null });
  if (st.cur !== canh) setSt({ cur: canh, prev: giamChuyenDong() ? null : st.cur });

  useEffect(() => {
    if (!st.prev) return;
    const id = setTimeout(() => setSt((s) => ({ ...s, prev: null })), FADE_MS);
    return () => clearTimeout(id);
  }, [st.prev, st.cur]);

  const doi = st.prev !== null && st.prev !== canh;
  return (
    <div className="sa" data-canh={canh} aria-hidden="true">
      {doi && <Pic key={`o-${st.prev}`} canh={st.prev!} hieu="out" />}
      <Pic key={canh} canh={canh} hieu={doi ? 'in' : undefined} />
      <div className="sa-shade" />
    </div>
  );
}
