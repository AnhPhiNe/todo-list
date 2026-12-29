import { Sheet } from '../ui';
import { Icon } from './Icon';
import { CANH_LIST, ghiCanh, type Canh, type CanhChon, type HieuUng } from '../lib/canh';
import { chonTay, useHieuUng, useMay } from '../lib/mayYeu';
import { useStore } from '../store/store';
import './scene-panel.css';

const MUC: { key: HieuUng; ten: string; toast: string }[] = [
  { key: 'full', ten: 'Đầy đủ', toast: 'Hồ chuyển động đầy đủ' },
  { key: 'light', ten: 'Nhẹ', toast: 'Hồ chuyển động nhẹ' },
  { key: 'off', ten: 'Đứng yên', toast: 'Hồ đứng yên' },
];

/** Trình duyệt điện thoại không có mục tăng tốc đồ họa để bật, nên đừng chỉ người dùng đi tìm. */
const dienThoai = () => /android|iphone|ipad|mobile/i.test(navigator.userAgent) || (/mac/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Nút Cảnh ở đầu trang điện thoại. */
export function NutCanh({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="m-head-btn" aria-haspopup="dialog" aria-label="Đổi cảnh" onClick={onClick}>
      <Icon name="canh" size={23} />
    </button>
  );
}

/** Bảng chọn cảnh: sáu cảnh có ảnh nhỏ, và "Tự động theo giờ". Chọn xong đóng ngay. Điện thoại có thêm nút Ngắm cảnh (`onNgam`). */
export function ScenePanel({ open, onClose, current, chosen, onNgam }: { open: boolean; onClose: () => void; current: Canh; chosen: CanhChon; onNgam?: () => void }) {
  const change = useStore((s) => s.change);
  const muc = useHieuUng();
  const bac = useMay((s) => s.bac);
  const mem = useMay((s) => s.mem);
  const doiMuc = (m: (typeof MUC)[number]) => {
    if (m.key === muc) return;
    chonTay(m.key);
    change(m.toast, (d) => ({ ...d, settings: { ...d.settings, hieuUng: m.key } }));
  };
  const pick = (v: CanhChon) => {
    if (v !== chosen) {
      change(v === 'auto' ? 'Cảnh nền theo giờ' : `Đổi cảnh: ${CANH_LIST.find((c) => c.key === v)?.ten ?? ''}`, (d) => ({ ...d, settings: { ...d.settings, ...ghiCanh(v) } }));
      // cả màn hình vừa đổi là đủ thấy; thông báo sẽ che hàng nút đầu trang. Ctrl+Z vẫn hoàn tác được
      useStore.getState().dismissToast();
    }
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Cảnh bên hồ">
      <p className="sp-p">Đổi ánh sáng và thời tiết, giữ nguyên giờ và công việc hôm nay.</p>
      <div className="hn-scenes" role="group" aria-label="Chọn cảnh">
        {CANH_LIST.map((c) => (
          <button key={c.key} type="button" className="hn-scene" aria-pressed={chosen === c.key} onClick={() => pick(c.key)}>
            <img src={`/ho/${c.key}-900.webp`} alt="" loading="lazy" width={96} height={60} />
            <span>{c.ten}</span>
            {chosen === c.key && <Icon name="check" />}
          </button>
        ))}
        <button type="button" className="hn-scene hn-auto" aria-label="Tự động theo giờ" title="Tự động theo giờ" aria-pressed={chosen === 'auto'} onClick={() => pick('auto')}>
          <i>
            <Icon name="clock" />
          </i>
          <span>Theo giờ</span>
          {chosen === 'auto' && <Icon name="check" />}
        </button>
      </div>
      <p className="sp-p sp-s">Đang hiện: {CANH_LIST.find((c) => c.key === current)?.ten}.</p>
      <div className="sp-muc" role="group" aria-label="Chuyển động của hồ">
        <b>Chuyển động của hồ</b>
        <div>
          {MUC.map((m) => (
            <button key={m.key} type="button" aria-pressed={muc === m.key} onClick={() => doiMuc(m)}>
              {m.ten}
            </button>
          ))}
        </div>
        {bac > 0 ? <small>Máy đang chậm nên Nhịp đã tự giảm. Chọn mức khác nếu bạn muốn.</small> : mem && muc !== 'off' && !dienThoai() && <small>Trình duyệt đang tắt tăng tốc đồ họa nên hồ chạy nhẹ hơn. Bật mục đó trong cài đặt trình duyệt thì hồ mượt hơn.</small>}
      </div>
      {onNgam && (
        <button
          type="button"
          className="sp-ngam"
          onClick={() => {
            onClose();
            onNgam();
          }}
        >
          <Icon name="eye" />
          <span>
            <b>Ngắm cảnh</b>
            <small>Ẩn hết chữ, chạm để hiện lại</small>
          </span>
        </button>
      )}
    </Sheet>
  );
}
