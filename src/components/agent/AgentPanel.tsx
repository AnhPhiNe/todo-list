import { Suspense, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { cancelPending } from '../../lib/agentActions';
import { useAssistant } from '../../store/assistant';
import './tro-ly.css';
import { DelayedSkeleton, lazyPage } from '../../lib/lazyRoute';

// khối chat nặng nên chỉ tải khi mở khung
const AgentChat = lazyPage(() => import('./AgentChat').then((m) => ({ default: m.AgentChat })));

/** Khung Trợ lý trượt ra từ bên phải, mở được ở mọi trang (trừ trang Trợ lý, nơi chat đã chiếm cả trang). */
export function AgentPanel() {
  // chọn từng phần nhỏ: chữ đang chảy về không vẽ lại khung
  const panelOpen = useAssistant((s) => s.panelOpen);
  const setPanel = useAssistant((s) => s.setPanel);
  const onAssistantPage = useLocation().pathname.startsWith('/tro-ly');
  const opener = useRef<HTMLElement | null>(null);
  const open = panelOpen && !onAssistantPage;

  // nhớ chỗ con trỏ trước khi mở, trả về khi đóng; đóng thì bỏ câu hỏi đang chờ bật Trợ lý
  useEffect(() => {
    if (open) {
      opener.current = document.activeElement as HTMLElement | null;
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
    <aside className="agent-panel" aria-label="Trợ lý Nhịp">
      <Suspense fallback={<DelayedSkeleton />}>
        <AgentChat variant="panel" />
      </Suspense>
    </aside>
  );
}
