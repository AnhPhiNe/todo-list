import { MemorySection } from '../components/MemorySection';
import { useAssistant } from '../store/assistant';
import { BottomSheet } from './BottomSheet';
import '../components/memory-ui.css';

/** Bảng trượt mobile chứa danh sách "Điều Nhịp nhớ". Gắn một lần ở vỏ mobile, mở qua useAssistant.setMemoryOpen. */
export function MobileMemorySheet() {
  const open = useAssistant((s) => s.memoryOpen);
  const setOpen = useAssistant((s) => s.setMemoryOpen);
  return (
    <BottomSheet open={open} onClose={() => setOpen(false)} label="Điều Nhịp nhớ">
      <div className="mem-sheet-body">
        <MemorySection />
      </div>
    </BottomSheet>
  );
}
