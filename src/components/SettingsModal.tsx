import { useStore } from '../store/store';
import { Icon } from './Icon';

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const resetDemo = useStore((s) => s.resetDemo);
  if (!open) return <div className="nscrim" />;
  return (
    <div
      className="nscrim show"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nmod" role="dialog" aria-modal="true" aria-label="Cài đặt">
        <div className="nmod-h">
          <h3>
            <Icon name="gear" />
            Cài đặt
          </h3>
          <button type="button" className="nx" onClick={onClose} aria-label="Đóng">
            <Icon name="x" />
          </button>
        </div>
        <div className="nmod-b">
          <div className="nset-row">
            <div>
              <b>Dữ liệu mẫu</b>
              <span>Đặt lại toàn bộ việc, thói quen và nhật ký về ban đầu</span>
            </div>
            <button
              type="button"
              className="b sm"
              style={{ color: '#FFB4A4' }}
              onClick={() => {
                resetDemo();
                onClose();
              }}
            >
              Đặt lại mẫu
            </button>
          </div>
        </div>
        <div className="nmod-f">
          <span>Lưu trên trình duyệt này</span>
          <span>Nhịp</span>
        </div>
      </div>
    </div>
  );
}
