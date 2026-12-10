import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/** Menu kính tối cổng Portal neo theo nút kích hoạt: không bị cắt bởi overflow của modal, tự lật lên trên nếu sát đáy, Esc chỉ đóng menu. */
export function PortalMenu({
  open,
  anchorRef,
  onClose,
  label,
  minWidth = 232,
  offsetLeft = 32,
  children,
}: {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  label: string;
  minWidth?: number;
  offsetLeft?: number;
  children: ReactNode;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number }>({ left: 8, top: 8, width: minWidth });

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return;
    const update = () => {
      const el = anchorRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      const width = Math.min(Math.max(minWidth, Math.min(272, r.width - offsetLeft)), vw - 16);
      const rawLeft = r.left + (vw <= 460 ? 8 : offsetLeft);
      const left = Math.max(8, Math.min(rawLeft, vw - width - 8));
      const estH = Math.min(310, menuRef.current?.offsetHeight || 240);
      const below = vh - r.bottom;
      const top = below < estH + 10 && r.top > estH + 10 ? Math.max(8, r.top - estH - 6) : Math.max(8, r.bottom + 4);
      setPos({ left, top, width });
    };
    update();
    const raf = requestAnimationFrame(update);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, anchorRef, minWidth, offsetLeft]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (target && (anchorRef.current?.contains(target) || menuRef.current?.contains(target))) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
      anchorRef.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, anchorRef, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      ref={menuRef}
      className="te-pop-menu"
      data-dialog-portal="true"
      role="menu"
      aria-label={label}
      style={{ left: pos.left, top: pos.top, width: pos.width }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
}
