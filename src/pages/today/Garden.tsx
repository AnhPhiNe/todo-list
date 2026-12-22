import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { PALETTE } from '../../lib/palette';
import { haptic } from '../../lib/useDragMove';
import { useMedia } from '../../lib/useMedia';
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
  // màn hẹp (≤ 1240px): một thói quen chưa làm, đủ tên, còn lại gộp vào "+n"
  const narrow = useMedia('(max-width: 1240px)');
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

  // Máy tính (chuẩn form 20/12): vòng tiến độ thay chữ "2 / 4 đã xong"; chỉ hiện thói quen chưa làm, đủ tên,
  // chạm vòng tròn là tích luôn. Vừa tích thì giữ lại một nhịp (đã tô) rồi mới rời đi, để mắt kịp thấy.
  const todo = habits.filter((h) => !h.log[today] || wet === h.id);
  const vis = todo.slice(0, narrow ? 1 : 2);
  const more = todo.length - vis.length;
  const C = 2 * Math.PI * 20.5;
  return (
    <div className="hn-garden hn-garden2" id="garden">
      {/* cùng dáng khối "Tiếp theo" bên trái: vòng tròn 44px + hai dòng (nhãn nhỏ, nội dung) */}
      <button type="button" className="hn-hring" onClick={onOpen} aria-label={`Thói quen: ${count} trên ${n} đã xong. Mở danh sách`}>
        <svg viewBox="0 0 44 44" aria-hidden="true">
          <circle cx="22" cy="22" r="20.5" className="tr" />
          <circle cx="22" cy="22" r="20.5" className="fg" strokeDasharray={`${(C * count) / n} ${C}`} transform="rotate(-90 22 22)" />
        </svg>
        <b>
          {count}/{n}
        </b>
      </button>
      <div className="hn-hpeek">
        <button type="button" className="hn-hkick" onClick={onOpen}>
          Thói quen <Icon name="chevR" />
        </button>
        {todo.length ? (
          <div className="hn-todo">
            {vis.map((h) => {
              const on = Boolean(h.log[today]);
              return (
                <button
                  key={h.id}
                  type="button"
                  className={'hn-htk' + (on ? ' on' : '') + (wet === h.id ? ' wet' : '')}
                  aria-pressed={on}
                  title={h.name}
                  aria-label={`${on ? 'Bỏ đánh dấu' : 'Đánh dấu'} ${h.name}`}
                  onClick={() => water(h)}
                >
                  <i aria-hidden="true">{on && <Icon name="check" />}</i>
                  <span>{h.name}</span>
                </button>
              );
            })}
            {more > 0 && (
              <button type="button" className="hn-tmore" onClick={onOpen} aria-label={`Xem thêm ${more} thói quen`}>
                +{more}
              </button>
            )}
          </div>
        ) : (
          <span className="hn-alldone">Đủ {n} thói quen hôm nay</span>
        )}
      </div>
    </div>
  );
}
