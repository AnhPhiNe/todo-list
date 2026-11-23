import { NavLink } from 'react-router-dom';
import { useStore } from '../store/store';
import { useClock } from '../lib/useClock';
import { Icon } from './Icon';
import { GROUPS, ROUTES } from './routes';

export function Rail({ onAsk, onSettings }: { onAsk: () => void; onSettings: () => void }) {
  const data = useStore((s) => s.data);
  const { today: td } = useClock();
  const inbox = data.tasks.filter((t) => t.status === 'inbox').length;
  const goals = data.goals.filter((g) => !g.done).length;
  const hDone = data.habits.filter((h) => h.log[td]).length;
  const suggestions = (inbox ? 1 : 0) + (hDone < data.habits.length ? 1 : 0);

  const extra = (key: string) => {
    if (key === 'inbox' && inbox) return <em>{inbox}</em>;
    if (key === 'goal' && goals) return <span className="ct">{goals}</span>;
    if (key === 'habit' && data.habits.length)
      return <span className="ct">{hDone === data.habits.length ? '✓' : `${hDone}/${data.habits.length}`}</span>;
    if (key === 'ai' && suggestions) return <em className="ai">{suggestions}</em>;
    return null;
  };

  return (
    <nav className="rail" aria-label="Điều hướng">
      <div className="brand2">
        <svg viewBox="0 0 34 34" aria-hidden="true">
          <circle cx="17" cy="17" r="17" fill="#fff" />
          <path d="M17 27V16" stroke="#0F7B56" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M17 17c0-4-3-6-8-6 0 4 3 6 8 6zM17 19c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#F4B63F" />
        </svg>
        Nhịp
      </div>
      <button type="button" className="askb" onClick={onAsk}>
        <Icon name="spark" size={17} style={{ color: '#FFD27A' }} />
        Hỏi Nhịp…<kbd>Ctrl K</kbd>
      </button>
      {GROUPS.map((g) => (
        <div key={g} style={{ display: 'contents' }}>
          <div className="gl2">{g}</div>
          {ROUTES.filter((r) => r.group === g).map((r) => (
            <NavLink key={r.key} to={r.path} className={({ isActive }) => 'nv' + (isActive ? ' on' : '')}>
              <Icon name={r.icon} />
              {r.label}
              {extra(r.key)}
            </NavLink>
          ))}
        </div>
      ))}
      <div className="sp" />
      <button type="button" className="nv" onClick={onSettings}>
        <Icon name="gear" />
        Cài đặt
      </button>
      <button type="button" className="me" onClick={onSettings} aria-label="Hồ sơ và cài đặt">
        <span className="av">B</span>
        <div>
          <b>Bạn</b>
          <small>Nhịp của bạn</small>
        </div>
      </button>
    </nav>
  );
}
