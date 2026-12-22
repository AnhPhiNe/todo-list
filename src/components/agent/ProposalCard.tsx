import { SchedulePreference } from './SchedulePreference';
import { memo } from 'react';
import type { Msg, Proposal } from '../../store/assistant';
import { useProposalChoice } from './useProposalChoice';
import {
  APPROVE_HINT,
  CompactLine,
  GoneNote,
  NEWER_PROPOSAL_NOTE,
  ProposalRowBody,
  useCardTone,
  ResultNote,
  RuleNote,
  STALE_NOTE,
  approveLabel,
  dayName,
  groupTitle,
  goneReason,
  proposalHeading,
} from './proposalParts';

/**
 * Thẻ đề xuất của bản desktop và khung trượt. Bản mobile ở src/mobile/MobileAssistant.tsx dùng cùng các phần ở proposalParts.
 * memo: chữ của câu trả lời đổi (đang chảy về) mà đề xuất không đổi thì thẻ không vẽ lại. Thẻ chỉ dùng `m.id` và `m.proposal`
 * (chính là `p`), còn decideProposal đọc lại câu trả lời trong kho theo id.
 */
export const ProposalCard = memo(function ProposalCard({ m, p, onDecide }: { m: Msg; p: Proposal; onDecide: (m: Msg, chosen: Set<string>) => void }) {
  const { pending, chosen, toggle, newer, stale, conflict, liveCount, colorOf, groups } = useProposalChoice(m, p);
  const tone = useCardTone();
  return (
    <div className={`prop ${p.state} ${tone}`}>
      <div className="ph2">{proposalHeading(p)}</div>
      {newer && <div className="newer-note">{NEWER_PROPOSAL_NOTE}</div>}
      {stale && <div className="warn">{STALE_NOTE}</div>}
      {groups.map(({ day, ops, pickable, allPicked, somePicked }) => (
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
                disabled={!pending || pickable.length === 0}
                onChange={() => toggle(pickable)}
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
              const gone = Boolean(goneReason(p, o));
              return (
                <li key={o.id} className={gone ? 'gone' : undefined}>
                  <label>
                    <input type="checkbox" checked={chosen.has(o.id)} disabled={!pending || gone} onChange={() => toggle([o])} />
                    <ProposalRowBody o={o} color={colorOf(o)}>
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
      ))}
      {pending && liveCount > 0 && (
        <div className="acts">
          {conflict && <span role="alert">{conflict}</span>}
          {chosen.size === 0 && <span className="acts-hint">{APPROVE_HINT}</span>}
          <button className="b sm" type="button" onClick={() => onDecide(m, new Set())}>
            Bỏ qua
          </button>
          <button className="b w sm" type="button" disabled={chosen.size === 0 || Boolean(conflict)} onClick={() => onDecide(m, chosen)}>
            {approveLabel(chosen.size, liveCount)}
          </button>
        </div>
      )}
      <SchedulePreference proposal={p} />
    </div>
  );
}, (a, b) => a.p === b.p && a.m.id === b.m.id && a.onDecide === b.onDecide);
