import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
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

  const extra = (key: string) => {
    if (key === 'inbox' && inbox) return <em>{inbox}</em>;
    if (key === 'goal' && goals) return <span className="ct">{goals}</span>;
    if (key === 'habit' && data.habits.length)
      return <span className="ct">{hDone === data.habits.length ? '✓' : `${hDone}/${data.habits.length}`}</span>;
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

const TAB_KEYS = ['today', 'inbox', 'cal', 'ai'];
const SHEET_KEYS = ['focus', 'habit', 'goal', 'stats', 'journal'];

/** Thanh tab dưới đáy cho điện thoại: 4 trang chính và "Thêm" mở bảng chứa phần còn lại. */
export function MobileTabs({ onAsk, onSettings }: { onAsk: () => void; onSettings: () => void }) {
  const [more, setMore] = useState(false);
  const loc = useLocation();
  const inbox = useStore((s) => s.data.tasks.filter((t) => t.status === 'inbox').length);
  useEffect(() => setMore(false), [loc.pathname]);
  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMore(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [more]);
  const short: Record<string, string> = { ai: 'Trợ lý' };
  const moreOn = SHEET_KEYS.some((k) => ROUTES.find((r) => r.key === k)?.path === loc.pathname);
  return (
    <>
      {more && <div className="msheet-scrim" onClick={() => setMore(false)} />}
      {more && (
        <div className="msheet" role="dialog" aria-label="Thêm">
          <div className="msheet-grip" aria-hidden="true" />
          <div className="msheet-top">
            <button type="button" onClick={() => { setMore(false); onAsk(); }}>
              <Icon name="spark" size={20} style={{ color: '#FFD27A' }} />
              Tìm nhanh / Hỏi Nhịp
            </button>
            <button type="button" onClick={() => { setMore(false); onSettings(); }}>
              <Icon name="gear" size={20} />
              Cài đặt
            </button>
          </div>
          <div className="msheet-grid">
            {SHEET_KEYS.map((k) => {
              const r = ROUTES.find((x) => x.key === k);
              if (!r) return null;
              return (
                <NavLink key={r.key} to={r.path} className={({ isActive }) => (isActive ? 'on' : '')}>
                  <Icon name={r.icon} size={24} />
                  {r.label}
                </NavLink>
              );
            })}
          </div>
        </div>
      )}
      <nav className="mtab" aria-label="Điều hướng chính">
        {TAB_KEYS.map((k) => {
          const r = ROUTES.find((x) => x.key === k);
          if (!r) return null;
          return (
            <NavLink key={r.key} to={r.path} className={({ isActive }) => (isActive ? 'on' : '')}>
              <Icon name={r.icon} />
              {short[r.key] ?? r.label}
              {r.key === 'inbox' && inbox > 0 && <em>{inbox}</em>}
            </NavLink>
          );
        })}
        <button type="button" className={more || moreOn ? 'on' : ''} aria-expanded={more} onClick={() => setMore((v) => !v)}>
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="5" cy="12" r="1.4" />
            <circle cx="12" cy="12" r="1.4" />
            <circle cx="19" cy="12" r="1.4" />
          </svg>
          Thêm
        </button>
      </nav>
    </>
  );
}
