import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  /** chỗ cần làm sáng; không tìm thấy sau vài giây thì chỉ hiện câu chỉ dẫn ở giữa màn hình */
  selector: string;
  text: string;
  /** câu thay thế khi không tìm thấy chỗ cần bấm (vd chưa có việc nào hôm nay) */
  missingText?: string;
  onClose: () => void;
}

type Box = { top: number; left: number; width: number; height: number };
const PAD = 6;

/**
 * Làm tối màn hình, chừa sáng đúng chỗ cần bấm và hiện câu chỉ dẫn cạnh đó.
 * Lớp tối không chặn bấm: người dùng bấm thẳng vào chỗ được chỉ, bấm bất kỳ đâu hoặc Esc là tắt.
 */
export function GuideSpotlight({ selector, text, missingText, onClose }: Props) {
  const [box, setBox] = useState<Box | null>(null);
  const [missing, setMissing] = useState(false);
  const bubble = useRef<HTMLDivElement>(null);
  const [bubbleH, setBubbleH] = useState(0);

  // tìm chỗ cần chỉ (trang vừa chuyển có thể chưa vẽ xong), rồi bám theo khi cuộn hay đổi cỡ
  useEffect(() => {
    let el: HTMLElement | null = null;
    let tries = 0;
    let scrolled = false;
    const tick = () => {
      if (!el || !el.isConnected) el = document.querySelector<HTMLElement>(selector);
      if (!el) {
        tries += 1;
        if (tries > 30) setMissing(true);
        return;
      }
      if (!scrolled) {
        scrolled = true;
        el.scrollIntoView?.({ block: 'center', inline: 'nearest' });
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      setMissing(false);
      setBox((b) =>
        b && Math.abs(b.top - r.top) < 1 && Math.abs(b.left - r.left) < 1 && b.width === r.width && b.height === r.height
          ? b
          : { top: r.top, left: r.left, width: r.width, height: r.height },
      );
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [selector]);

  useLayoutEffect(() => {
    if (bubble.current) setBubbleH(bubble.current.offsetHeight);
  }, [box, missing, text]);

  // bấm đâu cũng tắt (cú bấm vẫn tới chỗ được chỉ vì lớp tối không chặn), Esc cũng tắt
  useEffect(() => {
    const t = window.setTimeout(() => {
      document.addEventListener('pointerdown', onDown, true);
    }, 250);
    const onDown = (e: PointerEvent) => {
      if (bubble.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const W = Math.min(320, vw - 24);
  let bubbleStyle: React.CSSProperties;
  if (box && !missing) {
    const below = box.top + box.height + PAD + 12;
    const fitsBelow = below + bubbleH + 12 < vh;
    const top = fitsBelow ? below : Math.max(12, box.top - PAD - 12 - bubbleH);
    const left = Math.max(12, Math.min(vw - W - 12, box.left + box.width / 2 - W / 2));
    bubbleStyle = { top, left, width: W };
  } else {
    bubbleStyle = { top: Math.max(12, vh / 2 - bubbleH / 2), left: (vw - W) / 2, width: W };
  }

  return createPortal(
    <div className="gsp" aria-live="polite">
      {box && !missing ? (
        <div
          className="gsp-hole"
          style={{ top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 }}
        />
      ) : (
        <div className="gsp-dim" />
      )}
      <div ref={bubble} className="gsp-bubble" role="status" style={bubbleStyle}>
        <p>{missing && missingText ? missingText : text}</p>
        <button type="button" onClick={onClose}>
          Đã hiểu
        </button>
      </div>
    </div>,
    document.body,
  );
}
