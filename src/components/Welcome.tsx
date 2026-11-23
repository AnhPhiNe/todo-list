import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store/store';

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
const POINTS: Array<[string, string]> = [
  ['Mỗi việc là một bông hoa', 'Hôm nay là một ngọn đồi nhỏ. Xong việc nào, một bông hoa nở ra.'],
  ['Gõ là xong', 'Nhấn Ctrl K ở bất cứ đâu để thêm việc, chuyển trang hay hỏi Nhịp.'],
  ['Nhìn lại nhẹ nhàng', 'Thói quen, tập trung và nhật ký giúp bạn thấy mình đã đi được bao xa.'],
];

/** Màn hình chào lần đầu: chọn dùng thử dữ liệu mẫu hoặc bắt đầu từ trang trắng, và đặt mục tiêu tập trung. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'blank' | 'demo'>('blank');
  const [goal, setGoal] = useState(120);
  const go = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    go.current?.focus();
  }, []);

  const start = () => {
    useStore.setState((s) => ({
      data: {
        ...s.data,
        ...(mode === 'blank' ? { tasks: [], habits: [], goals: [], focus: [], journal: [] } : {}),
        settings: { ...s.data.settings, focusGoalMinutes: goal },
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
      <div className="nmod wl" role="dialog" aria-modal="true" aria-labelledby="wl-t">
        <div className="wl-hd">
          <svg viewBox="0 0 34 34" aria-hidden="true" width="44" height="44">
            <circle cx="17" cy="17" r="17" fill="#fff" />
            <path d="M17 27V16" stroke="#0F7B56" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M17 17c0-4-3-6-8-6 0 4 3 6 8 6zM17 19c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#F4B63F" />
          </svg>
          <div>
            <h2 id="wl-t">Chào bạn, mình là Nhịp</h2>
            <p>Một nơi nhỏ, yên để sắp xếp ngày của bạn.</p>
          </div>
        </div>
        <ul className="wl-pts">
          {POINTS.map(([t, d]) => (
            <li key={t}>
              <b>{t}</b>
              <span>{d}</span>
            </li>
          ))}
        </ul>
        <div className="wl-sec" role="radiogroup" aria-label="Cách bắt đầu">
          {opt('blank', 'Bắt đầu từ trang trắng', 'Sạch sẽ, thêm việc đầu tiên của bạn')}
          {opt('demo', 'Xem thử với dữ liệu mẫu', 'Có sẵn việc, thói quen và nhật ký để khám phá. Xóa bất cứ lúc nào trong Cài đặt')}
        </div>
        <div className="wl-goal">
          <span>Mỗi ngày bạn muốn tập trung khoảng</span>
          <div role="group" aria-label="Mục tiêu tập trung mỗi ngày">
            {GOALS.map((m) => (
              <button key={m} type="button" aria-pressed={goal === m} className={goal === m ? 'on' : ''} onClick={() => setGoal(m)}>
                {m / 60} giờ
              </button>
            ))}
          </div>
        </div>
        <div className="wl-ft">
          <small>
            Mẹo: <kbd>Ctrl K</kbd> thêm việc nhanh · <kbd>?</kbd> xem phím tắt · <kbd>Ctrl Z</kbd> hoàn tác. Dữ liệu chỉ lưu trên máy này.
          </small>
          <button ref={go} className="b w" type="button" onClick={start}>
            Bắt đầu
          </button>
        </div>
      </div>
    </div>
  );
}
