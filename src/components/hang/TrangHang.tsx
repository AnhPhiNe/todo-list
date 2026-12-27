import { useState } from 'react';
import { createPortal } from 'react-dom';
import { HANG, docGio, hangBat, hangCua } from '../../lib/hang';
import { batHang } from '../../store/focus';
import { useStore } from '../../store/store';
import { IconButton } from '../../ui/IconButton';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { useBackDong } from '../../mobile/BottomSheet';
import { useDialogFocus } from '../useDialogFocus';
import { HuyHieu, HuyHieuDong, Sao } from './HuyHieu';
import LenHang from './LenHang';
import { TheKhoe } from './TheKhoe';
import { NenHang } from './NenHang';
import './hang.css';

/** Trang Hạng: huy hiệu đang có, còn bao lâu tới sao và hạng kế, và cả 8 hạng để xem. */
export default function TrangHang({ onDong }: { onDong: () => void }) {
  const data = useStore((s) => s.data);
  const toi = hangCua(data);
  const bat = hangBat(data);
  const [xem, setXem] = useState<number | null>(null);
  // có hạng chưa xem cảnh thì chiếu trước rồi mới vào trang
  const [canh, setCanh] = useState<number | null>(bat && toi.moi ? toi.b : null);
  const [khoe, setKhoe] = useState(false);
  const ref = useDialogFocus(canh === null, onDong);
  useBackDong(useMedia(MOBILE_Q), onDong);

  if (canh !== null) return <LenHang b={canh} onXong={() => setCanh(null)} />;
  const i = xem ?? toi.b;
  const h = HANG[i];
  const nay = i === toi.b;
  const thieu = h.gio * 60 - toi.phut;

  return createPortal(
    <div
      className="hg-man"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onDong();
      }}
    >
      <div ref={ref} className={khoe ? 'hg-hop-khoe' : 'hg-hop'} role="dialog" aria-modal="true" aria-label={khoe ? 'Khoe với bạn bè' : 'Hạng của bạn'} tabIndex={-1}>
        {khoe ? (
          <TheKhoe b={toi.b} onDong={() => setKhoe(false)} />
        ) : !bat ? (
          <div className="hg-tat">
            <h2>Đã ẩn hạng</h2>
            <p>Bạn đã tập trung {docGio(toi.phut)} cùng Nhịp. Bật lại lúc nào cũng được trong Cài đặt, mục Cá nhân.</p>
            <div className="hg-nut">
              <button type="button" className="u-btn u-btn--primary" onClick={onDong}>
                Đóng
              </button>
              <button type="button" className="u-btn u-btn--quiet" onClick={() => batHang(true)}>
                Hiện lại
              </button>
            </div>
          </div>
        ) : (
          <>
            <NenHang key={i} b={i} />
            <IconButton icon="x" aria-label="Đóng" className="hg-x" onClick={onDong} />
            <div className="hg-chinh" aria-live="polite">
              <HuyHieuDong b={i} />
              <h2>{h.ten}</h2>
              <p className="hg-bac">
                {nay ? (
                  <>
                    Hạng của bạn <Sao n={toi.sao} />
                  </>
                ) : i > toi.b ? (
                  `Cần ${h.gio.toLocaleString('vi')} giờ, còn ${docGio(thieu)} nữa`
                ) : i ? (
                  `Bạn đã đạt sau ${h.gio.toLocaleString('vi')} giờ`
                ) : (
                  'Khởi đầu của mọi người'
                )}
              </p>
              {nay && (
                <div className="hg-toi">
                  <div className="hg-vach">
                    <i style={{ width: `${toi.f * 100}%` }} />
                  </div>
                  <p>
                    {toi.toiSao ? `Còn ${docGio(toi.toiSao)} tới ${toi.sao + 1} sao` : toi.toiHang ? `Còn ${docGio(toi.toiHang)} nữa lên ${HANG[toi.b + 1].ten}` : 'Bạn đã đi hết 8 hạng.'}
                    {toi.toiSao > 0 && toi.toiHang > 0 && <span className="xa">, {docGio(toi.toiHang)} tới {HANG[toi.b + 1].ten}</span>}
                  </p>
                  <p className="luat">Phiên từ 10 phút mới tính, tối đa 10 giờ mỗi ngày.</p>
                </div>
              )}
            </div>
            <div className="hg-duong" role="group" aria-label="Xem 8 hạng">
              {HANG.map((x, j) => (
                <button key={x.ten} type="button" aria-pressed={j === i} className={j > toi.b ? 'chua' : undefined} onClick={() => setXem(j)}>
                  <HuyHieu b={j} co={104} />
                  <b>{x.ten}</b>
                  <small>{x.gio.toLocaleString('vi')} giờ</small>
                </button>
              ))}
            </div>
            <div className="hg-day">
              <button type="button" className="u-btn u-btn--text hg-an" onClick={() => batHang(false)}>
                Ẩn hạng
              </button>
              {i > 0 && i <= toi.b && (
                <button type="button" className="u-btn u-btn--primary" onClick={() => (nay ? setKhoe(true) : setCanh(i))}>
                  {nay ? 'Khoe với bạn bè' : 'Xem lại cảnh lên hạng'}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
