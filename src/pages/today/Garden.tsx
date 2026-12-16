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

/** Nụ hoa của mockup chốt: viền khi chưa xong, năm cánh đặc kèm dấu tích khi đã xong (màu theo nhấn của cảnh). */
export function Flower({ on }: { on: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className="hn-flower" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {on ? (
        <>
          {Array.from({ length: 5 }, (_, j) => (
            <path key={j} transform={`rotate(${j * 72} 16 16)`} fill="currentColor" stroke="none" d="M16 17C10 13 9 3 14 3L16 4.5L18 3C23 3 22 13 16 17" />
          ))}
          <circle cx="16" cy="16" r="8" fill="currentColor" stroke="none" />
          <path stroke="#372737" strokeWidth="2" d="m11.5 16 3.3 3.3 6-6.3" />
        </>
      ) : (
        <path d="M16 28Q3 23 5 11L11 13L16 4L21 13L27 11Q29 23 16 28ZM16 28Q17 18 5 11M16 28Q15 18 27 11" />
      )}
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

  const sprigs = mobile ? [] : habits.slice(0, show).map((h, i) => {
    const on = Boolean(h.log[today]);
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
        <Flower on={on} />
        <span>{h.name}</span>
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
    // Điện thoại: bốn nụ sát nhau không đủ chỗ cho bốn vùng chạm 44px, nên cả cụm nụ là MỘT nút mở bảng thói quen
    // (chạm không bao giờ tưới nhầm). Tưới từng thói quen trong bảng; phím 1 đến 4 vẫn tưới trực tiếp.
    return (
      <div className="hn-garden" id="garden" data-mobile="1">
        <button type="button" className="hn-habit hn-habit-h" onClick={onOpen}>
          <span>
            Thói quen <Icon name="chevR" />
          </span>
        </button>
        <button type="button" className="hn-buds" onClick={onOpen} aria-label={n ? `Thói quen: ${count} trên ${n} đã xong. Mở danh sách để tưới` : 'Thêm thói quen'}>
          {habits.slice(0, show).map((h, i) => (
            <Bud key={h.id} on={Boolean(h.log[today])} color={habitColor(h, i, labels)} />
          ))}
          {n > show && (
            <span className="hn-rest" aria-hidden="true">
              +{n - show}
            </span>
          )}
          <span className="hn-count">{n ? `${count} / ${n} đã xong` : 'Thêm thói quen'}</span>
        </button>
      </div>
    );
  }

  if (!n) {
    // chưa có thói quen: một lời mời gọn cùng kiểu dòng "Tiếp theo" (vòng tròn + hai dòng chữ), không để chữ trơ giữa cảnh
    return (
      <div className="hn-garden empty" id="garden">
        <button type="button" className="hn-next hn-habitAdd" onClick={onOpen} aria-label="Thêm thói quen">
          <span className="cue" aria-hidden="true">
            <Icon name="plus" />
          </span>
          <span className="peek">
            <span className="kicker">Thói quen</span>
            <span className="peekTitle">
              <strong>Gieo thói quen đầu tiên</strong>
            </span>
          </span>
        </button>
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
