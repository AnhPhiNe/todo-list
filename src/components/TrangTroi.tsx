import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { kieuTroi } from '../lib/chuyenTrang';
import { giam } from '../ui/truot';

const EM = 'cubic-bezier(.16,.84,.3,1)';

/** Tách đầu trang và thân trang để đầu trang tới trước một chút. Trang nào không tách được thì trôi cả khối. */
function tach(goc: HTMLElement): { dau: HTMLElement[]; than: HTMLElement[] } {
  let el = goc;
  while (el.children.length === 1 && el.firstElementChild instanceof HTMLElement && el.firstElementChild.tagName !== 'H1') el = el.firstElementChild;
  const con = [...el.children].filter((e): e is HTMLElement => e instanceof HTMLElement);
  const i = con.findIndex((e) => e.tagName === 'H1' || e.querySelector('h1'));
  if (i < 0 || con.length < 2 || con.length > 12) return { dau: [], than: [goc] };
  return { dau: con.slice(0, i + 1), than: con.slice(i + 1) };
}

/** Khung chứa trang: trang mới trôi vào theo hướng vịt bơi. Trang cũ trôi ra trước khi đổi, xem useGiuTrang. */
export function TrangTroi({ path, mobile = false, className, children }: { path: string; mobile?: boolean; className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const cu = useRef(path);
  useLayoutEffect(() => {
    const tu = cu.current;
    cu.current = path;
    const moi = ref.current;
    if (tu === path || path.startsWith('/phong') || !moi || typeof moi.animate !== 'function') return;
    if (giam() || tu.startsWith('/phong') || tu === '/chao') {
      moi.animate({ opacity: [0, 1] }, { duration: 140 });
      return;
    }
    const { vao } = kieuTroi(tu, path, mobile);
    // chỉ khung đầu (offset 0), không ghi khung cuối: trôi về đúng độ mờ và vị trí sẵn có của từng khối.
    // Không hỏi getComputedStyle ở đây: trình duyệt sẽ phải tính cả trang ngay trong lúc dựng
    const { dau, than } = tach(moi);
    for (const e of dau) e.animate([{ offset: 0, opacity: 0, transform: vao(0.8) }], { duration: mobile ? 180 : 300, easing: EM });
    for (const e of than) e.animate([{ offset: 0, opacity: 0, transform: vao(1.25) }], { duration: mobile ? 200 : 340, delay: mobile ? 0 : 35, easing: EM, fill: 'backwards' });
  }, [path, mobile]);
  return (
    <div key={path} ref={ref} className={className} data-trang-troi="">
      {children}
    </div>
  );
}
