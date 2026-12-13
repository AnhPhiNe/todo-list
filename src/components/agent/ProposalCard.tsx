import { SchedulePreference } from './SchedulePreference';
import { selectionConflict } from '../../lib/agentOps';
import { memo, useState } from 'react';
import type { AgentOp } from '../../lib/agentClient';
import { snapshotVersion } from '../../lib/agentSnapshot';
import { useGoogleBusy } from '../../lib/googleCalendar';
import { useAssistant, type Msg, type Proposal } from '../../store/assistant';
import { useStore } from '../../store/store';
import { MAX_MEMORIES } from '../../store/types';
import {
  APPROVE_HINT,
  CompactLine,
  GoneNote,
  NEWER_PROPOSAL_NOTE,
  ProposalRowBody,
  opLabelColor,
  useCardTone,
  ResultNote,
  RuleNote,
  approveLabel,
  dayName,
  groupTitle,
  goneReason,
  groupPickable,
  groupByDay,
  hasNewerProposal,
  initialChoice,
  isMemoryOp,
  proposalHeading,
} from './proposalParts';

/**
 * Thẻ đề xuất của bản desktop và khung trượt. Bản mobile ở src/mobile/MobileAssistant.tsx dùng cùng các phần ở proposalParts.
 * memo: chữ của câu trả lời đổi (đang chảy về) mà đề xuất không đổi thì thẻ không vẽ lại. Thẻ chỉ dùng `m.id` và `m.proposal`
 * (chính là `p`), còn decideProposal đọc lại câu trả lời trong kho theo id.
 */
export const ProposalCard = memo(function ProposalCard({ m, p, onDecide }: { m: Msg; p: Proposal; onDecide: (m: Msg, chosen: Set<string>) => void }) {
  // đề xuất sau hạn chót, trái điều đã nhớ hoặc trùng giờ để trống sẵn: người dùng phải tự tích, không thể vô tình duyệt
  const [picked, setChosen] = useState(() => initialChoice(p));
  // mục bị thẻ mới thay hay bị rút lại sau khi thẻ đã hiện: bỏ khỏi lựa chọn, không duyệt được nữa
  const chosen = new Set([...picked].filter((id) => !p.superseded?.[id]));
  const tasks = useStore((s) => s.data.tasks);
  const labels = useStore((s) => s.data.labels);
  const conflict = selectionConflict(p.ops, chosen, labels);
  const memories = useStore((s) => s.data.memories);
  const series = useStore((s) => s.data.taskSeries);
  const labelColorOf = (o: AgentOp) => opLabelColor(o, tasks, labels);
  const toggle = (o: AgentOp) =>
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(o.id)) n.delete(o.id);
      else n.add(o.id);
      return n;
    });
  const busy = useGoogleBusy();
  const stale = p.state === 'pending' && p.version !== snapshotVersion(tasks, memories.slice(0, MAX_MEMORIES), busy, series);
  const newer = useAssistant((s) => hasNewerProposal(s.msgs, m));
  const live = p.ops.filter((o) => !goneReason(p, o));
  const toggleMany = (pickable: AgentOp[]) => {
    if (!pickable.length) return;
    setChosen((s) => {
      const n = new Set(s);
      const all = pickable.every((o) => n.has(o.id));
      pickable.forEach((o) => (all ? n.delete(o.id) : n.add(o.id)));
      return n;
    });
  };
  const groups = groupByDay(p.ops);
  const tone = useCardTone();
  return (
    <div className={`prop ${p.state} ${tone}`}>
      <div className="ph2">{proposalHeading(p)}</div>
      {newer && <div className="newer-note">{NEWER_PROPOSAL_NOTE}</div>}
      {stale && <div className="warn">Dữ liệu đã đổi từ lúc Trợ lý đọc. Mình sẽ kiểm lại từng đề xuất khi áp.</div>}
      {groups.map(([day, ops]) => {
        const pickable = groupPickable(p, ops);
        const allPicked = pickable.length > 0 && pickable.every((o) => chosen.has(o.id));
        const somePicked = pickable.some((o) => chosen.has(o.id));
        return (
          <div key={day || 'all'}>
            {day && ops.length === 1 && (
              // nhóm một mục: chỉ ghi tên nhóm, ô tích của chính mục đó là đủ
              <div className="pday solo">
                {groupTitle(day, ops)}
              </div>
            )}
            {day && ops.length > 1 && (
              <label className="pday">
                <input
                  type="checkbox"
                  ref={(el) => {
                    if (el) el.indeterminate = somePicked && !allPicked;
                  }}
                  checked={allPicked}
                  disabled={p.state !== 'pending' || pickable.length === 0}
                  onChange={() => toggleMany(pickable)}
                  aria-label={`Chọn mọi đề xuất ${dayName(day)}`}
                />
                {groupTitle(day, ops)}
                <small>
                  {ops.length} {day === 'Ghi nhớ' ? 'điều' : 'việc'}
                </small>
              </label>
            )}
            <ul className={day ? 'grouped' : ''}>
              {ops.map((o) => {
                const dotColor = labelColorOf(o);
                const gone = Boolean(goneReason(p, o));
                return (
                  <li key={o.id} className={gone ? 'gone' : undefined}>
                    <label>
                      <input type="checkbox" checked={chosen.has(o.id)} disabled={p.state !== 'pending' || gone} onChange={() => toggle(o)} />
                      <ProposalRowBody o={o} color={dotColor}>
                        {day || o.type === 'add_series' ? <CompactLine o={o} inGroup={Boolean(day)} /> : <span className="cl">{o.preview}</span>}
                      </ProposalRowBody>
                    </label>
                    <GoneNote p={p} o={o} />
                    {!gone && <RuleNote o={o} />}
                    <ResultNote p={p} o={o} />
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {p.state === 'pending' && live.length > 0 && (
        <div className="acts">
          {conflict && <span role="alert">{conflict}</span>}
          {chosen.size === 0 && <span className="acts-hint">{APPROVE_HINT}</span>}
          <button className="b sm" type="button" onClick={() => onDecide(m, new Set())}>
            Bỏ qua
          </button>
          <button className="b w sm" type="button" disabled={chosen.size === 0 || Boolean(conflict)} onClick={() => onDecide(m, chosen)}>
            {approveLabel(chosen.size, live.length)}
          </button>
        </div>
      )}
      <SchedulePreference proposal={p} />
    </div>
  );
}, (a, b) => a.p === b.p && a.m.id === b.m.id && a.onDecide === b.onDecide);
