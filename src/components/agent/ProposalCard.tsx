import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../Icon';
import type { AgentOp } from '../../lib/agentClient';
import { APPLIED_TOAST, canUndoProposal, decideProposal, reopenProposal, undoProposal } from '../../lib/agentActions';
import { selectionConflict } from '../../lib/agentOps';
import { snapshotVersion } from '../../lib/agentSnapshot';
import { canEditTime, canShift, chosenOf, durationOf, editSlot, keepClash, nextFree, othersOf, pickOps } from '../../lib/proposalEdit';
import { needsOf } from '../../lib/proposalLinks';
import { fmtClock, fmtDuration, fmtEndClock } from '../../lib/time';
import { useAssistant, type Msg, type Proposal } from '../../store/assistant';
import { useStore } from '../../store/store';
import { MAX_MEMORIES } from '../../store/types';
import {
  NEWER_PROPOSAL_NOTE,
  SERIES_GROUP,
  STALE_NOTE,
  approveLabel,
  cardHeading,
  changedOf,
  clashQuestion,
  clashHeading,
  clashText,
  foldRows,
  nounOf,
  nameOf,
  OTHER_GROUP,
  dateOf,
  dayLabel,
  goneReason,
  groupByDay,
  groupPickable,
  groupTitle,
  hasNewerProposal,
  isSeriesOp,
  isTwinPick, keepLabel, soloClash, leftText, needsLook, needsOptIn, openClashes,
  reasonsOf,
  resultSummary,
  rowText,
  sharedOf,
  startOf,
  type Change,
} from './proposalParts';
import { TimeEdit } from './TimeEdit';
import { TenViec } from '../../ui/TenViec';

/** Còn mục duyệt được. */
export const isOpen = (m: Msg | undefined): boolean => Boolean(m?.proposal && m.proposal.state === 'pending' && m.proposal.ops.some((o) => !goneReason(m.proposal!, o)));

/** Áp các mục đang tích; thẻ tự báo kết quả nên không cần thêm thông báo nổi che ô nhập. */
export function approve(m: Msg, chosen: Set<string>): void {
  decideProposal(m, chosen);
  const st = useStore.getState();
  if (st.toast?.message.startsWith(APPLIED_TOAST)) st.dismissToast();
}

/** "Bỏ qua" và "Duyệt N mục". Thẻ mới nhất đặt cặp nút này cạnh vịt, ngay trên ô nhập; thẻ cũ hơn để trong thẻ. */
export function DecideButtons({ m }: { m: Msg }) {
  const labels = useStore((s) => s.data.labels);
  useStore((s) => s.data); // các mục phải đi cùng nhau tính theo lịch hiện tại
  const p = m.proposal!;
  const chosen = chosenOf(p);
  const conflict = selectionConflict(p.ops, chosen, labels);
  const live = p.ops.filter((o) => !goneReason(p, o)).length;
  if (soloClash(p)) return null; // thẻ đã có đủ nút trả lời
  return (
    <div className="tro-decide">
      {conflict && (
        <p role="alert" className="tro-why">
          {conflict}
        </p>
      )}
      <button type="button" className="u-btn u-btn--quiet" onClick={() => approve(m, new Set())}>
        {live > 1 ? 'Bỏ qua tất cả' : 'Bỏ qua'}
      </button>
      <button type="button" className="u-btn u-btn--primary" disabled={!chosen.size || Boolean(conflict)} onClick={() => approve(m, chosen)}>
        {approveLabel(chosen.size, live, nounOf(p.ops.filter((o) => !goneReason(p, o))))}
      </button>
    </div>
  );
}

const range = (o: AgentOp) => `${fmtClock(startOf(o))} – ${fmtEndClock(startOf(o) + (durationOf(o) ?? 0))}`;

const shiftSlot = (o: AgentOp, start: number) => {
  // kéo dài một việc: độ dài mới nằm ở args.duration, ngày là ngày việc đang có
  const date = dateOf(o) || (o.args.original as { date?: string } | undefined)?.date;
  return { ...(date ? { date } : {}), start, end: start + (durationOf(o) ?? 30) };
};

/** "Thêm lúc 21:30" với phần giờ to hơn. */
const withClock = (text: string): ReactNode => {
  const at = /\d{1,2}:\d{2}$/.exec(text);
  return at ? <>{text.slice(0, at.index)}<b>{at[0]}</b></> : text;
};

/** Thẻ chỉ có một mục và mục đó trùng giờ: hai giờ đặt cạnh nhau, chạm ô nào là áp luôn giờ đó. */
function ClashCard({ m, p, o }: { m: Msg; p: Proposal; o: AgentOp }) {
  const data = useStore((s) => s.data);
  const free = useMemo(() => nextFree(data, o, othersOf(p, o)), [data, p, o]);
  const [issue, setIssue] = useState('');
  const [editing, setEditing] = useState(false);
  const otherRef = useRef<HTMLButtonElement>(null);
  const series = isSeriesOp(o);
  const timed = startOf(o) >= 0 && durationOf(o) !== undefined;
  const row = rowText(o);
  const changed = changedOf(o);
  const warnings = (x: AgentOp) => reasonsOf({ ...x, args: { ...x.args, conflicts: undefined } }, false);
  const other = warnings(o);
  const ofTime = other.filter((w) => /^(Trái điều|Ngoài khung|Giờ này)/.test(w)); // chỉ đúng với giờ đang trùng: ghi ở ô giờ đó
  const { ask, move, keep, drop } = clashQuestion(o, free !== null);
  const when = !timed ? '' : [fmtDuration(durationOf(o)!), series ? '' : dayLabel(dateOf(o)).toLowerCase()].filter(Boolean).join(', ');
  const sub = changed ? changed.sub : row.title === nameOf(o) ? row.sub : row.title; // không tách được thì giữ nguyên câu của máy chủ
  const answer = (act: () => string | null | void) => {
    const problem = act();
    if (problem) return setIssue(problem);
    approve(m, new Set([o.id]));
  };
  // giờ tự gõ: còn trùng hay sinh cảnh báo mới thì ở lại thẻ cho người dùng xem, không thì áp luôn
  const typed = (saved: boolean) => {
    setEditing(false);
    const now = saved ? useAssistant.getState().msgs.find((x) => x.id === m.id)?.proposal : undefined;
    const next = now?.ops.find((x) => x.id === o.id);
    if (now && next && !openClashes(now).includes(next) && warnings(next).every((w) => other.includes(w))) return approve(m, new Set([o.id]));
    otherRef.current?.focus({ preventScroll: true });
  };
  return (
    <div className="tro-hoi">
      <p>{[when, sub].filter(Boolean).join(' · ')}</p>
      {changed && <Changes list={changed.changes} />}
      {other.filter((r) => !ofTime.includes(r)).map((r) => (
        <p key={r} className="tro-why">
          {r}
        </p>
      ))}
      {free === null && (
        <p>
          {canShift(data, o) && (series ? 'Không có giờ nào trống ở mọi buổi. ' : 'Ngày này không còn giờ trống phù hợp. ')}
          {ask}
        </p>
      )}
      {issue && (
        <p role="alert" className="tro-why">
          {issue}
        </p>
      )}
      <div className="tro-gio">
        {free !== null && (
          <button type="button" className="u-btn u-btn--primary" onClick={() => answer(() => editSlot(m.id, o.id, shiftSlot(o, free)))}>
            <span>
              {withClock(move(free))}
              <small>{series ? 'Buổi nào cũng trống' : 'Giờ này đang trống'}</small>
            </span>
          </button>
        )}
        <button type="button" className="u-btn u-btn--quiet" onClick={() => answer(() => keepClash(m.id, o.id))}>
          <span>
            {withClock(keep)}
            {[clashText(o), ...ofTime].map((w) => (
              <small key={w} className="tro-why">
                {w.replace(/\.$/, '')}
              </small>
            ))}
          </span>
        </button>
      </div>
      <div className="tro-links">
        {canEditTime(o) && (
          <button ref={otherRef} type="button" className="tro-link" aria-expanded={editing} onClick={() => setEditing((x) => !x)}>
            Chọn giờ khác
          </button>
        )}
        <button type="button" className="tro-link" onClick={() => approve(m, new Set())}>
          {drop}
        </button>
      </div>
      {editing && <TimeEdit msgId={m.id} o={o} saveLabel={move(0).split(' ')[0]!} onDone={typed} />}
    </div>
  );
}

/** Các thay đổi, mỗi dòng một thứ: cũ → mới. */
function Changes({ list }: { list: readonly Change[] }) {
  return (
    <span className={'tro-doi' + (list.some((c) => c.label) ? ' co-ten' : '')}>
      {list.map((c, i) => (
        <span key={i}>
          {c.label && <em>{c.label}</em>}
          <span>
            {c.old && (
              <>
                <s>{c.old}</s>
                <i aria-label="thành">→</i>
              </>
            )}
            <strong>{c.now}</strong>
          </span>
        </span>
      ))}
    </span>
  );
}

/** Hai cách xử lý ngay dưới mục trùng giờ, khi thẻ còn mục khác. */
function ClashChoices({ msgId, p, o }: { msgId: number; p: Proposal; o: AgentOp }) {
  const data = useStore((s) => s.data);
  const free = useMemo(() => nextFree(data, o, othersOf(p, o)), [data, p, o]);
  return (
    <div className="tro-chon">
      {free === null && canShift(data, o) && <p>{isSeriesOp(o) ? 'Không có giờ nào trống ở mọi buổi.' : 'Ngày này không còn giờ trống phù hợp.'}</p>}
      {free !== null && (
        <button type="button" className="tro-link" onClick={() => editSlot(msgId, o.id, shiftSlot(o, free))}>
          Đổi sang {fmtClock(free)}
        </button>
      )}
      <button type="button" className="tro-link" onClick={() => keepClash(msgId, o.id)}>
        {keepLabel(o)}
      </button>
    </div>
  );
}

/** Mục dùng chỗ của việc ở mục khác: nói rõ vì sao tích hay bỏ mục này kéo theo mục kia. */
function needsText(p: Proposal, ids: readonly string[], on: boolean): string {
  const names = p.ops.filter((o) => ids.includes(o.id)).map((o) => {
    const title = (o.args.original as { title?: unknown } | undefined)?.title ?? o.args.title;
    const verb = o.args.discard === 'occurrence' ? 'bỏ buổi' : o.args.discard ? 'xóa' : o.type === 'move' ? 'dời' : 'bỏ giờ';
    return typeof title === 'string' ? `${verb} “${title}”` : rowText(o).title;
  }).join(', ');
  return on ? `Đi kèm ${names} để có chỗ trống.` : `Tích mục này là tích luôn ${names} để có chỗ trống.`;
}

function OpRow({ msgId, p, o, on, clash, day, needs = [], shared }: {
  msgId: number; p: Proposal; o: AgentOp; on: boolean; clash: boolean; day?: string; needs?: readonly string[]; shared?: ReturnType<typeof sharedOf>;
}) {
  const [editing, setEditing] = useState(false);
  const timeRef = useRef<HTMLButtonElement>(null);
  const labels = useStore((s) => s.data.labels);
  const changed = changedOf(o, (id) => labels.find((l) => l.id === id)?.name ?? '', shared);
  const { title, sub } = changed ?? rowText(o, shared);
  const gone = goneReason(p, o);
  const timed = startOf(o) >= 0 && durationOf(o) !== undefined;
  const optIn = needsOptIn(o) && !p.settled?.includes(o.id);
  const reasons = reasonsOf(o, !on);
  const time = timed && (
    <>
      {fmtClock(startOf(o))}
      <small>{fmtEndClock(startOf(o) + durationOf(o)!)}</small>
    </>
  );
  const dropped = !on && !optIn;
  return (
    <li className={'tro-row' + (timed ? '' : ' no-time') + (dropped || gone ? ' off' : '')}>
      {timed && (canEditTime(o) && !gone ? (
        <button ref={timeRef} type="button" className="tro-time" aria-expanded={editing} aria-label={`Đổi giờ ${title}, đang là ${range(o)}`} onClick={() => setEditing((x) => !x)}>
          {time}
        </button>
      ) : (
        <span className="tro-time">{time}</span>
      ))}
      <div className="tro-name">
        <TenViec ten={title} />
        {day && <span>{day}</span>}
        {!dropped && sub && <span>{sub}</span>}
        {!dropped && changed && <Changes list={changed.changes} />}
        {gone ? <span>Không duyệt được: {gone}.</span> : dropped && <span>{leftText(o)}</span>}
        {!gone && !dropped && reasons.map((r) => (
          <span key={r} className={o.type === 'remember' ? undefined : 'tro-why'}>
            {r}
          </span>
        ))}
        {!gone && needs.length > 0 && <span>{needsText(p, needs, on)}</span>}
        {!gone && !on && optIn && !clash && !isTwinPick(o) && <span>Tích nếu bạn đồng ý.</span>}
      </div>
      <button type="button" className="tro-tick" role="checkbox" aria-checked={on} aria-label={title} disabled={Boolean(gone)} onClick={() => (clash ? keepClash(msgId, o.id) : pickOps(msgId, [o.id], !on))}>
        <i>
          <Icon name="check" size={16} />
        </i>
      </button>
      {clash && !gone && !editing && <ClashChoices msgId={msgId} p={p} o={o} />}
      {editing && (
        <TimeEdit
          msgId={msgId}
          o={o}
          onDone={() => {
            setEditing(false);
            timeRef.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </li>
  );
}

/** Thẻ sau khi đã quyết: thu gọn còn kết quả và việc có thể làm tiếp. */
function DecidedCard({ m, p }: { m: Msg; p: Proposal }) {
  const nav = useNavigate();
  const undoable = useStore((s) => canUndoProposal(m.id, s.history.at(-1)?.onUndo));
  if (p.state !== 'applied') {
    const n = p.ops.length;
    return (
      <section className="tro-card small" aria-label="Đề xuất">
        <p>{p.state === 'undone' ? 'Đã hoàn tác, lịch trở lại như trước.' : `Đã bỏ qua ${n} đề xuất.`}</p>
        <div className="tro-links">
          <button type="button" className="tro-link" onClick={() => reopenProposal(m.id)}>
            Xem lại
          </button>
        </div>
      </section>
    );
  }
  const { heading, lines, day } = resultSummary(p);
  return (
    <section className="tro-card small" aria-label="Kết quả">
      <h2>{heading}</h2>
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
      {p.undoIssue && <p className="tro-why">{p.undoIssue}</p>}
      {(day || undoable) && (
        <div className="tro-links">
          {day && (
            <button
              type="button"
              className="tro-link"
              onClick={() => {
                useAssistant.getState().setPanel(false);
                nav(`/lich?v=d&date=${day}`);
              }}
            >
              Xem Lịch
            </button>
          )}
          {undoable && (
            <button type="button" className="tro-link" onClick={() => undoProposal(m.id)}>
              Hoàn tác
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function PendingCard({ m, p, inline }: { m: Msg; p: Proposal; inline: boolean }) {
  const tasks = useStore((s) => s.data.tasks);
  const memories = useStore((s) => s.data.memories);
  const series = useStore((s) => s.data.taskSeries);
  const newer = useAssistant((s) => hasNewerProposal(s.msgs, m));
  const stale = p.version !== snapshotVersion(tasks, memories.slice(0, MAX_MEMORIES), series);
  const data = useStore((s) => s.data);
  const chosen = chosenOf(p);
  const needs = needsOf(data, p);
  const clash = openClashes(p);
  const solo = soloClash(p);
  const rows = p.ops.filter((o) => o !== solo);
  const [open, setOpen] = useState(false);
  // mục cần chọn lúc thẻ hiện ra thì đứng yên trên cùng, kể cả khi đã xử lý xong
  const [first] = useState(() => new Set(rows.filter((o) => needsLook(o)).map((o) => o.id)));
  const { top, shown, hidden } = foldRows(rows, (o) => first.has(o.id) || clash.includes(o));
  const live = p.ops.filter((o) => !goneReason(p, o));
  const groups = groupByDay(open ? [...shown, ...hidden] : shown);
  const lastHidden = hidden.map(dateOf).sort().at(-1);
  const waiting = top.filter((o) => clash.includes(o) || !chosen.has(o.id));
  const topTitle = !waiting.length ? 'Bạn đã chọn' : waiting.every((o) => clash.includes(o)) ? 'Trùng giờ, cần bạn chọn' : 'Cần bạn xem và chọn';
  const notes = [
    rows.some((o) => canEditTime(o) && !goneReason(p, o)) ? 'Chạm vào giờ để đổi.' : '',
    stale && live.length && !solo ? STALE_NOTE : '',
  ].filter(Boolean).join(' ');
  const ref = useRef<HTMLElement>(null);
  const settledCount = p.settled?.length ?? 0;
  // chạm một nút xử lý trùng giờ thì nút đó biến mất: giữ focus trong thẻ cho người dùng bàn phím
  useEffect(() => {
    if (settledCount && document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
  }, [settledCount, clash.length]);
  return (
    <section ref={ref} tabIndex={-1} className="tro-card" aria-label="Đề xuất">
      <h2>{solo ? clashHeading(solo) : cardHeading(live)}</h2>
      {newer && live.length > 0 && <p className="tro-hint">{NEWER_PROPOSAL_NOTE}</p>}
      {solo && <ClashCard key={solo.id} m={m} p={p} o={solo} />}
      {top.length > 0 && (
        <div className="tro-group">
          <div className="tro-group-h">
            <h3>{topTitle}</h3>
          </div>
          <ul>
            {top.map((o) => (
              <OpRow key={o.id} msgId={m.id} p={p} o={o} on={chosen.has(o.id)} clash={clash.includes(o)} day={dateOf(o) && dayLabel(dateOf(o))} needs={needs.get(o.id)} />
            ))}
          </ul>
        </div>
      )}
      {groups.map(([key, ops]) => {
        const left = groupPickable(p, ops).filter((o) => !chosen.has(o.id));
        return (
          <div key={key} className="tro-group">
            <div className="tro-group-h">
              {(groups.length > 1 || top.length > 0 || key !== OTHER_GROUP) && <h3>{groupTitle(key, ops)}</h3>}
              {left.length > 1 && (
                <button type="button" className="tro-link" onClick={() => pickOps(m.id, left.map((o) => o.id), true)}>
                  Chọn cả {left.length} mục
                </button>
              )}
            </div>
            <ul>
              {ops.map((o) => (
                <OpRow key={o.id} msgId={m.id} p={p} o={o} on={chosen.has(o.id)} clash={clash.includes(o)} needs={needs.get(o.id)} shared={key === SERIES_GROUP ? sharedOf(ops) : undefined} />
              ))}
            </ul>
          </div>
        );
      })}
      {hidden.length > 0 && (
        <button type="button" className="tro-link tro-them" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
          {open ? 'Thu gọn' : `Xem ${hidden.length} ${nounOf(hidden)} còn lại${lastHidden ? `, tới ${dayLabel(lastHidden).toLowerCase()}` : ''}`}
        </button>
      )}
      {notes && <p className="tro-ghi">{notes}</p>}
      {inline && live.length > 0 && <DecideButtons m={m} />}
    </section>
  );
}

/** Thẻ đề xuất. `inline`: nút duyệt nằm trong thẻ (thẻ cũ, vì cặp nút cạnh vịt thuộc về thẻ mới nhất). */
export const ProposalCard = memo(function ProposalCard({ m, inline }: { m: Msg; inline: boolean }) {
  const p = m.proposal;
  if (!p) return null;
  return p.state === 'pending' ? <PendingCard m={m} p={p} inline={inline} /> : <DecidedCard m={m} p={p} />;
}, (a, b) => a.m.proposal === b.m.proposal && a.m.id === b.m.id && a.inline === b.inline);
