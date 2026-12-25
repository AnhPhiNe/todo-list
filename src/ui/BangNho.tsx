import { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/Icon';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
import { TanDi } from './tanDi';
import { Sheet } from './Sheet';

interface BangNhoProps {
  open: boolean;
  onOpen: (open: boolean) => void;
  title: string;
  /** nút mở: được gắn thêm onClick, aria-expanded và aria-haspopup */
  nut: ReactElement;
  children: ReactNode;
  /** bề rộng trên máy tính (px) */
  rong?: number;
  className?: string;
  /** mép bảng canh theo mép nào của nút */
  canh?: 'giua' | 'trai' | 'phai';
}

const LE = 12;

/**
 * Bảng nhỏ gắn vào một nút. Máy tính: nổi cạnh nút, không đẩy bố cục nên nút đứng yên; đóng khi bấm lại nút, bấm ra ngoài hoặc Esc.
 * Tự chọn mở lên hay xuống theo chỗ trống và không lọt ra ngoài màn. Điện thoại: bảng trượt từ đáy (Sheet).
 */
export function BangNho({ open, onOpen, title, nut, children, rong = 360, className, canh = 'giua' }: BangNhoProps) {
  const mobile = useMedia(MOBILE_Q);
  const goc = useRef<HTMLDivElement>(null);
  const bang = useRef<HTMLDivElement>(null);
  const id = useId();
  const [cho, setCho] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const noi = open && !mobile;
  const dong = useRef(onOpen);
  dong.current = onOpen;

  useLayoutEffect(() => {
    if (!noi) return setCho(null);
    const dat = () => {
      const r = goc.current?.getBoundingClientRect();
      if (!r) return;
      const cao = bang.current?.scrollHeight ?? 0;
      const duoi = innerHeight - r.bottom - LE - 6;
      const tren = r.top - LE - 6;
      const xuong = duoi >= cao || duoi >= tren;
      const w = Math.min(rong, innerWidth - 2 * LE);
      setCho({
        left: Math.max(LE, Math.min(innerWidth - w - LE, canh === 'trai' ? r.left : canh === 'phai' ? r.right - w : r.left + r.width / 2 - w / 2)),
        ...(xuong ? { top: r.bottom + 6 } : { bottom: innerHeight - r.top + 6 }),
        maxHeight: Math.max(120, xuong ? duoi : tren),
      });
    };
    dat();
    // vào bảng để phím Tab đi tiếp trong bảng; bảng nào có ô nhập thì trang tự đưa con trỏ vào ô
    bang.current?.focus({ preventScroll: true });
    addEventListener('resize', dat);
    // trang cuộn thì bảng đi theo nút (cuộn bên trong bảng thì bỏ qua)
    const cuon = (e: Event) => {
      if (!(e.target instanceof Node && bang.current?.contains(e.target))) dat();
    };
    document.addEventListener('scroll', cuon, true);
    return () => {
      removeEventListener('resize', dat);
      document.removeEventListener('scroll', cuon, true);
    };
  }, [noi, rong, canh]);

  useEffect(() => {
    if (!noi) return;
    const ngoai = (e: PointerEvent) => {
      if (e.target instanceof Node && !goc.current?.contains(e.target) && !bang.current?.contains(e.target)) dong.current(false);
    };
    const phim = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      dong.current(false);
      goc.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    };
    document.addEventListener('pointerdown', ngoai);
    document.addEventListener('keydown', phim, true);
    return () => {
      document.removeEventListener('pointerdown', ngoai);
      document.removeEventListener('keydown', phim, true);
    };
  }, [noi]);

  return (
    <div className="u-bang-goc" ref={goc}>
      {cloneElement(nut as ReactElement<ButtonHTMLAttributes<HTMLButtonElement>>, { onClick: () => onOpen(!open), 'aria-expanded': open, 'aria-haspopup': 'dialog', 'aria-controls': noi ? id : undefined })}
      {/* gắn vào body: khung có backdrop-filter sẽ nhốt phần tử fixed */}
      {noi && createPortal(
        <div
          ref={bang}
          tabIndex={-1}
          id={id}
          role="dialog"
          aria-label={title}
          className={'u-bang' + (cho?.bottom !== undefined ? ' len' : '') + (className ? ' ' + className : '')}
          style={{ width: `min(${rong}px, calc(100vw - ${2 * LE}px))`, ...(cho ?? { opacity: 0 }) }}
        >
          {children}
          <TanDi />
        </div>,
        document.body,
      )}
      {mobile && (
        <Sheet open={open} onClose={() => onOpen(false)} title={title} className={className}>
          {children}
        </Sheet>
      )}
    </div>
  );
}

/** Danh sách chọn một trong bảng nhỏ: chấm màu, tên, số đếm và dấu tích ở dòng đang chọn. */
export function BangChon({ items, value, onPick }: { items: readonly { id: string; name: string; color?: string; so?: number }[]; value: string; onPick: (id: string) => void }) {
  return (
    <div className="u-bang-chon">
      {items.map((l) => (
        <button key={l.id} type="button" aria-pressed={value === l.id} onClick={() => onPick(l.id)}>
          <i style={{ background: l.color ?? 'transparent' }} aria-hidden="true" />
          <span>{l.name}</span>
          {l.so !== undefined && <small>{l.so}</small>}
          <Icon name="check" />
        </button>
      ))}
    </div>
  );
}
