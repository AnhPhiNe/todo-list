import { useState } from 'react';
import { useStore } from '../../store/store';
import { MAX_MEMORIES, type PreferredPeriod } from '../../store/types';
import { makeId } from '../../store/seed';
import { today } from '../../lib/time';
import type { Proposal } from '../../store/assistant';
import './SchedulePreference.css';

/** Buổi ưu tiên lưu thành trường có cấu trúc (period); câu chữ chỉ để hiển thị. */
const PREFERRED_PERIODS: Record<PreferredPeriod, string> = { sang: 'buổi sáng', chieu: 'buổi chiều', toi: 'buổi tối' };
const periods = Object.keys(PREFERRED_PERIODS) as PreferredPeriod[];

/** Hỏi buổi ưu tiên sau khi duyệt. Chỉ ghi nhớ khi người dùng tự chọn và hoàn tác được; bỏ qua thẻ không đổi trí nhớ. */
export function SchedulePreference({ proposal }: { proposal: Proposal }) {
  const [choice, setChoice] = useState<PreferredPeriod | ''>('');
  const memories = useStore(s => s.data.memories);
  const scheduled = proposal.ops.some(op => ['schedule', 'move', 'add_task'].includes(op.type) && typeof op.args.start === 'number');
  if (!scheduled || proposal.state === 'pending' || proposal.state === 'undone') return null;
  const current = memories.find(m => m.source === 'schedule_feedback');
  const full = !current && memories.length >= MAX_MEMORIES;

  function save() {
    const state = useStore.getState();
    if (!choice || full) return;
    const period = choice;
    const text = 'Ưu tiên xếp việc vào ' + PREFERRED_PERIODS[period];
    state.change('Đã lưu sở thích xếp lịch. Ctrl Z để hoàn tác.', data => {
      const other = data.memories.filter(m => m.source !== 'schedule_feedback');
      return { ...data, memories: [...other, { id: makeId('m'), text, kind: 'pref', source: 'schedule_feedback', period, createdAt: today() }] };
    });
    setChoice('');
  }

  return (
    <details className="schedule-preference">
      <summary>Chỉnh gợi ý giờ cho lần sau</summary>
      {current && <p>{current.text}.</p>}
      {full ? <p>Đã đủ {MAX_MEMORIES} điều. Hãy quên bớt trong mục Nhịp nhớ.</p> : (
        <div>
          <select aria-label="Buổi ưu tiên xếp việc" value={choice} onChange={e => setChoice(e.target.value as PreferredPeriod | '')}>
            <option value="">Chọn buổi ưu tiên</option>
            {periods.map(period => <option key={period} value={period}>{PREFERRED_PERIODS[period]}</option>)}
          </select>
          <button type="button" disabled={!choice || current?.period === choice} onClick={save}>Lưu sở thích</button>
        </div>
      )}
    </details>
  );
}
