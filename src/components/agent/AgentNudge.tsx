import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { askAgent, hasConsent } from '../../lib/agentActions';
import { today } from '../../lib/time';
import { useAssistant } from '../../store/assistant';
import { useStore } from '../../store/store';
import { Icon } from '../Icon';
import { Firefly } from './Firefly';

const KEY = 'nhip-nudge-off';
const MIN_UNSCHEDULED = 3;

const dismissedToday = () => {
  try {
    return localStorage.getItem(KEY) === today();
  } catch {
    return false;
  }
};

/** Nút bong bóng chat Trợ lý ở góc dưới phải màn Hôm nay + lời nhắc gọn khi còn nhiều việc chưa có giờ. */
export function AgentNudge() {
  const onToday = useLocation().pathname.startsWith('/hom-nay');
  const tasks = useStore((s) => s.data.tasks);
  const panelOpen = useAssistant((s) => s.panelOpen);
  const [off, setOff] = useState(dismissedToday);
  const n = tasks.filter((t) => t.status === 'inbox' || (t.status === 'scheduled' && t.start === undefined)).length;
  if (!onToday || panelOpen) return null;

  const showTip = !off && n >= MIN_UNSCHEDULED;
  const dismiss = () => {
    try {
      localStorage.setItem(KEY, today());
    } catch {
      /* bỏ qua */
    }
    setOff(true);
  };
  return (
    <div className="agent-fab-wrap">
      {showTip && (
        <div className="agent-bubble" role="status">
          <span>
            Còn <b>{n}</b> việc chưa có giờ
          </span>
          <button
            type="button"
            className="ab-go"
            onClick={() => askAgent('Xếp các việc chưa có giờ vào hôm nay và mấy ngày tới giúp mình')}
          >
            Nhờ Nhịp xếp →
          </button>
          <button type="button" className="nx" onClick={dismiss} aria-label="Ẩn gợi ý hôm nay">
            <Icon name="x" size={13} />
          </button>
        </div>
      )}
      <button
        type="button"
        className="agent-fab"
        onClick={() => useAssistant.getState().setPanel(true)}
        aria-label="Mở Trợ lý Nhịp"
        title="Trợ lý Nhịp"
      >
        <Firefly size={46} />
        {n >= MIN_UNSCHEDULED && hasConsent() && <i className="agent-fab-dot" aria-hidden="true" />}
      </button>
    </div>
  );
}
