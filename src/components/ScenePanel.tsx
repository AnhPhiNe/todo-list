import { Sheet } from '../ui';
import { Icon } from './Icon';
import { CANH_LIST, duongTranh, type Canh, type CanhChon } from '../lib/canh';
import { useStore } from '../store/store';
import './scene-panel.css';

/** Bảng chọn cảnh: 5 cảnh có ảnh nhỏ, và "Tự động theo giờ". Chọn xong đóng ngay. */
export function ScenePanel({ open, onClose, current, chosen }: { open: boolean; onClose: () => void; current: Canh; chosen: CanhChon }) {
  const change = useStore((s) => s.change);
  const pick = (v: CanhChon) => {
    if (v !== chosen) change(v === 'auto' ? 'Cảnh nền theo giờ' : `Đổi cảnh: ${CANH_LIST.find((c) => c.key === v)?.ten ?? ''}`, (d) => ({ ...d, settings: { ...d.settings, canh: v } }));
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Cảnh bên hồ">
      <p className="sp-p">Đổi ánh sáng và thời tiết, giữ nguyên giờ và công việc hôm nay.</p>
      <div className="hn-scenes" role="group" aria-label="Chọn cảnh">
        {CANH_LIST.map((c) => (
          <button key={c.key} type="button" className="hn-scene" aria-pressed={chosen === c.key} onClick={() => pick(c.key)}>
            <img src={duongTranh(c.key, 900)} alt="" loading="lazy" width={96} height={60} />
            <span>{c.ten}</span>
            {chosen === c.key && <Icon name="check" />}
          </button>
        ))}
      </div>
      <button type="button" className="hn-auto" aria-pressed={chosen === 'auto'} onClick={() => pick('auto')}>
        <Icon name="clock" />
        <span>Tự động theo giờ</span>
        {chosen === 'auto' && <Icon name="check" />}
      </button>
      <p className="sp-p sp-s">Đang hiện: {CANH_LIST.find((c) => c.key === current)?.ten}.</p>
    </Sheet>
  );
}
