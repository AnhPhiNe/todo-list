import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../Icon';
import type { AgentOp } from '../../lib/agentClient';
import { APPLIED_TOAST, canUndoProposal, decideTogether, reopenProposal, undoProposal } from '../../lib/agentActions';
import { MOVED, SUPERSEDED, WITHDRAWN, selectionConflict } from '../../lib/agentOps';
import { snapshotVersion } from '../../lib/agentSnapshot';
import { canEditTime, canShift, chosenOf, durationOf, editSlot, keepClash, markClashes, nextFree, othersOf, pickOps, restoreOp } from '../../lib/proposalEdit';
import { needsOf, onlySatisfied, withNeeds, type Needs } from '../../lib/proposalLinks';
import { ALREADY_DONE } from '../../lib/proposalLive';
import { movedOutcomes } from '../../lib/proposalMerge';
import { cutText } from '../../lib/text';
import { fmtClock, fmtDuration, fmtEndClock } from '../../lib/time';
import { useAssistant, type Msg, type Proposal } from '../../store/assistant';
import { useStore } from '../../store/store';
import { MAX_MEMORIES } from '../../store/types';
import {
  OTHER_GROUP, SERIES_GROUP, STALE_NOTE,
  approveLabel, cardHeading, changedOf, clashHeading, clashQuestion, clashShort, conflictsOf, dateOf, dayLabel, foldRows, goneReason, groupByDay,
  groupPickable, groupTitle, isMemoryOp, isSeriesOp, isTwinPick, keepLabel, labelColor, leftText, nameOf, needsLook, needsOptIn, nounOf, openClashes,
  reasonsOf, resultSummary, rowText, sharedOf, soloClash, startOf,
} from './proposalParts';
import { Changes } from './Changes';
import { RichText } from './RichText';
import { TimeEdit } from './TimeEdit';
import { Duck } from '../duck/Duck';
import { TenViec } from '../../ui/TenViec';

/** Việc từ trước nhiều hơn chừng này thì thu gọn phần còn lại. */
const OLDER_SHOWN = 4;
const RESULT_SHOWN = 6;

/** Thẻ tự báo kết quả nên không cần thêm thông báo nổi che ô nhập. */
function quietApplied(run: () => void): void {
  run();
  const st = useStore.getState();
  if (st.toast?.message.startsWith(APPLIED_TOAST)) st.dismissToast();
}
const decide = (m: Msg, ids: Iterable<string>) => {
  const chosen = new Set(ids);
  quietApplied(() => decideTogether(m.id, new Map([[m.id, chosen]]), chosen.size > 0));
};

const live = (p: Proposal) => p.ops.filter((o) => !goneReason(p, o));
const range = (o: AgentOp) => `${fmtClock(startOf(o))} – ${fmtEndClock(startOf(o) + (durationOf(o) ?? 0))}`;
const isTimed = (o: AgentOp) => startOf(o) >= 0 && durationOf(o) !== undefined;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Tấm thẻ, có vịt đứng trên mép khi là thẻ cuối cuộc trò chuyện. */
function Tam({ vit, name, className = '', children, id }: { vit?: 'idle' | 'done'; name: string; className?: string; children: ReactNode; id?: number }) {
  const ref = useRef<HTMLElement>(null);
  // chạm một nút xử lý trùng giờ thì nút đó có thể biến mất: giữ focus trong thẻ cho người dùng bàn phím
  useEffect(() => {
    if (ref.current?.dataset.cham && document.activeElement === document.body) ref.current.focus({ preventScroll: true });
  });
  return (
    <div className={'tro-slot' + (vit ? ' co-vit' : '')} data-msg={id} data-dau={id}>
      {vit && <Duck state={vit} size={58} />}
      <section ref={ref} tabIndex={-1} className={'tro-card ' + className} aria-label={name} onClick={(e) => (e.currentTarget.dataset.cham = '1')}>
        {children}
      </section>
    </div>
  );
}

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
    decide(m, [o.id]);
  };
  // giờ tự gõ: còn trùng hay sinh cảnh báo mới thì ở lại thẻ cho người dùng xem, không thì áp luôn
  const typed = (saved: boolean) => {
    setEditing(false);
    const now = saved ? useAssistant.getState().msgs.find((x) => x.id === m.id)?.proposal : undefined;
    const next = now?.ops.find((x) => x.id === o.id);
    if (now && next && !openClashes(now).includes(next) && warnings(next).every((w) => other.includes(w))) return decide(m, [o.id]);
    otherRef.current?.focus({ preventScroll: true });
  };
  return (
    <div className="tro-hoi">
      <TenViec ten={nameOf(o)} />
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
          <button type="button" className="tro-o" onClick={() => answer(() => editSlot(m.id, o.id, shiftSlot(o, free)))}>
            {withClock(move(free))}
            <small>{series ? 'Buổi nào cũng trống' : 'Giờ này đang trống'}</small>
          </button>
        )}
        <button type="button" className="tro-o" onClick={() => answer(() => keepClash(m.id, o.id))}>
          {withClock(keep)}
          {[clashShort(o), ...ofTime].map((w) => (
            <small key={w} className="tro-why">
              {w.replace(/\.$/, '')}
            </small>
          ))}
        </button>
      </div>
      <div className="tro-links">
        {canEditTime(o) && (
          <button ref={otherRef} type="button" className="tro-link" aria-expanded={editing} onClick={() => setEditing((x) => !x)}>
            Chọn giờ khác
          </button>
        )}
        <button type="button" className="tro-link" onClick={() => decide(m, [])}>
          {drop}
        </button>
      </div>
      {editing && <TimeEdit msgId={m.id} o={o} saveLabel={move(0).split(' ')[0]!} onDone={typed} />}
    </div>
  );
}

/** Đổi lựa chọn của các mục trên một thẻ. */
type Pick = (ids: readonly string[], on: boolean) => void;

/**
 * Mục trùng giờ khi thẻ còn mục khác: hai ô giờ cạnh nhau, chạm ô nào chọn ô đó, chạm lại thì bỏ chọn. Ô giờ đang trùng luôn trả mục
 * về đúng bản Trợ lý đề xuất. `others`: các mục sẽ duyệt cùng.
 */
function ClashRow({ msgId, o, on, others, pick, head, day, onTouch }: {
  msgId: number; o: AgentOp; on: boolean; others: readonly AgentOp[]; pick: Pick; head?: string; day?: string; onTouch: () => void;
}) {
  const data = useStore((s) => s.data);
  const [given, setGiven] = useState(o);
  const [other, setOther] = useState<{ op: AgentOp; own: boolean } | null>(null);
  const [typed, setTyped] = useState(false);
  const [editing, setEditing] = useState(false);
  const [issue, setIssue] = useState('');
  const editRef = useRef<HTMLButtonElement>(null);
  const free = useMemo(() => (other ? null : nextFree(data, given, others)), [data, given, other, others]);
  const same = startOf(o) === startOf(given) && dateOf(o) === dateOf(given) && durationOf(o) === durationOf(given) && o.type === given.type;
  const stored = () => useAssistant.getState().msgs.find((m) => m.id === msgId)?.proposal?.ops.find((x) => x.id === o.id);
  // vừa tự nhập giờ: còn trùng thì hỏi lại với giờ mới, không thì chọn luôn
  useEffect(() => {
    if (!typed) return;
    setTyped(false);
    if (conflictsOf(o).length) {
      setGiven(o);
      setOther(null);
    } else {
      setOther({ op: o, own: true });
      pick([o.id], true);
    }
  }, [typed, o, pick]);
  const toFree = () => {
    onTouch();
    setIssue('');
    if (other) {
      if (on && !same) return pick([o.id], false);
      restoreOp(msgId, other.op);
    } else {
      const problem = editSlot(msgId, o.id, shiftSlot(given, free!));
      if (problem) return setIssue(problem);
      setOther({ op: stored()!, own: false });
    }
    pick([o.id], true);
  };
  const toGiven = () => {
    onTouch();
    setIssue('');
    if (on && same) return pick([o.id], false);
    restoreOp(msgId, given);
    keepClash(msgId, o.id);
    pick([o.id], true);
  };
  const changed = changedOf(given);
  const { sub } = changed ?? rowText(given);
  const warnings = reasonsOf({ ...given, args: { ...given.args, conflicts: undefined } }, false);
  const ofTime = warnings.filter((w) => /^(Trái điều|Ngoài khung|Giờ này)/.test(w));
  const span = (x: AgentOp, at: number) => `${fmtClock(at)} – ${fmtEndClock(at + (durationOf(x) ?? 0))}`;
  const freeAt = other ? startOf(other.op) : free;
  const link = canEditTime(o) && (
    <button
      ref={editRef}
      type="button"
      className="tro-link"
      aria-expanded={editing}
      aria-label={`Giờ khác cho ${nameOf(given)}`}
      onClick={() => {
        onTouch();
        setEditing((x) => !x);
      }}
    >
      Giờ khác
    </button>
  );
  return (
    <>
      {head && (
        <div className="tro-group-h">
          <h3>{head}</h3>
          {link}
        </div>
      )}
      <li className="tro-row tro-hai">
        <div className="tro-name">
          <TenViec ten={changed ? changed.title : nameOf(given)} />
          {day && <span>{day}</span>}
          {sub && <span>{sub}</span>}
          {changed && <Changes list={changed.changes} />}
          {warnings.filter((w) => !ofTime.includes(w)).map((w) => (
            <span key={w} className="tro-why">
              {w}
            </span>
          ))}
          {freeAt === null && canShift(data, given) && <span>{isSeriesOp(given) ? 'Không có giờ nào trống ở mọi buổi.' : 'Ngày này không còn giờ trống phù hợp.'}</span>}
        </div>
        {!head && link}
        <div className="tro-gio" role="group" aria-label={`Chọn giờ cho ${nameOf(given)}`}>
          {freeAt !== null && (
            <button type="button" className="tro-o" aria-pressed={on && !same} onClick={toFree}>
              {span(other?.op ?? given, freeAt)}
              <small>{other?.own ? 'Giờ bạn chọn' : isSeriesOp(given) ? 'Buổi nào cũng trống' : 'Đang trống'}</small>
            </button>
          )}
          <button type="button" className="tro-o" aria-pressed={on && same} onClick={toGiven}>
            {isTimed(given) ? range(given) : keepLabel(given)}
            {[clashShort(given), ...ofTime].map((w) => (
              <small key={w} className="tro-why">
                {w.replace(/\.$/, '')}
              </small>
            ))}
          </button>
        </div>
        {issue && (
          <p role="alert" className="tro-why">
            {issue}
          </p>
        )}
        {editing && (
          <TimeEdit
            msgId={msgId}
            o={o}
            onDone={(saved) => {
              setEditing(false);
              if (saved) setTyped(true);
              editRef.current?.focus({ preventScroll: true });
            }}
          />
        )}
      </li>
    </>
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

/** Một mục trên thẻ: giờ, tên, ô tích theo màu nhãn. `older`: mục từ thẻ trước, bỏ tích thì vẫn chờ chứ không mất. */
function OpRow({ msgId, p, o, on, day, needs = [], shared, pick, older = false }: {
  msgId: number; p: Proposal; o: AgentOp; on: boolean; day?: string; needs?: readonly string[]; shared?: ReturnType<typeof sharedOf>; pick: Pick; older?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const timeRef = useRef<HTMLButtonElement>(null);
  const data = useStore((s) => s.data);
  const changed = changedOf(o, (id) => data.labels.find((l) => l.id === id)?.name ?? '', shared);
  const { title, sub } = changed ?? rowText(o, shared);
  const gone = goneReason(p, o);
  const timed = isTimed(o);
  const optIn = needsOptIn(o) && !p.settled?.includes(o.id);
  const reasons = reasonsOf(o, !on);
  const time = timed && (
    <>
      {fmtClock(startOf(o))}
      <small>{fmtEndClock(startOf(o) + durationOf(o)!)}</small>
    </>
  );
  const dropped = !on && !optIn && !older;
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
        {gone ? <span>{gone === ALREADY_DONE ? 'Đã xong rồi, không cần duyệt.' : `Không duyệt được: ${gone}.`}</span> : dropped && <span>{leftText(o)}</span>}
        {!gone && !dropped && reasons.map((r) => (
          <span key={r} className={o.type === 'remember' ? undefined : 'tro-why'}>
            {r}
          </span>
        ))}
        {!gone && needs.length > 0 && <span>{needsText(p, needs, on)}</span>}
        {!gone && !on && optIn && !isTwinPick(o) && <span>Tích nếu bạn đồng ý.</span>}
      </div>
      <button type="button" className="tro-tick" role="checkbox" aria-checked={on} aria-label={title} disabled={Boolean(gone)} style={{ '--c': labelColor(data, o) } as object} onClick={() => pick([o.id], !on)}>
        <i>
          <Icon name="check" size={16} />
        </i>
      </button>
      {editing && (
        <TimeEdit
          msgId={msgId}
          o={o}
          onDone={(saved) => {
            setEditing(false);
            if (saved && older) pick([o.id], true);
            timeRef.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </li>
  );
}

const EMPTY: ReadonlySet<string> = new Set();
interface Side {
  m: Msg;
  p: Proposal;
  on: ReadonlySet<string>;
  clash: AgentOp[];
  needs: Needs;
  /** các mục đang chọn ở những thẻ xét trước nó */
  others: readonly AgentOp[];
  pick: Pick;
}

/**
 * Thẻ đang chờ duyệt: lời Trợ lý, các mục của câu trả lời mới nhất (`fresh`) rồi các mục chưa duyệt từ thẻ trước (`older`), một hàng nút
 * cho tất cả. Có đề xuất mới thì mục cũ để trống, chỉ duyệt khi người dùng tự tích; không chọn thì vẫn chờ. `done`: thẻ vừa duyệt xong,
 * thu còn một dòng ở đầu.
 */
export const WaitingCard = memo(function WaitingCard({ fresh, older, done, vit, locked = false }: {
  fresh?: Msg; older: readonly Msg[]; done?: Msg; vit?: 'idle' | 'done'; locked?: boolean;
}) {
  const data = useStore((s) => s.data);
  const [olderPicked, setOlderPicked] = useState<ReadonlySet<string>>(EMPTY);
  const [touched, setTouched] = useState<ReadonlySet<string>>(EMPTY);
  const [open, setOpen] = useState(false);
  const [olderOpen, setOlderOpen] = useState(false);
  const p = fresh?.proposal;
  const solo = p && !older.length ? soloClash(p) : undefined;
  const key = (m: Msg, o: { id: string } | string) => `${m.id}.${typeof o === 'string' ? o : o.id}`;

  const main: Side | undefined = fresh && p && {
    m: fresh, p, on: chosenOf(p), clash: openClashes(p), needs: needsOf(data, p), others: [], pick: (ids, on) => pickOps(fresh.id, ids, on),
  };
  const before = main ? live(p!).filter((o) => main.on.has(o.id)) : [];
  const sides = older.map((m): Side => {
    const others = [...before];
    const q = markClashes(data, m.proposal!, others);
    const clash = openClashes(q);
    const needs = needsOf(data, q);
    const wanted = main ? onlySatisfied(needs, live(q).map((o) => o.id).filter((id) => olderPicked.has(key(m, id)))) : chosenOf(m.proposal!);
    const on = new Set([...wanted].filter((id) => !clash.some((o) => o.id === id)));
    before.push(...q.ops.filter((o) => on.has(o.id)));
    const pick: Pick = !main ? (ids, yes) => pickOps(m.id, ids, yes) : (ids, yes) => setOlderPicked((was) => {
      const next = new Set(was);
      for (const id of yes ? withNeeds(needs, ids) : ids) next[yes ? 'add' : 'delete'](key(m, id));
      return next;
    });
    return { m, p: q, on, clash, needs, others, pick };
  });

  const asks = (s: Side, o: AgentOp) => s.clash.includes(o) || (touched.has(key(s.m, o)) && !goneReason(s.p, o));
  const clashRow = (s: Side, o: AgentOp, extra: { head?: string; day?: string } = {}) => (
    <ClashRow
      key={key(s.m, o)}
      msgId={s.m.id}
      o={o}
      on={s.on.has(o.id)}
      others={s === main ? othersOf(s.p, o) : s.others}
      pick={s.pick}
      onTouch={() => setTouched((x) => new Set(x).add(key(s.m, o)))}
      {...extra}
    />
  );

  // phần mới
  const mine = main && !solo ? p!.ops : [];
  const asking = main ? mine.filter((o) => asks(main, o)) : [];
  const rows = mine.filter((o) => !asking.includes(o));
  // mục cần xem lúc thẻ hiện ra thì đứng yên trên cùng, kể cả khi đã xử lý xong
  const [first] = useState(() => new Set(rows.filter(needsLook).map((o) => o.id)));
  const { top, shown, hidden } = foldRows(rows, (o) => first.has(o.id));
  const groups = groupByDay(open ? [...shown, ...hidden] : shown);
  const lastHidden = hidden.map(dateOf).sort().at(-1);
  const askDays = new Set(asking.map(dateOf));
  const askHead = askDays.size === 1 && dateOf(asking[0]!) ? `Chọn giờ cho ${dayLabel(dateOf(asking[0]!)).toLowerCase()}` : 'Chọn giờ';
  const row = (s: Side, o: AgentOp, extra: { day?: string; shared?: ReturnType<typeof sharedOf>; older?: boolean } = {}) => (
    <OpRow key={key(s.m, o)} msgId={s.m.id} p={s.p} o={o} on={s.on.has(o.id)} needs={s.needs.get(o.id)} pick={s.pick} {...extra} />
  );

  // phần chưa duyệt từ trước
  const past = sides.flatMap((s) => live(s.p).map((o) => ({ s, o })))
    .sort((a, b) => dateOf(a.o).localeCompare(dateOf(b.o)) || startOf(a.o) - startOf(b.o));
  const cut = past.length > OLDER_SHOWN + 1 && !olderOpen;
  const pastShown = cut ? past.filter(({ s, o }, i) => i < OLDER_SHOWN || asks(s, o) || needsLook(o)) : past;
  const pastLeft = sides.flatMap((s) => groupPickable(s.p, live(s.p)).filter((o) => !s.on.has(o.id)).map((o) => ({ s, o })));

  const all = [...(main ? live(p!) : []), ...past.map(({ o }) => o)];
  const count = (main?.on.size ?? 0) + sides.reduce((n, s) => n + s.on.size, 0);
  const conflict = [main, ...sides].map((s) => (s ? selectionConflict(s.p.ops, s.on, data.labels) : '')).find(Boolean);
  const stale = p && live(p).length > 0 && !solo && p.version !== snapshotVersion(data.tasks, data.memories.slice(0, MAX_MEMORIES), data.taskSeries);
  const settle = (yes: boolean) => quietApplied(() => decideTogether(
    fresh?.id,
    new Map([main, ...sides].flatMap((s) => (s ? [[s.m.id, yes ? s.on : new Set(live(s.p).map((o) => o.id))] as const] : []))),
    yes,
  ));
  const text = p && all.length ? fresh!.text : '';
  const heading = p ? (!live(p).length && p.ops.every((o) => goneReason(p, o) === ALREADY_DONE) ? 'Đã xong hết rồi' : solo ? clashHeading(solo) : cardHeading(live(p))) : 'Chưa duyệt từ trước';

  return (
    <Tam vit={vit} name={heading} id={fresh?.id} className={fresh?.tuNhap ? 'tu-nhap' : ''}>
      {done && <DoneLine m={done} />}
      {text ? (
        <div className="tro-loi">
          <RichText text={text} />
        </div>
      ) : (
        p && <h2>{heading}</h2>
      )}
      {solo && <ClashCard key={solo.id} m={fresh!} p={p!} o={solo} />}
      {main && asking.length > 0 && (
        <div className="tro-group">
          {asking.length > 1 && (
            <div className="tro-group-h">
              <h3>{askHead}</h3>
            </div>
          )}
          <ul>{asking.map((o) => clashRow(main, o, asking.length > 1 ? { day: askDays.size > 1 && dateOf(o) ? dayLabel(dateOf(o)) : '' } : { head: askHead }))}</ul>
        </div>
      )}
      {main && top.length > 0 && (
        <div className="tro-group">
          <div className="tro-group-h">
            <h3>{top.some((o) => !main.on.has(o.id)) ? 'Cần bạn xem và chọn' : 'Bạn đã chọn'}</h3>
          </div>
          <ul>{top.map((o) => row(main, o, { day: dateOf(o) && dayLabel(dateOf(o)) }))}</ul>
        </div>
      )}
      {main && groups.map(([k, ops]) => {
        const left = groupPickable(p!, ops).filter((o) => !main.on.has(o.id));
        return (
          <div key={k} className="tro-group">
            <div className="tro-group-h">
              {(groups.length > 1 || top.length > 0 || asking.length > 0 || past.length > 0 || k !== OTHER_GROUP) && <h3>{groupTitle(k, ops)}</h3>}
              {left.length > 1 && <PickAll n={left.length} noun="mục" onClick={() => main.pick(left.map((o) => o.id), true)} />}
            </div>
            <ul>{ops.map((o) => row(main, o, { shared: k === SERIES_GROUP ? sharedOf(ops) : undefined }))}</ul>
          </div>
        );
      })}
      {hidden.length > 0 && (
        <button type="button" className="tro-link tro-them" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
          {open ? 'Thu gọn' : `Xem ${hidden.length} ${nounOf(hidden)} còn lại${lastHidden ? `, tới ${dayLabel(lastHidden).toLowerCase()}` : ''}`}
        </button>
      )}
      {past.length > 0 && (
        <div className="tro-group">
          <div className="tro-group-h">
            <h3>Chưa duyệt từ trước</h3>
            {pastLeft.length > 1 && <PickAll n={pastLeft.length} noun={nounOf(pastLeft.map(({ o }) => o))} onClick={() => pastLeft.forEach(({ s, o }) => s.pick([o.id], true))} />}
          </div>
          <ul>
            {pastShown.map(({ s, o }) => {
              const day = dateOf(o) && !isSeriesOp(o) ? dayLabel(dateOf(o)) : '';
              return asks(s, o) ? clashRow(s, o, { day }) : row(s, o, { day, older: true });
            })}
          </ul>
          {past.length > OLDER_SHOWN + 1 && (olderOpen || pastShown.length < past.length) && (
            <button type="button" className="tro-link tro-them" aria-expanded={olderOpen} onClick={() => setOlderOpen((x) => !x)}>
              {olderOpen ? 'Thu gọn' : `Xem ${past.length - pastShown.length} ${nounOf(past.map(({ o }) => o))} còn lại`}
            </button>
          )}
        </div>
      )}
      {stale && <p className="tro-ghi">{STALE_NOTE}</p>}
      {all.length > 0 && !solo && (
        <div className="tro-decide">
          {conflict && (
            <p role="alert" className="tro-why">
              {conflict}
            </p>
          )}
          <button type="button" className="u-btn u-btn--quiet" disabled={locked} onClick={() => settle(false)}>
            {all.length > 1 ? 'Bỏ qua tất cả' : 'Bỏ qua'}
          </button>
          <button type="button" className="u-btn u-btn--primary" disabled={!count || Boolean(conflict) || locked} onClick={() => settle(true)}>
            {approveLabel(count, all.length, nounOf(all))}
          </button>
        </div>
      )}
    </Tam>
  );
}, (a, b) => a.fresh === b.fresh && a.done === b.done && a.vit === b.vit && a.locked === b.locked
  && a.older.length === b.older.length && a.older.every((m, i) => m === b.older[i]));

function PickAll({ n, noun, onClick }: { n: number; noun: string; onClick: () => void }) {
  return (
    <button type="button" className="tro-link" onClick={onClick}>
      Chọn cả {n} {noun}
    </button>
  );
}

const useUndoable = (m: Msg) => useStore((s) => canUndoProposal(m.id, s.history.at(-1)?.onUndo));

function Tick({ o }: { o?: AgentOp }) {
  const data = useStore((s) => s.data);
  return (
    <i className="tro-xong" style={{ '--c': o ? labelColor(data, o) : 'var(--acc)' } as object}>
      <Icon name="check" size={15} />
    </i>
  );
}

const undoButton = (m: Msg, className: string) => (
  <button type="button" className={className} onClick={() => undoProposal(m.id)}>
    Hoàn tác
  </button>
);
const reopenButton = (m: Msg, className: string) => (
  <button type="button" className={className} onClick={() => reopenProposal(m.id)}>
    Xem lại
  </button>
);
const closedText = (p: Proposal) => (p.state === 'undone' ? 'Đã hoàn tác, lịch trở lại như trước.' : `Đã bỏ qua ${p.ops.length} đề xuất.`);

/** Kết quả thu còn một dòng, đứng trên các mục cũ còn chờ. */
function DoneLine({ m }: { m: Msg }) {
  const p = m.proposal!;
  const undoable = useUndoable(m);
  if (p.state !== 'applied') {
    return (
      <div className="tro-vua">
        <p>{closedText(p)}</p>
        {reopenButton(m, 'tro-link')}
      </div>
    );
  }
  const { heading, lines } = resultSummary(p);
  const ok = (p.results ?? []).filter((r) => r.ok).map((r) => r.op);
  const one = ok.length === 1 && isTimed(ok[0]!) && dateOf(ok[0]!) ? ok[0]! : undefined;
  return (
    <div className="tro-vua" role="status">
      {ok.length > 0 && <Tick o={one} />}
      <div>
        <b>{heading}</b>
        {one && lines.length === 1 ? <span>{`${dayLabel(dateOf(one))}, ${range(one)}`}</span> : lines.map((l) => <span key={l}>{l}</span>)}
        {p.undoIssue && <span className="tro-why">{p.undoIssue}</span>}
      </div>
      {undoable && undoButton(m, 'tro-link')}
    </div>
  );
}

/** Thẻ sau khi đã quyết. Thẻ cuối kể từng việc đã làm; thẻ cũ hơn chỉ còn câu kết quả. */
export const DecidedCard = memo(function DecidedCard({ m, last, vit }: { m: Msg; last: boolean; vit?: 'idle' | 'done' }) {
  const nav = useNavigate();
  const undoable = useUndoable(m);
  const [open, setOpen] = useState(false);
  const p = m.proposal!;
  if (p.state !== 'applied') {
    return (
      <Tam vit={vit} name="Đề xuất" className="small">
        <p>{closedText(p)}</p>
        <div className="tro-sau">{reopenButton(m, 'u-btn u-btn--quiet')}</div>
      </Tam>
    );
  }
  const { heading, lines, day } = resultSummary(p);
  const ok = (p.results ?? []).filter((r) => r.ok).map((r) => r.op);
  const listed = last && p.ops.length > 1 ? ok : [];
  const groups = groupByDay(listed.length > RESULT_SHOWN + 1 && !open ? groupByDay(listed).flatMap(([, x]) => x).slice(0, RESULT_SHOWN) : listed);
  return (
    <Tam vit={vit} name="Kết quả" className="small">
      <h2>{heading}</h2>
      {groups.map(([k, ops]) => (
        <div key={k} className="tro-group">
          {(groups.length > 1 || k !== OTHER_GROUP) && <div className="tro-group-h"><h3>{groupTitle(k, ops)}</h3></div>}
          <ul>
            {ops.map((o) => (
              <li key={o.id} className="tro-kq">
                <Tick o={o} />
                <TenViec ten={isMemoryOp(o) || !isTimed(o) ? rowText(o).title : nameOf(o)} />
                {isTimed(o) && <span>{range(o)}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {listed.length > RESULT_SHOWN + 1 && (
        <button type="button" className="tro-link tro-them" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
          {open ? 'Thu gọn' : `Xem ${listed.length - RESULT_SHOWN} ${nounOf(listed)} còn lại`}
        </button>
      )}
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
      {p.undoIssue && <p className="tro-why">{p.undoIssue}</p>}
      {(undoable || (day && last)) && (
        <div className="tro-sau">
          {undoable && undoButton(m, 'u-btn u-btn--quiet')}
          {day && last && (
            <button
              type="button"
              className="u-btn u-btn--quiet"
              onClick={() => {
                useAssistant.getState().setPanel(false);
                nav(`/lich?v=d&date=${day}`);
              }}
            >
              Xem Lịch
            </button>
          )}
        </div>
      )}
    </Tam>
  );
});

/** Một câu thay cho thẻ cũ khi các mục của nó đã có chỗ khác: đang chờ hay đã quyết ở thẻ bên dưới. Rỗng: vẽ nguyên thẻ. */
export function movedText(msgs: readonly Msg[], m: Msg, waitingBelow: boolean): string {
  const p = m.proposal!;
  const names = (ops: readonly AgentOp[]) => (ops.length > 2 ? cap(`${ops.length} ${nounOf(ops)}`) : ops.map((o) => cutText(nameOf(o), 60)).join(' và '));
  if (waitingBelow) return `${names(live(p))} đang chờ ở thẻ bên dưới.`;
  const reasons = p.ops.map((o) => goneReason(p, o));
  const moved = p.ops.filter((o) => goneReason(p, o) === MOVED);
  if (moved.length && reasons.every(Boolean)) {
    const out = [...movedOutcomes(msgs, m.id).values()];
    const how = out.every((x) => x.state === 'applied' && x.ok) ? 'đã được duyệt' : out.every((x) => x.state === 'dismissed') ? 'đã được bỏ qua' : 'đã chuyển xuống';
    return `${names(moved)} ${how}${how === 'đã chuyển xuống' ? '' : ' ở'} thẻ bên dưới.`;
  }
  if (reasons.every((r) => r === SUPERSEDED)) return 'Đã thay bằng đề xuất mới bên dưới.';
  if (reasons.every((r) => r === WITHDRAWN)) return 'Trợ lý đã rút lại theo yêu cầu của bạn.';
  return '';
}
