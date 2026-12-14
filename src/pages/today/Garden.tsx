import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { bushLabel, bushStage } from '../../lib/insights';
import { streak } from '../../lib/habits';
import { PALETTE } from '../../lib/palette';
import { haptic } from '../../lib/useDragMove';
import { toggleHabitDay } from '../../store/habits';
import { useStore } from '../../store/store';
import type { Habit, Label } from '../../store/types';

/** Màu của thói quen: màu nhãn tự tạo, không thì màu nhận diện theo thứ tự trong bảng chung. */
export function habitColor(h: Habit, i: number, labels: Label[]): string {
  const l = labels.find((x) => x.id === h.labelId);
  return l && !l.core ? l.color : PALETTE[i % PALETTE.length].hex;
}

function Flower({ on, color }: { on: boolean; color: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 52 64" className="hn-flower">
      <g className="plant">
        <path d="M25 60Q29 38 25 21M26 52Q12 53 8 38Q25 40 26 52M27 45Q30 32 44 32Q42 46 27 45" fill="#95c9a8" stroke="#93bba1" />
        {on ? (
          <>
            {Array.from({ length: 8 }, (_, j) => (
              <path key={j} transform={`rotate(${j * 45} 25 21)`} fill={color} stroke="#8c4a5833" d="M25 23Q13 4 22 2Q25 1 25 5Q29 -2 31 6Q32 11 25 23" />
            ))}
            <circle cx="25" cy="21" r="6" fill="#ffe7a0" stroke="#b96c39" />
          </>
        ) : (
          <>
            <path d="M25 31Q12 26 16 11L25 17L34 11Q38 26 25 31" stroke="none" fill={color} />
            <path fill="#97c6a4" stroke="none" d="M25 33L14 23L25 28L37 23Z" />
          </>
        )}
      </g>
    </svg>
  );
}

/** Nụ nhỏ (điện thoại): chấm 11px, đặc khi đã tưới. Vùng chạm vẫn đủ 44px. */
function Bud({ on, color }: { on: boolean; color: string }) {
  return <span className={'hn-bud' + (on ? ' on' : '')} style={{ ['--hc' as string]: color }} aria-hidden="true" />;
}

/** Thói quen hôm nay: tối đa 4 bông (điện thoại: 4 nụ), chạm để tưới, chạm lại để bỏ (Hoàn tác được). */
export function Garden({ today, mobile, onOpen }: { today: string; mobile: boolean; onOpen: () => void }) {
  const habits = useStore((s) => s.data.habits);
  const labels = useStore((s) => s.data.labels);
  const [wet, setWet] = useState<string | null>(null);
  useEffect(() => {
    if (!wet) return;
    const id = setTimeout(() => setWet(null), 700);
    return () => clearTimeout(id);
  }, [wet]);

  const n = habits.length;
  const count = habits.filter((h) => h.log[today]).length;
  const show = n > 4 ? 3 : n;

  const water = (h: Habit) => {
    const wasOn = Boolean(h.log[today]);
    toggleHabitDay(h.id, today, today);
    if (!wasOn) {
      setWet(h.id);
      haptic(12);
    }
  };

  const sprigs = habits.slice(0, show).map((h, i) => {
    const on = Boolean(h.log[today]);
    const color = habitColor(h, i, labels);
    const st = streak(h, today);
    return (
      <button
        key={h.id}
        type="button"
        className={'hn-sprig' + (wet === h.id ? ' wet' : '')}
        aria-pressed={on}
        aria-label={bushLabel(h.name, on, st)}
        title={`${on ? 'Bỏ đánh dấu' : 'Đánh dấu'} ${h.name}${bushStage(st) > 0 ? ` · chuỗi ${st} ngày` : ''}`}
        onClick={() => water(h)}
        data-key={i + 1}
      >
        {mobile ? <Bud on={on} color={color} /> : <Flower on={on} color={color} />}
        {!mobile && <span>{h.name}</span>}
        {!mobile && on && <span className="hn-check"><Icon name="check" /></span>}
      </button>
    );
  });
  const rest =
    n > show ? (
      <button type="button" className="hn-rest" aria-label={`Xem thêm ${n - show} thói quen`} onClick={onOpen}>
        +{n - show}
      </button>
    ) : null;

  if (mobile) {
    // điện thoại: dòng nhỏ "Thói quen ›", dưới là các nụ (mỗi nụ là một nút tưới) và "2 / 4 đã xong"
    return (
      <div className="hn-garden" id="garden" data-mobile="1">
        <button type="button" className="hn-habit hn-habit-h" onClick={onOpen}>
          <span>
            Thói quen <Icon name="chevR" />
          </span>
        </button>
        <div className="hn-buds">
          {sprigs}
          {rest}
          <button type="button" className="hn-count" onClick={onOpen}>
            {n ? `${count} / ${n} đã xong` : 'Thêm thói quen'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="hn-garden" id="garden">
      <button type="button" className="hn-habit" onClick={onOpen}>
        <span>
          Thói quen <Icon name="chevR" />
        </span>
        <strong>{n ? `${count} / ${n} đã xong` : 'Thêm thói quen'}</strong>
      </button>
      {n > 0 && (
        <div className="hn-flowers" style={{ ['--slots' as string]: Math.min(4, n) }}>
          {sprigs}
          {rest}
        </div>
      )}
    </div>
  );
}
