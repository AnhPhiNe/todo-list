import { useEffect, useState } from 'react';
import { duongTranh, type Canh } from '../lib/canh';

const giamChuyenDong = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Thời gian tranh cũ mờ đi khi đổi cảnh (khớp @keyframes saOut trong styles/canh.css). */
const FADE_MS = 700;

function Pic({ canh, hieu }: { canh: Canh; hieu?: 'in' | 'out' }) {
  return (
    <img
      className={'sa-pic' + (hieu ? ` sa-${hieu}` : '')}
      src={duongTranh(canh, 1600)}
      srcSet={`${duongTranh(canh, 900)} 900w, ${duongTranh(canh, 1600)} 1600w`}
      sizes="100vw"
      alt=""
      decoding="async"
      draggable={false}
    />
  );
}

/**
 * Nền cho mọi trang trừ Hôm nay: tranh của cảnh đang dùng (chỉ tải một tranh, 900 hoặc 1600 theo độ rộng màn)
 * và lớp phủ .sa-shade: tranh rõ ở trên, dịu dần xuống vùng nội dung.
 * Đổi cảnh thì tranh mới hiện dần đè lên tranh cũ; bật giảm chuyển động thì đổi ngay, không hiệu ứng.
 * `variant`: 'today' là bố cục Hôm nay (chữ ở bên trái trên lớp phủ ngang, tranh ghim phải), 'chao' là màn Chào lần đầu (tranh phủ kín, neo đáy).
 */
export function SceneArt({ canh, variant }: { canh: Canh; variant?: 'today' | 'chao' }) {
  const [st, setSt] = useState<{ cur: Canh; prev: Canh | null }>({ cur: canh, prev: null });
  if (st.cur !== canh) setSt({ cur: canh, prev: giamChuyenDong() ? null : st.cur });

  useEffect(() => {
    if (!st.prev) return;
    const id = setTimeout(() => setSt((s) => ({ ...s, prev: null })), FADE_MS);
    return () => clearTimeout(id);
  }, [st.prev, st.cur]);

  const doi = st.prev !== null && st.prev !== canh;
  return (
    <div className="sa" data-canh={canh} data-v={variant} aria-hidden="true">
      {doi && <Pic key={`o-${st.prev}`} canh={st.prev!} hieu="out" />}
      <Pic key={canh} canh={canh} hieu={doi ? 'in' : undefined} />
      <div className="sa-shade" />
    </div>
  );
}
