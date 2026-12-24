import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';

/** Tên trên đầu bảng, chạm là sửa ngay tại chỗ: Enter hoặc chạm ra ngoài là lưu, Esc là thôi. */
export function TenSua({ ten, onLuu }: { ten: string; onLuu: (ten: string) => void }) {
  const [sua, setSua] = useState<string | null>(null);
  const o = useRef<HTMLTextAreaElement>(null);
  const mo = sua !== null;
  useEffect(() => {
    const el = o.current;
    if (!mo || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [mo]);
  // Esc chỉ bỏ sửa tên, không đóng cả bảng: nghe ở window, trước bộ nghe Esc của bảng
  useEffect(() => {
    if (!mo) return;
    const thoi = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setSua(null);
    };
    window.addEventListener('keydown', thoi, true);
    return () => window.removeEventListener('keydown', thoi, true);
  }, [mo]);
  // ô cao theo số dòng của tên
  useEffect(() => {
    const el = o.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [sua]);
  if (sua === null)
    return (
      <button type="button" className="ten-sua" title="Đổi tên" aria-label={`${ten}, chạm để đổi tên`} onClick={() => setSua(ten)}>
        <span>{ten}</span>
        <Icon name="pen" />
      </button>
    );
  const luu = () => {
    const moi = sua.replace(/\s+/g, ' ').trim();
    setSua(null);
    if (moi && moi !== ten) onLuu(moi);
  };
  return (
    <textarea
      ref={o}
      className="ten-sua-o"
      rows={1}
      value={sua}
      aria-label="Tên việc"
      enterKeyHint="done"
      maxLength={200}
      onChange={(e) => setSua(e.target.value)}
      onBlur={luu}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          luu();
        }
      }}
    />
  );
}
