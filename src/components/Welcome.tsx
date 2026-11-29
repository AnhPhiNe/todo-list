import { useRef, useState } from 'react';
import { useStore } from '../store/store';
import { useDialogFocus } from './useDialogFocus';

export const WELCOMED_KEY = 'nhip-welcomed';

export function isWelcomed(): boolean {
  try {
    return localStorage.getItem(WELCOMED_KEY) === '1';
  } catch {
    return true; // không lưu được thì đừng làm phiền mỗi lần mở
  }
}
export function markWelcomed(): void {
  try {
    localStorage.setItem(WELCOMED_KEY, '1');
  } catch {
    /* bỏ qua */
  }
}

const GOALS = [60, 120, 180];

/** Màn hình chào lần đầu: chọn dùng thử dữ liệu mẫu hoặc bắt đầu từ trang trắng, và đặt mục tiêu tập trung. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'blank' | 'demo'>('blank');
  const [goal, setGoal] = useState(120);
  const [name, setName] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  const dialog = useDialogFocus(true, undefined, title);

  const start = () => {
    useStore.setState((s) => ({
      data: {
        ...s.data,
        ...(mode === 'blank' ? { tasks: [], habits: [], goals: [], focus: [], journal: [] } : {}),
        settings: { ...s.data.settings, focusGoalMinutes: goal, ...(name.trim() ? { displayName: name.trim().slice(0, 20) } : {}) },
      },
      history: [],
      toast: null,
    }));
    markWelcomed();
    onDone();
  };

  const opt = (id: 'blank' | 'demo', title: string, text: string) => (
    <label className={'wl-opt' + (mode === id ? ' on' : '')}>
      <input type="radio" name="wl-mode" value={id} checked={mode === id} onChange={() => setMode(id)} />
      <span className="wl-dot" aria-hidden="true" />
      <span>
        <b>{title}</b>
        <small>{text}</small>
      </span>
    </label>
  );

  return (
    <div className="nscrim show wl-scrim">
      <div ref={dialog} className="nmod wl" role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="wl-t">
        <div className="wl-hd">
          <svg viewBox="0 0 34 34" aria-hidden="true" width="44" height="44">
            <circle cx="17" cy="17" r="17" fill="#fff" />
            <path d="M17 27V16" stroke="#0F7B56" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M17 17c0-4-3-6-8-6 0 4 3 6 8 6zM17 19c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#F4B63F" />
          </svg>
          <div>
            <h2 id="wl-t" ref={title} tabIndex={-1}>Chào bạn, mình là Nhịp</h2>
            <p>Gieo một việc hôm nay. Khi bạn làm xong, hoa sẽ nở trên đồi.</p>
          </div>
        </div>
        <div className="wl-sec" role="radiogroup" aria-label="Cách bắt đầu">
          {opt('blank', 'Bắt đầu từ trang trắng', 'Sạch sẽ, thêm việc đầu tiên')}
          {opt('demo', 'Xem thử với dữ liệu mẫu', 'Có sẵn việc & nhật ký mẫu')}
        </div>
        <div className="wl-goal">
          <label htmlFor="wl-name">Mình gọi bạn là gì?</label>
          <input id="wl-name" type="text" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder="Để trống cũng được" autoComplete="nickname" style={{ width: '100%', minHeight: 40, padding: '0 12px', borderRadius: 10, border: '1px solid var(--line, #d8d8d0)', background: 'transparent', color: 'inherit', font: 'inherit' }} />
        </div>
        <div className="wl-goal">
          <span>Mỗi ngày bạn muốn tập trung</span>
          <div className="seg" role="group" aria-label="Mục tiêu tập trung mỗi ngày">
            {GOALS.map((m) => (
              <button key={m} type="button" aria-pressed={goal === m} className={goal === m ? 'on' : ''} onClick={() => setGoal(m)}>
                {m / 60} giờ
              </button>
            ))}
          </div>
        </div>
        <div className="wl-ft">
          <small>
            Dùng trên máy ngay, chưa cần đăng nhập.
          </small>
          <button className="b w" type="button" onClick={start}>
            Bắt đầu
          </button>
        </div>
      </div>
    </div>
  );
}
