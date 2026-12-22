import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

/** Tên việc. Trên điện thoại gọn một dòng, dài quá thì có dấu … và chạm vào tên để xem đủ; máy tính hiện đủ. */
export function TenViec({ ten }: { ten: string }) {
  const ref = useRef<HTMLElement>(null);
  const [cat, setCat] = useState(false);
  const [mo, setMo] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || mo) return;
    const do_ = () => setCat(el.scrollWidth > el.clientWidth + 1);
    do_();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(do_);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ten, mo]);
  const doi = () => setMo((x) => !x);
  return (
    <b
      ref={ref}
      className={'ten-viec' + (mo ? ' du' : '')}
      {...(cat && {
        role: 'button',
        tabIndex: 0,
        'aria-expanded': mo,
        onClick: doi,
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          doi();
        },
      })}
    >
      {ten}
    </b>
  );
}
