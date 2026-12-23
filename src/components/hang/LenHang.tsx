import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HANG } from '../../lib/hang';
import { nhoHang } from '../../store/focus';
import { useDialogFocus } from '../useDialogFocus';
import { canhLenHang } from './canhLenHang';
import { TheKhoe } from './TheKhoe';
import './hang.css';

/** Cảnh Lên hạng phủ kín màn. Bấm bất kỳ đâu để bỏ qua phần chuyển động. */
export default function LenHang({ b, onXong }: { b: number; onXong: () => void }) {
  const [ra, setRa] = useState(false);
  const [khoe, setKhoe] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const nut = useRef<HTMLButtonElement>(null);
  const canh = useRef<ReturnType<typeof canhLenHang> | null>(null);
  const ref = useDialogFocus(true, onXong);

  useEffect(() => {
    // nhớ ngay khi bắt đầu chiếu: tắt máy giữa chừng cũng không chiếu lại
    nhoHang(b);
    const c = cv.current;
    if (!c) return;
    const W = c.clientWidth;
    const H = c.clientHeight;
    const o = { x: W / 2, y: H * 0.7, u: H * 0.16, h: [W * 0.12, W * 0.88, H * 0.55, H * 0.8] as [number, number, number, number], tam: 0.34 };
    const chay = canhLenHang(c, o, b, () => setRa(true));
    canh.current = chay;
    return () => chay.huy();
  }, [b]);
  useEffect(() => {
    if (ra) nut.current?.focus({ preventScroll: true });
  }, [ra]);

  return createPortal(
    <div ref={ref} className={'hg-len' + (ra ? ' ra' : '')} role="dialog" aria-modal="true" aria-label={`Lên hạng ${HANG[b].ten}`} tabIndex={-1} onClick={() => !ra && canh.current?.boQua()}>
      <div className="hg-lop" hidden={khoe}>
        <canvas ref={cv} aria-hidden="true" />
      </div>
      {khoe ? (
        <TheKhoe b={b} onDong={onXong} />
      ) : (
        <section inert={!ra}>
          <p className="hg-mung">Chúc mừng bạn lên hạng</p>
          <h2>{HANG[b].ten}</h2>
          <p>Bạn đã tập trung hơn {HANG[b].gio.toLocaleString('vi')} giờ cùng Nhịp.</p>
          <div className="hg-nut">
            <button ref={nut} type="button" className="u-btn u-btn--primary" onClick={onXong}>
              Tiếp tục
            </button>
            <button type="button" className="u-btn u-btn--quiet" onClick={() => setKhoe(true)}>
              Khoe với bạn bè
            </button>
          </div>
        </section>
      )}
    </div>,
    document.body,
  );
}
