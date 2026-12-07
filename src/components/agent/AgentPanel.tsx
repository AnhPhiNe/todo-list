import { Suspense, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../Icon';
import { cancelPending } from '../../lib/agentActions';
import { useAssistant } from '../../store/assistant';
import { MemoryButton } from '../MemoryDialog';
import { DelayedSkeleton, lazyPage } from '../../lib/lazyRoute';
import { Firefly } from './Firefly';
import { dayAt } from '../../lib/sky';
import { useClock } from '../../lib/useClock';

// khối chat nặng nên chỉ tải khi mở khung
const AgentChat = lazyPage(() => import('./AgentChat').then((m) => ({ default: m.AgentChat })));

/** Khung Trợ lý trượt ra từ bên phải, mở được ở mọi trang (trừ trang Trợ lý, nơi chat đã chiếm cả trang). */
export function AgentPanel() {
  // chọn từng phần nhỏ: chữ đang chảy về không vẽ lại khung
  const panelOpen = useAssistant((s) => s.panelOpen);
  const setPanel = useAssistant((s) => s.setPanel);
  const clear = useAssistant((s) => s.clear);
  const hasMsgs = useAssistant((s) => s.msgs.length > 0);
  const busy = useAssistant((s) => s.busy);
  const onAssistantPage = useLocation().pathname.startsWith('/tro-ly');
  const nav = useNavigate();
  const opener = useRef<HTMLElement | null>(null);
  const toFull = useRef(false);
  const open = panelOpen && !onAssistantPage;
  // cùng mốc với useCardTone: ban ngày khung xanh trời, nội dung sáng; trời tối thì cả khung tối
  const day = dayAt(useClock().now) >= 0.5;

  // nhớ chỗ con trỏ trước khi mở, trả về khi đóng; đóng thì bỏ câu hỏi đang chờ bật Trợ lý (trừ khi mở Toàn trang)
  useEffect(() => {
    if (open) {
      opener.current = document.activeElement as HTMLElement | null;
      return;
    }
    if (toFull.current) {
      toFull.current = false;
      opener.current = null;
      return;
    }
    cancelPending();
    opener.current?.focus?.();
    opener.current = null;
  }, [open]);

  useEffect(() => {
    if (onAssistantPage && panelOpen) setPanel(false);
  }, [onAssistantPage, panelOpen, setPanel]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      // hộp thoại khác (Ctrl K, Cài đặt) đang mở thì Esc thuộc về hộp thoại đó
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      setPanel(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, setPanel]);

  useEffect(() => {
    document.body.classList.toggle('ap-open', open);
    return () => document.body.classList.remove('ap-open');
  }, [open]);

  if (!open) return null;
  return (
    <aside className={`agent-panel pg-ai${day ? ' day' : ''}`} aria-label="Trợ lý Nhịp">
      <header className="ap-h">
        <Firefly size={24} />
        <b>Trợ lý Nhịp</b>
        <span className="ap-acts">
          <MemoryButton />
          {hasMsgs && (
            <button type="button" className="ap-btn" disabled={busy} onClick={clear} title="Cuộc trò chuyện mới">
              Mới
            </button>
          )}
          <button
            type="button"
            className="ap-btn"
            onClick={() => {
              toFull.current = true;
              nav('/tro-ly');
            }}
            title="Mở toàn trang"
          >
            Toàn trang
          </button>
          <button type="button" className="ap-x" onClick={() => setPanel(false)} aria-label="Đóng khung Trợ lý">
            <Icon name="x" size={16} />
          </button>
        </span>
      </header>
      <Suspense fallback={<DelayedSkeleton />}>
        <AgentChat compact />
      </Suspense>
    </aside>
  );
}
