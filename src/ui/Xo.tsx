import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export const itChuyenDong = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EM = 'cubic-bezier(.22,.9,.28,1)';

/** Phần xổ xuống: mở thì trượt ra, đóng thì trượt vào rồi mới gỡ khỏi trang. Bấm giữa chừng thì chạy tiếp từ chỗ đang dừng. */
export function Xo({ open, children }: { open: boolean; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [giu, setGiu] = useState(open);
  const truoc = useRef(open);
  const caoDo = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (truoc.current === open) return;
    truoc.current = open;
    const e = el.current;
    if (!e || typeof e.animate !== 'function' || itChuyenDong()) {
      setGiu(open);
      return;
    }
    const day = e.scrollHeight;
    const tu = caoDo.current ?? (open ? 0 : day);
    caoDo.current = null;
    setGiu(true);
    e.style.overflowY = 'clip';
    const a = e.animate(
      [
        { height: `${tu}px`, opacity: day ? tu / day : 0 },
        { height: `${open ? day : 0}px`, opacity: open ? 1 : 0 },
      ],
      { duration: 240, easing: EM, fill: 'forwards' },
    );
    a.onfinish = () => {
      a.onfinish = null;
      if (open) {
        a.cancel();
        e.style.overflowY = '';
      } else setGiu(false);
    };
    return () => {
      if (!a.onfinish) return;
      a.onfinish = null;
      caoDo.current = e.getBoundingClientRect().height;
      a.cancel();
      e.style.overflowY = '';
    };
  }, [open]);

  if (!open && !giu) return null;
  return (
    <div ref={el} inert={!open}>
      {children}
    </div>
  );
}
