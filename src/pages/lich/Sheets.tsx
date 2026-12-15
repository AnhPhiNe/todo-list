import { useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from '../../components/Icon';
import type { IconName } from '../../components/icons';
import { MoveRepeatEditor } from '../../components/RepeatPicker';
import { TaskForm } from '../../components/task-form/TaskForm';
import { addDays, fmtClock, fmtDateLong, fmtDuration, fmtDurationShort, WEEKDAY_NAME, WEEKDAY_SHORT, weekday, type IsoDate } from '../../lib/time';
import { fold, parseQuickAdd, quickTaskSchedule } from '../../lib/quickadd';
import { CAP, overlaps, type Ev } from '../../lib/calendar';
import { dayWord, fitTasks, freeGaps, hitsAt, isMissed, nextFreeIn, placeOptions } from '../../lib/lichModel';
import { displayLinkTitle } from '../../lib/taskLinks';
import { repeatSummary } from '../../store/repeat';
import { useStore } from '../../store/store';
import { Button, Input, Sheet } from '../../ui';
import type { Lich, Scope } from './useLich';

const QUICK_DURS = [15, 30, 45, 60, 90, 120];
const wk = (d: IsoDate) => WEEKDAY_SHORT[weekday(d)];
const dm = (d: IsoDate) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const endClock = (m: number) => (m >= 1440 ? '24:00' : fmtClock(m));

function Choice({ icon, title, hint, onClick, tone }: { icon?: IconName; title: ReactNode; hint?: ReactNode; onClick: () => void; tone?: 'danger' }) {
  return (
    <button type="button" className={'lc-choice' + (tone ? ' ' + tone : '')} onClick={onClick}>
      {icon && <Icon name={icon} />}
      <span>
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </span>
    </button>
  );
}

const focusBlock = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`.pg-lich .ev[data-id="${id}"]`)?.focus());

/* ---------- chi tiết một việc ---------- */
function DetailSheet({ L, id }: { L: Lich; id: string }) {
  const { api, data, td, now } = L;
  const t = L.tasksById.get(id);
  if (!t || t.date === undefined) return null;
  const close = () => api.setSheet(null);
  const timed = t.start !== undefined;
  const ev: Ev | null = timed ? { id: t.id, title: t.title, labelId: t.labelId, date: t.date, start: t.start!, duration: t.duration, done: t.status === 'done' } : null;
  const missed = ev ? isMissed(ev, td, now) : false;
  const live = ev ? L.isLive(ev) : false;
  const hit = ev && !ev.done ? L.blockedOn(t.date).filter((o) => o.id !== t.id && !o.done && overlaps(o, ev)) : [];
  const label = L.labelOf(t.labelId);
  const series = data.taskSeries?.find((s) => s.id === t.repeatSeriesId);
  const repeat = Boolean(series && t.repeatOn);
  const done = t.status === 'done';
  const subs = t.subtasks ?? [];
  const run = (fn: () => void) => () => {
    close();
    fn();
  };
  const heading = done ? 'Đã xong' : missed ? 'Việc bị lỡ' : live ? 'Đang diễn ra' : timed ? 'Việc' : 'Chưa có giờ';
  return (
    <Sheet
      open
      onClose={close}
      title={heading}
      footer={
        !done && (
          <Button icon="play" onClick={run(() => api.focus(t))}>
            Tập trung
          </Button>
        )
      }
    >
      <div className="lc-top" style={{ ['--c' as string]: label.color }}>
        <h3 className={done ? 'done' : undefined} title={t.title}>
          {t.title}
        </h3>
        <p className="lc-when">
          <span>{fmtDateLong(t.date, td)}</span>
          {ev && (
            <>
              {' · '}
              <span>{`${fmtClock(ev.start)}–${endClock(ev.start + ev.duration)}`}</span>
            </>
          )}
          {' · '}
          <span>{fmtDuration(t.duration)}</span>
        </p>
        <p className="lc-meta">
          <span className="lc-lab" title={label.name}>
            {label.name}
          </span>
          {series && (
            <span>
              <Icon name="repeat" /> {repeatSummary(series, t.repeatOn)}
            </span>
          )}
          {t.due && <span>Hạn {dayWord(t.due, td, wk(t.due))}</span>}
          {t.urgent && <span>Gấp</span>}
        </p>
        {hit.length > 0 && (
          <p className="lc-warn">
            <Icon name="flag" />
            Trùng với “{hit[0].title}” {fmtClock(hit[0].start)}–{endClock(hit[0].start + hit[0].duration)}
            {hit.length > 1 ? ` và ${hit.length - 1} việc khác` : ''}
          </p>
        )}
        {t.note && <p className="lc-note">{t.note}</p>}
      </div>
      <div className="lc-acts">
        {missed && !done && <Choice icon="clock" title="Dời vào giờ trống" onClick={run(() => api.rescueOne(t.id))} />}
        {timed && <Choice icon="arrow" title="Dời…" onClick={() => api.setSheet({ k: 'move', id: t.id })} />}
        <Choice icon="check" title={done ? 'Mở lại' : 'Hoàn thành'} onClick={run(() => api.toggleDone(t.id))} />
        {hit.length > 0 && <Choice icon="chevD" title="Đẩy việc sau xuống" onClick={run(() => api.pushDown(t.id))} />}
        <Choice icon="inbox" title="Về chưa xếp giờ" onClick={() => api.unplace(t.id) && close()} />
        <Choice icon="pen" title="Sửa chi tiết" onClick={() => api.setSheet({ k: 'edit', id: t.id })} />
        <Choice icon="trash" tone="danger" title={repeat && !done ? 'Xóa…' : 'Xóa'} onClick={() => api.remove(t.id)} />
      </div>
      <details className="lc-more">
        <summary>
          <span>Thêm tùy chọn</span>
          <Icon name="chevD" />
        </summary>
        <div className="lc-acts">
          <Choice icon="layers" title="Nhân bản sang mai" onClick={run(() => api.duplicate(t.id))} />
          {timed && !repeat && <Choice icon="later" title="Bỏ giờ, giữ ngày" onClick={() => api.unplace(t.id, true) && close()} />}
          {repeat && series && <Choice icon="repeat" title="Dừng lặp" onClick={run(() => useStore.getState().stopRepeat(series.id))} />}
          {repeat && !done && <Choice icon="x" title="Bỏ qua kỳ này" onClick={run(() => useStore.getState().removeTask(t.id))} />}
        </div>
        <p className="lc-cl">Nhãn</p>
        <div className="lc-chips" role="group" aria-label="Đổi nhãn nhanh">
          {data.labels.map((lb) => (
            <button
              key={lb.id}
              type="button"
              className={'lc-chip' + (lb.id === t.labelId ? ' on' : '')}
              aria-pressed={lb.id === t.labelId}
              style={{ ['--c' as string]: lb.color }}
              title={lb.name}
              onClick={() => api.setLabel(t.id, lb.id)}
            >
              <i />
              <span>{lb.name}</span>
            </button>
          ))}
        </div>
        <p className="lc-cl">Thời lượng</p>
        <div className="lc-chips" role="group" aria-label="Đổi thời lượng nhanh">
          {QUICK_DURS.filter((m) => (t.start ?? 0) + m <= 1440).map((m) => (
            <button
              key={m}
              type="button"
              className={'lc-chip' + (m === t.duration ? ' on' : '')}
              aria-pressed={m === t.duration}
              onClick={() => {
                if (m !== t.duration) api.moveTo(t.id, t.date!, t.start ?? 0, { duration: m });
              }}
            >
              {fmtDurationShort(m)}
            </button>
          ))}
        </div>
        {subs.length > 0 && (
          <div className="lc-subs">
            <h4>Các bước nhỏ · {subs.filter((s) => s.done).length}/{subs.length}</h4>
            {subs.map((s) => (
              <button key={s.id} type="button" role="checkbox" aria-checked={s.done} className={'lc-sub' + (s.done ? ' done' : '')} onClick={() => api.toggleSubtask(t.id, s.id)}>
                <span aria-hidden="true">{s.done ? '✓' : ''}</span>
                {s.title}
              </button>
            ))}
          </div>
        )}
        {(t.links ?? []).map((lk, i) => (
          <a key={i} className="lc-link" href={lk.url} target="_blank" rel="noopener noreferrer">
            <Icon name="link" /> {displayLinkTitle(lk)}
          </a>
        ))}
        {repeat && <MoveRepeatEditor key={t.id} taskId={t.id} onDone={close} />}
      </details>
      <p className="lc-tip">Mẹo: chọn khối rồi dùng phím mũi tên để dời 15 phút hoặc một ngày. Shift cộng mũi tên lên xuống để đổi thời lượng.</p>
    </Sheet>
  );
}

/* ---------- Dời… (không cần kéo) ---------- */
function MoveSheet({ L, id }: { L: Lich; id: string }) {
  const { api, td, now } = L;
  const t = L.tasksById.get(id);
  if (!t?.date || t.start === undefined) return null;
  const close = () => api.setSheet(null);
  const go = (date: IsoDate, start: number) => {
    close();
    api.moveTo(id, date, start, { focus: true });
  };
  const others = L.blockedOn(t.date).filter((e) => e.id !== id);
  const gaps = freeGaps(others, t.date, td, now).filter((g) => g.end - g.start >= t.duration).slice(0, 4);
  const base = t.date < td ? td : t.date;
  const nf = nextFreeIn(L.blockedOn(base).filter((e) => e.id !== id), base, td, now, t.duration);
  const tm = addDays(base, 1);
  const rows: Array<[IconName, string, number, number]> = [
    ['chevU', 'Sớm 15 phút', 0, -15],
    ['chevD', 'Muộn 15 phút', 0, 15],
    ['chevL', 'Hôm trước', -1, 0],
    ['chevR', 'Hôm sau', 1, 0],
  ];
  return (
    <Sheet open onClose={close} title="Dời việc">
      <p className="lc-of" title={t.title}>
        {t.title}
      </p>
      <div className="lc-grid2">
        {rows.map(([ic, label, dd, mm]) => (
          <button key={label} type="button" className="lc-pill" onClick={() => go(addDays(t.date!, dd), Math.max(0, Math.min(1440 - t.duration, t.start! + mm)))}>
            <Icon name={ic} />
            {label}
          </button>
        ))}
      </div>
      <h4 className="lc-h">Giờ trống</h4>
      <div className="lc-slots">
        {gaps.length ? (
          gaps.map((g) => (
            <button key={g.start} type="button" className="lc-slot" onClick={() => go(t.date!, g.start)}>
              {fmtClock(g.start)}–{fmtClock(g.start + t.duration)}
            </button>
          ))
        ) : (
          <p className="lc-quiet">Ngày này không còn khoảng trống đủ {fmtDuration(t.duration)}.</p>
        )}
      </div>
      <h4 className="lc-h">Nhanh</h4>
      <div className="lc-acts">
        {nf !== null && <Choice icon="clock" title="Giờ trống kế tiếp" hint={`${dayWord(base, td, wk(base))} ${fmtClock(nf)}`} onClick={() => go(base, nf)} />}
        <Choice icon="sun" title="Dời sang mai" hint={`${dayWord(tm, td, wk(tm))}, giữ giờ ${fmtClock(t.start)}`} onClick={() => go(tm, t.start!)} />
      </div>
    </Sheet>
  );
}

/* ---------- ô gõ một câu: dùng chung cho bảng Thêm việc và bảng Có … ---------- */
/**
 * Một ô gõ, một nút chính "Thêm lúc HH:MM". Nhịp đọc câu bằng parseQuickAdd (tên, #nhãn, thời lượng, hạn, Gấp, nhắc, lặp):
 * câu có giờ hoặc ngày thì dùng giờ, ngày đó; không thì dùng ngày, giờ của khung. Thêm xong là một bước hoàn tác.
 */
function QuickAddForm({ L, date, start, duration, inputRef }: { L: Lich; date: IsoDate; start: number; duration?: number; inputRef: RefObject<HTMLInputElement | null> }) {
  const { api, td, now, data } = L;
  const [text, setText] = useState('');
  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text, { today: td, labels: data.labels, now }) : null), [text, td, now, data.labels]);
  // câu chỉ có giờ ("lúc 20h") được hiểu là hôm nay: khi khung ở ngày khác thì giữ ngày của khung, trừ khi người gõ nói rõ "hôm nay"
  const at = parsed?.date && (parsed.date !== td || date === td || /\bhom nay\b/.test(fold(text))) ? parsed.date : date;
  const from = parsed?.start ?? start;
  const fit = Math.max(5, Math.min(duration ?? 30, 1440 - from));
  const dur = parsed?.duration ?? fit;
  const issue = parsed?.title ? quickTaskSchedule({ ...parsed, duration: dur }, at, from).issue : undefined;
  const hit = parsed?.title && !parsed.repeat && !issue ? hitsAt(L.blockedOn(at), { id: '', date: at, start: from, duration: dur }) : [];
  const ok = Boolean(parsed?.title) && !issue;
  const label = L.labelOf(parsed?.labelId ?? 'canhan');
  const submit = () => {
    if (!parsed || !ok) return;
    if (api.addQuick(parsed, at, from, dur)) api.setSheet(null);
  };
  const details = () =>
    api.openDraftAt(
      { date: at, start: Math.min(from, 1435), duration: Math.min(dur, 1440 - Math.min(from, 1435)) },
      false,
      text.trim()
        ? { title: parsed?.title || text.trim(), ...(parsed?.labelId ? { labelId: parsed.labelId } : {}), ...(parsed?.urgent ? { urgent: true } : {}), ...(parsed?.due ? { due: parsed.due } : {}) }
        : undefined,
    );
  return (
    <div className="lc-qa">
      <div className="lc-qa-row">
        <Input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onEnter={submit}
          placeholder="Ví dụ: Ôn từ vựng 30 phút"
          aria-label="Tên việc"
          autoComplete="off"
          maxLength={300}
          enterKeyHint="done"
          {...(issue ? { 'aria-invalid': true } : {})}
        />
        <Button disabled={!ok} onClick={submit}>
          {at !== date ? `Thêm vào ${wk(at)} ${dm(at)} ${fmtClock(from)}` : `Thêm lúc ${fmtClock(from)}`}
        </Button>
      </div>
      {parsed?.title && (
        <p className="lc-prev" aria-live="polite">
          <span className="lc-lab" style={{ ['--c' as string]: label.color }}>
            <i />
            {parsed.newLabel && !parsed.labelId ? `Nhãn mới: ${parsed.newLabel}` : label.name}
            {parsed.guessed ? ' · đoán' : ''}
          </span>
          <span>{fmtDuration(dur)}</span>
          {parsed.repeat && (
            <span>
              <Icon name="repeat" /> {repeatSummary(parsed.repeat)}
            </span>
          )}
          {parsed.due && <span>Hạn {dayWord(parsed.due, td, wk(parsed.due))}</span>}
          {parsed.urgent && <span>Gấp</span>}
        </p>
      )}
      {issue && (
        <p className="lc-clash" role="alert">
          {issue}
        </p>
      )}
      {hit.length > 0 && (
        <p className="lc-clash">
          <Icon name="flag" />
          Đè lên “{hit[0].title}”
          {hit.length > 1 ? ` và ${hit.length - 1} việc khác` : ''}
        </p>
      )}
      <Button variant="text" className="lc-qa-more" onClick={details}>
        Thêm chi tiết…
      </Button>
      <p className="lc-quiet">
        {WEEKDAY_NAME[weekday(at)]} {dm(at)}. Nhịp hiểu thời lượng trong câu, mặc định {fmtDuration(fit)}.
      </p>
    </div>
  );
}

/* ---------- Thêm việc: chạm lưới, phím N, kéo một khoảng ---------- */
function AddSheet({ L, date, start, duration }: { L: Lich; date: IsoDate; start: number; duration?: number }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Sheet open onClose={() => L.api.setSheet(null)} title="Thêm việc" initialFocus={inputRef}>
      <QuickAddForm L={L} date={date} start={start} duration={duration} inputRef={inputRef} />
    </Sheet>
  );
}

/* ---------- khung trống: việc vừa khít, hoặc thêm việc mới ngay tại đó ---------- */
function FreeSheet({ L, date, s, e }: { L: Lich; date: IsoDate; s: number; e: number }) {
  const { api, td } = L;
  const fit = fitTasks(L.tray, e - s);
  const inputRef = useRef<HTMLInputElement>(null);
  const close = () => api.setSheet(null);
  return (
    <Sheet open onClose={close} title={`Có ${fmtDuration(e - s)}`} initialFocus={fit.length ? undefined : inputRef}>
      <p className="lc-lead">
        {fmtDateLong(date, td)} · {e >= 1440 ? `${fmtClock(s)} đến hết ngày` : `${fmtClock(s)}–${fmtClock(e)}`}.{' '}
        {fit.length ? `${fit.length} việc chưa xếp giờ vừa khít khoảng này.` : 'Chưa có việc nào vừa. Thêm việc mới vào đây, hoặc để trống mà nghỉ.'}
      </p>
      {fit.length > 0 && (
        <ul className="lc-fit">
          {fit.slice(0, 6).map((t) => (
            <li key={t.id}>
              <button
                type="button"
                style={{ ['--c' as string]: L.labelOf(t.labelId).color }}
                onClick={() => {
                  close();
                  api.place(t.id, date, s);
                }}
              >
                <span>
                  <b>{t.title}</b>
                  <small>
                    {fmtDuration(t.duration)}
                    {t.due ? ` · hạn ${dayWord(t.due, td, wk(t.due))}` : ''}
                    {t.urgent ? ' · gấp' : ''}
                  </small>
                </span>
                <em>{fmtClock(s)}</em>
              </button>
            </li>
          ))}
        </ul>
      )}
      <QuickAddForm L={L} date={date} start={s} duration={Math.min(30, e - s)} inputRef={inputRef} />
    </Sheet>
  );
}

/* ---------- Nhịp gợi ý giờ cho một việc ---------- */
function PlaceSheet({ L, id }: { L: Lich; id: string }) {
  const { api, td, now, data } = L;
  const t = L.tasksById.get(id);
  const opts = useMemo(() => (t ? placeOptions(t, data.tasks, L.busyBlocks, td, now) : []), [t, data.tasks, L.busyBlocks, td, now]);
  if (!t) return null;
  const close = () => api.setSheet(null);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return (
    <Sheet
      open
      onClose={close}
      title="Xếp giờ"
      footer={
        <Button variant="quiet" icon="pen" onClick={() => api.setSheet({ k: 'edit', id, schedule: td })}>
          Chọn giờ khác
        </Button>
      }
    >
      <p className="lc-lead">
        <b>{t.title}</b> · {fmtDuration(t.duration)}
        {t.due ? ` · hạn ${dayWord(t.due, td, wk(t.due))}` : ''}
      </p>
      <h4 className="lc-h">Nhịp gợi ý</h4>
      <div className="lc-acts">
        {opts.map((o) => (
          <Choice
            key={`${o.date}${o.start}`}
            icon="clock"
            title={`${cap(dayWord(o.date, td, wk(o.date)))} ${fmtClock(o.start)}–${fmtClock(o.start + t.duration)}`}
            hint={o.dense ? 'Ngày này sẽ hơi dày' : 'Còn rộng, vừa sức'}
            onClick={() => {
              close();
              api.place(id, o.date, o.start);
            }}
          />
        ))}
        {!opts.length && <p className="lc-quiet">Bốn ngày tới đã khá đầy. Chọn giờ khác hoặc nhẹ bớt một ngày trước.</p>}
      </div>
    </Sheet>
  );
}

/* ---------- khay chưa xếp giờ (mobile) ---------- */
export function TrayList({ L }: { L: Lich }) {
  const { api, td, tray } = L;
  if (!tray.length) return <p className="emptyTray">Mọi việc đã có giờ. Mặt hồ phẳng lặng.</p>;
  return (
    <ul className="trayList">
      {tray.map((t) => (
        <li
          key={t.id}
          className="ti"
          data-tray={t.id}
          style={{ ['--c' as string]: L.labelOf(t.labelId).color }}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            L.begin(e, { k: 'tr', id: t.id });
          }}
        >
          <span className="tiBody">
            <b>{t.title}</b>
            <small>
              {t.date ? `${dayWord(t.date, td, wk(t.date))} · ` : ''}
              {fmtDuration(t.duration)}
              {t.due ? ` · hạn ${dayWord(t.due, td, wk(t.due))}` : ''}
              {t.urgent ? ' · gấp' : ''}
            </small>
          </span>
          <button type="button" className="ti-b" aria-label={`Sửa “${t.title}”`} onClick={() => api.setSheet({ k: 'edit', id: t.id })}>
            <Icon name="pen" />
          </button>
          <button type="button" className="ti-b txt" aria-label={`Xếp giờ “${t.title}”`} onClick={() => api.setSheet({ k: 'place', id: t.id })}>
            Xếp
          </button>
        </li>
      ))}
    </ul>
  );
}

function TraySheet({ L }: { L: Lich }) {
  return (
    <Sheet open onClose={() => L.api.setSheet(null)} title="Chưa xếp giờ">
      <p className="lc-quiet">Bấm Xếp để Nhịp gợi ý giờ, hoặc kéo một việc vào lưới.</p>
      <TrayList L={L} />
    </Sheet>
  );
}

/* ---------- trùng giờ khi thả ---------- */
function ClashSheet({ L, s }: { L: Lich; s: Extract<NonNullable<Lich['sheet']>, { k: 'clash' }> }) {
  const { api, td, now } = L;
  const t = L.tasksById.get(s.id);
  if (!t) return null;
  const h = s.hit[0];
  const close = () => api.setSheet(null);
  const inTray = t.start === undefined;
  const move = (date: IsoDate, start: number) => (inTray ? api.place(t.id, date, start) : api.moveTo(t.id, date, start));
  const free = nextFreeIn(L.blockedOn(s.date).filter((e) => e.id !== t.id), s.date, td, now, t.duration, s.start);
  return (
    <Sheet open onClose={close} title="Trùng giờ" footer={<Button variant="text" onClick={close}>Hủy, để như cũ</Button>}>
      <p className="lc-lead">
        “{t.title}” lúc {fmtClock(s.start)}–{endClock(s.start + t.duration)} sẽ đè lên <b>“{h.title}”</b> ({fmtClock(h.start)}–{endClock(h.start + h.duration)}).
      </p>
      <div className="lc-acts">
        <Choice
          icon="chevD"
          title="Đẩy việc sau xuống"
          hint={`“${h.title}” bắt đầu lúc ${fmtClock(s.start + t.duration)}`}
          onClick={() => {
            close();
            api.placeAndPush(t.id, s.date, s.start);
          }}
        />
        <Choice
          icon="layers"
          title="Giữ cả hai"
          hint="Hai việc cùng giờ, chọn việc làm trước sau"
          onClick={() => {
            close();
            move(s.date, s.start);
          }}
        />
        <Choice
          icon="clock"
          title="Đặt vào giờ trống gần nhất"
          hint={free !== null ? fmtClock(free) : 'Không còn chỗ trong ngày'}
          onClick={() => {
            if (free === null) return;
            close();
            move(s.date, free);
          }}
        />
      </div>
    </Sheet>
  );
}

/* ---------- việc lặp: hỏi phạm vi ---------- */
function ScopeSheet({ L, s }: { L: Lich; s: Extract<NonNullable<Lich['sheet']>, { k: 'scope' }> }) {
  const t = L.tasksById.get(s.id);
  if (!t) return null;
  const series = L.data.taskSeries?.find((x) => x.id === t.repeatSeriesId);
  const close = () => L.api.setSheet(null);
  const pick = (scope: Scope) => {
    close();
    s.run(scope);
  };
  return (
    <Sheet open onClose={close} title="Việc lặp lại" footer={<Button variant="text" onClick={close}>Hủy</Button>}>
      <p className="lc-lead">
        <b>{t.title}</b>
        {series ? ` (${repeatSummary(series, t.repeatOn)})` : ''}. {s.what} cho:
      </p>
      <div className="lc-acts">
        <Choice icon="cal" title="Chỉ buổi này" hint={`${fmtDateLong(t.date ?? '', L.td)}`} onClick={() => pick('one')} />
        <Choice icon="repeat" title="Từ buổi này trở đi" hint="Các buổi sau đổi theo" onClick={() => pick('future')} />
      </div>
    </Sheet>
  );
}

/* ---------- nhẹ bớt một ngày quá sức ---------- */
function LightenSheet({ L, date }: { L: Lich; date: IsoDate }) {
  const plan = L.lightenFor(date);
  const [off, setOff] = useState<Set<string>>(new Set());
  const close = () => L.api.setSheet(null);
  const { td } = L;
  if (plan.load <= CAP)
    return (
      <Sheet open onClose={close} title={`Sức chứa ${dayWord(date, td, wk(date))}`}>
        <p className="lc-lead">
          Đã xếp {fmtDuration(plan.load)} trên {fmtDuration(CAP)}. Còn khoảng {fmtDuration(CAP - plan.load)} cho việc mới, vừa sức.
        </p>
        <p className="lc-quiet">Sức chứa mặc định 8 giờ, chỉnh được trong Cài đặt.</p>
      </Sheet>
    );
  const picked = plan.pick.filter((t) => !off.has(t.id));
  return (
    <Sheet
      open
      onClose={close}
      title={`Nhẹ bớt ${dayWord(date, td, wk(date))}`}
      footer={
        <>
          <Button
            disabled={!picked.length}
            onClick={() => {
              close();
              L.api.lighten(picked.map((t) => t.id), plan.to);
            }}
          >
            Dời sang {dayWord(plan.to, td, wk(plan.to))}
          </Button>
          <Button variant="text" onClick={close}>
            Giữ nguyên
          </Button>
        </>
      }
    >
      <p className="lc-lead">
        Đã xếp <b>{fmtDuration(plan.load)}</b>, quá sức chứa {fmtDuration(plan.load - CAP)}. Dời vài việc sang <b>{dayWord(plan.to, td, wk(plan.to))}</b>
        {plan.toLoad > 0 && ` (hiện ${fmtDuration(plan.toLoad)})`} nhé?
      </p>
      <ul className="lc-pick">
        {plan.pick.map((t) => (
          <li key={t.id}>
            <label>
              <input
                type="checkbox"
                checked={!off.has(t.id)}
                onChange={() =>
                  setOff((o) => {
                    const n = new Set(o);
                    if (n.has(t.id)) n.delete(t.id);
                    else n.add(t.id);
                    return n;
                  })
                }
              />
              <span>
                <b>{t.title}</b>
                <small>
                  {fmtClock(t.start!)} · {fmtDuration(t.duration)}
                </small>
              </span>
            </label>
          </li>
        ))}
        {!plan.pick.length && <p className="lc-quiet">Không còn việc nào dời được (việc lặp và việc đang làm giữ nguyên).</p>}
      </ul>
    </Sheet>
  );
}

/* ---------- gom lại ---------- */
export function LichSheets({ L }: { L: Lich }) {
  const s = L.sheet;
  if (!s) return null;
  switch (s.k) {
    case 'detail':
      return <DetailSheet key={s.id} L={L} id={s.id} />;
    case 'move':
      return <MoveSheet L={L} id={s.id} />;
    case 'add':
      return <AddSheet key={`${s.date}${s.start}${s.duration ?? ''}`} L={L} date={s.date} start={s.start} duration={s.duration} />;
    case 'free':
      return <FreeSheet L={L} date={s.date} s={s.s} e={s.e} />;
    case 'place':
      return <PlaceSheet L={L} id={s.id} />;
    case 'tray':
      return <TraySheet L={L} />;
    case 'clash':
      return <ClashSheet L={L} s={s} />;
    case 'scope':
      return <ScopeSheet L={L} s={s} />;
    case 'lighten':
      return <LightenSheet L={L} date={s.date} />;
    case 'edit':
      return (
        <TaskForm
          key={s.id + (s.schedule ?? '')}
          taskId={s.id}
          {...(s.schedule ? { schedule: { date: s.schedule }, focusSchedule: true } : {})}
          onClose={() => L.api.setSheet(null)}
        />
      );
  }
}

