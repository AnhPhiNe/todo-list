import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
import { NewLabelSheet } from '../../components/NewLabelSheet';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { Button, Input, Sheet } from '../../ui';
import { LichMobileAdd } from './MobileAdd';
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
  const mobile = useMedia(MOBILE_Q);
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
  const moreBlock = (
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
              {lb.id === t.labelId && (
                <svg className="lc-tick" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7" />
                </svg>
              )}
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
  );
  const kicker = repeat && !done ? 'Việc lặp' : heading;
  if (mobile) {
    const range = ev ? `${fmtClock(ev.start)}–${endClock(ev.start + ev.duration)}` : '';
    const shortLab = label.name.length > 18 ? `${label.name.slice(0, 16)}…` : label.name;
    const meta = [ev ? range : fmtDateLong(t.date, td), shortLab, repeat && series ? repeatSummary(series, t.repeatOn) : fmtDurationShort(t.duration)].join(' · ');
    return (
      <Sheet open onClose={close} title={kicker} className="lc-menu-m">
        <h3 className={'lc-mname' + (done ? ' done' : '')} title={t.title}>{t.title}</h3>
        <p className="lc-mmeta">{meta}</p>
        {hit.length > 0 && (
          <p className="lc-mflag">
            <Icon name="flag" />
            <span>Trùng giờ với “{hit[0].title}” {fmtClock(hit[0].start)}{hit.length > 1 ? ` và ${hit.length - 1} việc khác` : ''}</span>
          </p>
        )}
        {hit.length > 0 && (
          <button type="button" className="lc-mbig" onClick={run(() => api.pushDown(t.id))}>
            <Icon name="chevD" />
            Đẩy việc sau xuống
          </button>
        )}
        {missed && !done && (
          <button type="button" className="lc-mbig" onClick={run(() => api.rescueOne(t.id))}>
            <Icon name="clock" />
            Dời vào giờ trống
          </button>
        )}
        <div className="lc-m3">
          {timed && <button type="button" onClick={() => api.setSheet({ k: 'move', id: t.id })}><Icon name="arrow" />Dời…</button>}
          <button type="button" onClick={run(() => api.toggleDone(t.id))}><Icon name="check" />{done ? 'Mở lại' : 'Xong'}</button>
          {!done && <button type="button" onClick={run(() => api.focus(t))}><Icon name="play" />Tập trung</button>}
        </div>
        <div className="lc-opts">
          {timed && (
            <button type="button" className="lc-opt" onClick={() => api.unplace(t.id) && close()}>
              <Icon name="inbox" />
              <span className="l">Về chưa xếp giờ</span>
            </button>
          )}
          <button type="button" className="lc-opt" onClick={() => api.setSheet({ k: 'edit', id: t.id })}>
            <Icon name="pen" />
            <span className="l">Sửa chi tiết</span>
            <Icon name="chevR" />
          </button>
          <button type="button" className="lc-opt danger" onClick={() => api.remove(t.id)}>
            <Icon name="trash" />
            <span className="l">{repeat && !done ? 'Xóa…' : 'Xóa'}</span>
            <Icon name="chevR" />
          </button>
        </div>
        {moreBlock}
      </Sheet>
    );
  }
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
      {moreBlock}
      <p className="lc-tip">Mẹo: chọn khối rồi dùng phím mũi tên để dời 15 phút hoặc một ngày. Shift cộng mũi tên lên xuống để đổi thời lượng.</p>
    </Sheet>
  );
}

/* ---------- Dời… (không cần kéo) ---------- */
function MoveSheet({ L, id }: { L: Lich; id: string }) {
  const { api, td, now } = L;
  const mobile = useMedia(MOBILE_Q);
  const [more, setMore] = useState(false);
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
  if (mobile && !more) {
    // điện thoại (mockup mobile-goi ?s=doi): một danh sách 5 lựa chọn có giá trị bên phải; sớm/muộn 15 phút, hôm trước/sau nằm ở "Chọn giờ khác…"
    const at = (d: IsoDate, m: number) => (d === td ? fmtClock(m) : `${dayWord(d, td, wk(d))} ${fmtClock(m)}`);
    const ahead = base === td ? Math.ceil((now + 15) / 5) * 5 : t.start + 15;
    const tonight = 21 * 60;
    const opts: Array<[IconName, string, string, () => void, boolean?]> = [];
    if (nf !== null) opts.push(['clock', 'Giờ trống kế tiếp', at(base, nf), () => go(base, nf), true]);
    if (ahead + t.duration <= 1440) opts.push(['arrow', '15 phút sau', at(base, ahead), () => go(base, ahead)]);
    if (tonight + t.duration <= 1440 && (base !== td || tonight > now)) opts.push(['moon', base === td ? 'Tối nay' : `Tối ${dayWord(base, td, wk(base)).toLowerCase()}`, fmtClock(tonight), () => go(base, tonight)]);
    opts.push(['sun', 'Ngày mai', fmtClock(t.start), () => go(tm, t.start!)]);
    return (
      <Sheet open onClose={close} title="Dời việc" className="lc-move-m">
        <p className="lc-of lc-of--1" title={t.title}>
          {t.title}
        </p>
        <div className="lc-opts">
          {opts.map(([ic, label, val, fn, main]) => (
            <button key={label} type="button" className={'lc-opt' + (main ? ' main' : '')} onClick={fn}>
              <Icon name={ic} />
              <span className="l">{label}</span>
              <span className="v">{val}</span>
            </button>
          ))}
          <button type="button" className="lc-opt" onClick={() => setMore(true)}>
            <Icon name="pen" />
            <span className="l">Chọn giờ khác…</span>
            <Icon name="chevR" />
          </button>
        </div>
      </Sheet>
    );
  }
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

/* ---------- Thêm việc: chạm lưới, kéo một khoảng, phím N, menu ⋯, chạm khoảng trống ---------- */
const DUR_STEPS = [15, 30, 45, 60];
const durText = (m: number) => (m % 60 ? `${m} phút` : `${m / 60} giờ`);

/**
 * Một bảng cho mọi lối thêm việc (gộp luôn bảng "Có X giờ"): thẻ ~480px giữa màn hình (mobile: bảng đáy), một ô gõ gạch chân,
 * một hàng chip "30 phút · Cá nhân", chân "Thêm lúc 08:30 · Hủy · Chi tiết ›". Câu gõ đọc bằng parseQuickAdd (tên, #nhãn, thời lượng,
 * giờ, ngày, hạn, gấp, nhắc, lặp); câu có giờ hoặc ngày thì dùng giờ, ngày đó, không thì dùng ngày, giờ của khung.
 * Chạm khoảng trống (`free`) thì có thêm tối đa 2 việc đang chờ vừa khung ("Xếp"), ẩn khi đang gõ. Thêm xong là một bước hoàn tác.
 *
 * Quy ước chip và câu gõ: chip phản ánh câu gõ (gõ "45 phút #học" thì chip thành "45 phút · Học tập"). Nếu người dùng chạm chip
 * SAU khi gõ thì chip thắng: giá trị chip ghi đè giá trị đọc từ câu, cho tới khi người dùng gõ lại thời lượng (hoặc nhãn) khác trong câu
 * (khi đó giá trị đọc từ câu thay đổi nên ghi đè hết hiệu lực). Ghi đè lưu kèm giá trị câu lúc chạm (`over`) để nhận ra điều đó.
 */
function AddSheet({ L, date, start, duration, free }: { L: Lich; date: IsoDate; start: number; duration?: number; free?: number }) {
  const { api, td, now, data } = L;
  const input = useRef<HTMLInputElement>(null);
  const narrow = useMedia('(max-width: 400px)');
  const [text, setText] = useState('');
  const [durPick, setDurPick] = useState<{ v: number; over: number | undefined } | null>(null);
  const [labPick, setLabPick] = useState<{ id: string; over: string | undefined } | null>(null);
  const [dots, setDots] = useState(false);
  const [newLabel, setNewLabel] = useState(false);
  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text, { today: td, labels: data.labels, now }) : null), [text, td, now, data.labels]);
  // câu chỉ có giờ ("lúc 20h") được hiểu là hôm nay: khi khung ở ngày khác thì giữ ngày của khung, trừ khi người gõ nói rõ "hôm nay"
  const at = parsed?.date && (parsed.date !== td || date === td || /\bhom nay\b/.test(fold(text))) ? parsed.date : date;
  const from = parsed?.start ?? start;
  const fit = Math.max(5, Math.min(duration ?? 30, 1440 - from));
  const dur = durPick && parsed?.duration === durPick.over ? durPick.v : (parsed?.duration ?? fit);
  const labId = labPick && parsed?.labelId === labPick.over ? labPick.id : parsed?.labelId;
  const labNew = labPick && parsed?.labelId === labPick.over ? undefined : !parsed?.labelId ? parsed?.newLabel : undefined;
  const label = L.labelOf(labId ?? 'canhan');
  const issue = parsed?.title ? quickTaskSchedule({ ...parsed, duration: dur }, at, from).issue : undefined;
  const hit = parsed?.title && !parsed.repeat && !issue ? hitsAt(L.blockedOn(at), { id: '', date: at, start: from, duration: dur }) : [];
  const ok = Boolean(parsed?.title) && !issue;
  const waiting = free !== undefined && !text.trim() ? fitTasks(L.tray, free).slice(0, 2) : [];
  const extras = [parsed?.repeat && repeatSummary(parsed.repeat), parsed?.due && `Hạn ${dayWord(parsed.due, td, wk(parsed.due))}`, parsed?.urgent && 'Gấp'].filter(Boolean);

  const close = () => api.setSheet(null);
  const submit = () => {
    if (!parsed || !ok) return;
    const { newLabel: _n, ...rest } = parsed;
    const done = { ...rest, ...(labId ? { labelId: labId } : labNew ? { newLabel: labNew } : {}) };
    if (api.addQuick(done, at, from, dur)) close();
  };
  const details = () =>
    api.openDraftAt(
      { date: at, start: Math.min(from, 1435), duration: Math.min(dur, 1440 - Math.min(from, 1435)) },
      false,
      text.trim()
        ? { title: parsed?.title || text.trim(), ...(labId ? { labelId: labId } : {}), ...(parsed?.urgent ? { urgent: true } : {}), ...(parsed?.due ? { due: parsed.due } : {}) }
        : undefined,
    );
  const nextDur = () => {
    const cap = 1440 - from;
    setDurPick({ v: DUR_STEPS.find((x) => x > dur && x <= cap) ?? DUR_STEPS[0], over: parsed?.duration });
  };
  const pickLabel = (id: string) => {
    setLabPick({ id, over: parsed?.labelId });
    setDots(false);
    // sau một nhịp: nếu vừa tạo nhãn trong bảng Nhãn mới thì bảng đó còn đang đóng, focus phải về ô gõ sau khi nó biến mất
    requestAnimationFrame(() => input.current?.focus());
  };

  return (
    <>
      <Sheet
        open
        mid={480}
        onClose={close}
        title="Thêm việc"
        initialFocus={input}
        className="lc-add"
        footer={
          <>
            <Button disabled={!ok} onClick={submit}>
              {at !== date ? `Thêm vào ${wk(at)} ${dm(at)} ${fmtClock(from)}` : `Thêm lúc ${fmtClock(from)}`}
            </Button>
            <Button variant="text" onClick={close}>
              Hủy
            </Button>
            <Button variant="text" className="lc-add-more" aria-label="Chi tiết, mở form đầy đủ" onClick={details}>
              Chi tiết ›
            </Button>
          </>
        }
      >
        <p className="lc-frame">
          {WEEKDAY_NAME[weekday(at)]} {dm(at)} · {fmtClock(from)}
        </p>
        <Input
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onEnter={submit}
          placeholder={narrow ? 'Ôn từ vựng 30 phút #học' : 'Ví dụ: Ôn từ vựng 30 phút #học thứ sáu'}
          aria-label="Tên việc"
          autoComplete="off"
          maxLength={300}
          enterKeyHint="done"
          {...(issue ? { 'aria-invalid': true } : {})}
        />
        <div className="lc-chips2">
          <button type="button" className="lc-ch" aria-label={`Thời lượng ${durText(dur)}, chạm để đổi`} onClick={nextDur}>
            {durText(dur)}
          </button>
          <span className="sep" aria-hidden="true">·</span>
          <button type="button" className="lc-ch" aria-expanded={dots} aria-label={`Nhãn ${labNew ?? label.name}, chạm để chọn`} onClick={() => setDots((v) => !v)}>
            <i style={{ background: labNew ? '#ffffff80' : label.color }} />
            <span>{labNew ? `${labNew} (mới)` : label.name}</span>
          </button>
        </div>
        {dots && (
          <div className="lc-dots" role="radiogroup" aria-label="Nhãn">
            {data.labels.map((lb) => (
              <button key={lb.id} type="button" role="radio" aria-checked={!labNew && lb.id === (labId ?? 'canhan')} aria-label={lb.name} title={lb.name} style={{ ['--c' as string]: lb.color }} onClick={() => pickLabel(lb.id)}>
                <span />
              </button>
            ))}
            <button type="button" className="plus" aria-label="Nhãn mới" title="Nhãn mới" onClick={() => setNewLabel(true)}>
              <span>+</span>
            </button>
          </div>
        )}
        {extras.length > 0 && <p className="lc-ex">{extras.join(' · ')}</p>}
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
        {waiting.length > 0 && (
          <div className="lc-wait">
            <h3>Hoặc xếp việc đang chờ</h3>
            <ul>
              {waiting.map((t) => (
                <li key={t.id}>
                  <b>{t.title}</b>
                  <button type="button" aria-label={`Xếp “${t.title}” lúc ${fmtClock(start)}`} onClick={() => { close(); api.place(t.id, date, start); }}>
                    Xếp
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Sheet>
      {newLabel && <NewLabelSheet onClose={() => setNewLabel(false)} onCreated={pickLabel} />}
    </>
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
            hint={o.dense ? 'Ngày này sẽ hơi dày' : undefined}
            onClick={() => {
              close();
              api.place(id, o.date, o.start);
            }}
          />
        ))}
        {!opts.length && <p className="lc-quiet">{t.due ? 'Trước hạn không còn giờ trống đủ dài.' : 'Bốn ngày tới đã khá đầy.'} Chọn giờ khác hoặc nhẹ bớt một ngày trước.</p>}
      </div>
    </Sheet>
  );
}

/* ---------- khay chưa xếp giờ (mobile) ---------- */
export function TrayList({ L }: { L: Lich }) {
  const { api, td, tray } = L;
  // còn việc bên dưới (khung cuộn) thì mờ dần ở đáy để người dùng biết cuộn được
  const listRef = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', check);
      ro?.disconnect();
    };
  }, [tray.length]);
  if (!tray.length) return <p className="emptyTray">Mọi việc đã có giờ. Mặt hồ phẳng lặng.</p>;
  return (
    <ul ref={listRef} className={'trayList' + (more ? ' more' : '')}>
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
      if (L.mobile) return <LichMobileAdd key={`${s.date}${s.start}${s.duration ?? ''}`} L={L} date={s.date} start={s.start} duration={s.duration} />;
      return <AddSheet key={`${s.date}${s.start}${s.duration ?? ''}`} L={L} date={s.date} start={s.start} duration={s.duration} />;
    case 'free':
      if (L.mobile) return <LichMobileAdd key={`f${s.date}${s.s}${s.e}`} L={L} date={s.date} start={s.s} duration={Math.min(30, s.e - s.s)} />;
      // khoảng trống: cùng bảng Thêm việc, kèm tối đa 2 việc đang chờ vừa khung
      return <AddSheet key={`f${s.date}${s.s}${s.e}`} L={L} date={s.date} start={s.s} duration={Math.min(30, s.e - s.s)} free={s.e - s.s} />;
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

