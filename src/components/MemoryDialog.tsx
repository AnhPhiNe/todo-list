import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { MemorySection } from './MemorySection';
import { useDialogFocus } from './useDialogFocus';
import './memory-ui.css';

/** Nút "Nhịp nhớ · N" mở danh sách điều Nhịp đã nhớ. `mobile`: vùng chạm 44px. */
export function MemoryButton({ mobile = false, onBeforeOpen }: { mobile?: boolean; onBeforeOpen?: () => void }) {
  const n = useStore((s) => s.data.memories.length);
  const setOpen = useAssistant((s) => s.setMemoryOpen);
  return (
    <button type="button" className={'mem-open' + (mobile ? ' m' : '')} onClick={() => {
        onBeforeOpen?.();
        setOpen(true);
      }} aria-label={n ? `Nhịp nhớ, ${n} điều` : 'Nhịp nhớ'}>
      {n ? `Nhịp nhớ · ${n}` : 'Nhịp nhớ'}
    </button>
  );
}

/** Hộp thoại desktop chứa danh sách "Điều Nhịp nhớ" (dùng lại MemorySection của Cài đặt). */
export function MemoryDialog() {
  const open = useAssistant((s) => s.memoryOpen);
  const setOpen = useAssistant((s) => s.setMemoryOpen);
  const close = () => setOpen(false);
  const dialog = useDialogFocus(open, close);
  if (!open) return null;
  return (
    <div
      className="nscrim show"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div ref={dialog} className="nmod" role="dialog" tabIndex={-1} aria-modal="true" aria-label="Điều Nhịp nhớ">
        <div className="nmod-h">
          <h3>Điều Nhịp nhớ</h3>
          <button type="button" className="nx" onClick={close} aria-label="Đóng">
            <Icon name="x" />
          </button>
        </div>
        <div className="nmod-b">
          <div className="nset-card">
            <MemorySection />
          </div>
        </div>
      </div>
    </div>
  );
}
