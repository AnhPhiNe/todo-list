import { useState } from 'react';
import { useStore } from '../../store/store';
import { MAX_MEMORIES } from '../../store/types';
import { makeId } from '../../store/seed';
import { today } from '../../lib/time';
import type { Proposal } from '../../store/assistant';
import './SchedulePreference.css';

const periods = ['buổi sáng', 'buổi chiều', 'buổi tối'] as const;

/** Feedback is explicit and undoable. A dismissed suggestion never changes memory by itself. */
export function SchedulePreference({ proposal }: { proposal: Proposal }) {
  const [choice, setChoice] = useState('');
  const memories = useStore(s => s.data.memories);
  const scheduled = proposal.ops.some(op => ['schedule', 'move', 'add_task'].includes(op.type) && typeof op.args.start === 'number');
  if (!scheduled || proposal.state === 'pending' || proposal.state === 'undone') return null;
  const current = memories.find(m => m.source === 'schedule_feedback');
  const full = !current && memories.length >= MAX_MEMORIES;

  function save() {
    const state = useStore.getState();
    if (!choice || !periods.some(p => p === choice) || full) return;
    const text = 'Ưu tiên xếp việc vào ' + choice;
    state.change('Đã lưu sở thích xếp lịch. Ctrl Z để hoàn tác.', data => {
      const other = data.memories.filter(m => m.source !== 'schedule_feedback');
      return { ...data, memories: [...other, { id: makeId('m'), text, kind: 'pref', source: 'schedule_feedback', createdAt: today() }] };
    });
    setChoice('');
  }

  return (
    <details className="schedule-preference">
      <summary>Chỉnh gợi ý giờ cho lần sau</summary>
      {current && <p>{current.text}.</p>}
      {full ? <p>Đã đủ {MAX_MEMORIES} điều. Hãy quên bớt trong mục Nhịp nhớ.</p> : (
        <div>
          <select aria-label="Buổi ưu tiên xếp việc" value={choice} onChange={e => setChoice(e.target.value)}>
            <option value="">Chọn buổi ưu tiên</option>
            {periods.map(period => <option key={period} value={period}>{period}</option>)}
          </select>
          <button type="button" disabled={!choice || current?.text === 'Ưu tiên xếp việc vào ' + choice} onClick={save}>Lưu sở thích</button>
        </div>
      )}
    </details>
  );
}
