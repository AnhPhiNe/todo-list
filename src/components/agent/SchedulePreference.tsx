import { useStore } from '../../store/store';
import { MAX_MEMORIES, type PreferredPeriod } from '../../store/types';
import { makeId } from '../../store/seed';
import { today } from '../../lib/time';

/** Buổi ưu tiên lưu thành trường có cấu trúc (period); câu chữ chỉ để hiển thị. */
const PERIODS: Array<[PreferredPeriod, string, string]> = [
  ['sang', 'Sáng', 'buổi sáng'],
  ['chieu', 'Chiều', 'buổi chiều'],
  ['toi', 'Tối', 'buổi tối'],
];
export const PREFERENCE_SOURCE = 'schedule_feedback';

/** Chọn buổi muốn Trợ lý ưu tiên khi xếp việc. Lưu ngay, chạm lại để bỏ, hoàn tác được. */
export function SchedulePreference() {
  const memories = useStore((s) => s.data.memories);
  const change = useStore((s) => s.change);
  const current = memories.find((m) => m.source === PREFERENCE_SOURCE);
  if (!current && memories.length >= MAX_MEMORIES) return null;

  const pick = (period: PreferredPeriod, name: string) => {
    const off = current?.period === period;
    change(off ? 'Đã bỏ buổi ưu tiên' : `Sẽ ưu tiên xếp việc vào ${name}`, (data) => {
      const rest = data.memories.filter((m) => m.source !== PREFERENCE_SOURCE);
      return { ...data, memories: off ? rest : [...rest, { id: makeId('m'), text: `Ưu tiên xếp việc vào ${name}`, kind: 'pref', source: PREFERENCE_SOURCE, period, createdAt: today() }] };
    });
  };

  return (
    <div className="tro-period" role="group" aria-label="Ưu tiên xếp việc vào buổi">
      <span>Ưu tiên xếp việc vào</span>
      <div>
        {PERIODS.map(([period, label, name]) => (
          <button key={period} type="button" aria-pressed={current?.period === period} onClick={() => pick(period, name)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
