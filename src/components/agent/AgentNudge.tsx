import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { askAgent } from '../../lib/agentActions';
import { today } from '../../lib/time';
import { useAssistant } from '../../store/assistant';
import { useStore } from '../../store/store';
import { Icon } from '../Icon';

const KEY = 'nhip-nudge-off';
const MIN_UNSCHEDULED = 3;

const dismissedToday = () => {
  try {
    return localStorage.getItem(KEY) === today();
  } catch {
    return false;
  }
};

/** Gợi ý nhỏ ở Hôm nay khi còn nhiều việc chưa có giờ. Tắt được trong ngày, không chặn gì. */
export function AgentNudge() {
  const onToday = useLocation().pathname.startsWith('/hom-nay');
  const tasks = useStore((s) => s.data.tasks);
  const panelOpen = useAssistant((s) => s.panelOpen);
  const [off, setOff] = useState(dismissedToday);
  const n = tasks.filter((t) => t.status === 'inbox' || (t.status === 'scheduled' && t.start === undefined)).length;
  if (!onToday || off || panelOpen || n < MIN_UNSCHEDULED) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(KEY, today());
    } catch {
      /* bỏ qua */
    }
    setOff(true);
  };
  return (
    <div className="agent-nudge" role="status">
      <Icon name="spark" size={16} style={{ color: '#FFD27A' }} />
      <span>Còn {n} việc chưa có giờ.</span>
      <button type="button" className="b w sm" onClick={() => askAgent('Xếp các việc chưa có giờ vào hôm nay và mấy ngày tới giúp mình')}>
        Nhờ Nhịp xếp
      </button>
      <button type="button" className="nx" onClick={dismiss} aria-label="Ẩn gợi ý hôm nay">
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}
