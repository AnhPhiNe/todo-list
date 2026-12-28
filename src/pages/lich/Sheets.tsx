import { UuTien } from '../../components/UuTien';
import { chiO } from '../../ui/chiO';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import type { IconName } from '../../components/icons';
import { ExpandRow } from '../../components/ExpandRow';
import { LabelRow, MenuRow, MenuTool } from '../../components/TaskMenuParts';
import { HI, type HIconName } from '../hop-viec/icons';
import { MoveRepeatEditor } from '../../components/RepeatPicker';
import { TaskForm } from '../../components/task-form/TaskForm';
import { addDays, fmtClock, fmtDateLong, fmtDuration, fmtDurationShort, WEEKDAY_NAME, WEEKDAY_SHORT, weekday, type IsoDate } from '../../lib/time';
import { fold, parseQuickAdd, quickTaskSchedule } from '../../lib/quickadd';
import { CAP, overlaps, type Ev } from '../../lib/calendar';
import { dayWord, fitTasks, hitsAt, isMissed, nextFreeIn, placeOptions, rescuePlan } from '../../lib/lichModel';
import { displayLinkTitle } from '../../lib/taskLinks';
import { repeatSummary } from '../../store/repeat';
import { useStore } from '../../store/store';
import { NewLabelSheet } from '../../components/NewLabelSheet';
import { MOBILE_Q, tenKhiRe, useMedia } from '../../lib/useMedia';
import { ClockPair } from '../../components/ClockPair';
import { ChonLuc, OGio, trongLuc, useLuc } from '../../components/task-form/ChonLuc';
import { Button, Sheet } from '../../ui';
import { isRealEnter } from '../../lib/keys';
import { LichMobileAdd } from './MobileAdd';
import type { Task } from '../../store/types';
import type { Lich, Scope } from './useLich';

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
/** Cùng khung với menu việc ở Hộp việc (TaskMenuSheet): tên việc, nút chính, hai nút phụ, dòng bấm, hàng ô công cụ.
 *  Khác ở nút chính: Lịch là Tập trung; việc bị lỡ là Dời vào giờ trống; trùng giờ là Đẩy việc sau xuống. */
function DetailSheet({ L, id }: { L: Lich; id: string }) {
  const { api, data, td, now } = L;
  const [sub, setSub] = useState<null | 'label' | 'more'>(null);
  const t = L.tasksById.get(id);
  if (!t || t.date === undefined) return null;
  const close = () => api.setSheet(null);
  const timed = t.start !== undefined;
  const done = t.status === 'done';
  const ev: Ev | null = timed ? { id: t.id, title: t.title, labelId: t.labelId, date: t.date, start: t.start!, duration: t.duration, done } : null;
  const missed = ev ? isMissed(ev, td, now) : false;
  const live = ev ? L.isLive(ev) : false;
  const hit = ev && !ev.done ? L.blockedOn(t.date).filter((o) => o.id !== t.id && !o.done && overlaps(o, ev)) : [];
  const series = data.taskSeries?.find((s) => s.id === t.repeatSeriesId);
  const repeat = Boolean(series && t.repeatOn);
  const subs = t.subtasks ?? [];
  const links = t.links ?? [];
  const run = (fn: () => void) => () => {
    close();
    fn();
  };
  const state = done ? 'Đã xong' : missed ? 'Bị lỡ' : live ? 'Đang diễn ra' : '';
  const range = ev ? `${fmtClock(ev.start)}–${endClock(ev.start + ev.duration)}` : '';
  const meta = [state, fmtDateLong(t.date, td), done ? range : '', timed ? '' : fmtDurationShort(t.duration), repeat && series ? repeatSummary(series, t.repeatOn) : ''].filter(Boolean).join(' · ');
  const focusNow = run(() => api.focus(t));
  const main: [HIconName, string, () => void] | null = done
    ? null
    : hit.length > 0
      ? ['later', 'Đẩy việc sau xuống', run(() => api.pushDown(t.id))]
      : missed
        ? ['clock', 'Dời vào giờ trống', run(() => api.rescueOne(t.id))]
        : ['play', 'Tập trung', focusNow];
  const acts: Array<[HIconName, string, () => void]> = [[done ? 'reopen' : 'check', done ? 'Mở lại' : 'Xong', run(() => api.toggleDone(t.id))]];
  if (timed) acts.push(['cal', 'Dời', () => api.setSheet({ k: 'move', id: t.id })]);
  if (main && main[1] !== 'Tập trung') acts.push(['play', 'Tập trung', focusNow]);
  const more = [subs.length > 0 && `${subs.filter((s) => s.done).length}/${subs.length} bước`, links.length > 0 && `${links.length} liên kết`, repeat && 'lặp lại'].filter(Boolean).join(' · ');
  const toggle = (k: 'label' | 'more') => () => setSub(sub === k ? null : k);
  return (
    <Sheet open onClose={close} title={t.title} className={'tm-m' + (done ? ' tm-m--done' : '')}
      onDoiTen={(ten) => useStore.getState().patchTask(t.id, { title: ten }, `Đã đổi tên thành “${ten}”${repeat ? ', chỉ buổi này' : ''}`)}>
      <div className="tm">
        <p className="tm-meta">{meta}</p>
        {ev && !done && (
          <ClockPair key={`${ev.start}-${ev.duration}`} from={ev.start} dur={ev.duration} onChange={(s0, d0) => api.moveTo(t.id, t.date!, s0, { duration: d0 })} />
        )}
        {hit.length > 0 && (
          <p className="lc-mflag">
            <Icon name="flag" />
            <span>Trùng giờ với “{hit[0].title}” {fmtClock(hit[0].start)}{hit.length > 1 ? ` và ${hit.length - 1} việc khác` : ''}</span>
          </p>
        )}
        <div className={'tm-main' + (acts.length === 3 ? ' tm-main--3' : '')}>
          {main && <button type="button" className="tm-cta" onClick={main[2]}><HI name={main[0]} size={18} /><span>{main[1]}</span></button>}
          {acts.map(([ic, name, fn]) => (
            <button key={name} type="button" className="tm-act" onClick={fn}><HI name={ic} size={18} /><span>{name}</span></button>
          ))}
        </div>
        <MenuRow icon="edit" label="Sửa chi tiết" onClick={() => api.setSheet({ k: 'edit', id: t.id })} />
        <LabelRow
          labels={data.labels}
          value={t.labelId}
          open={sub === 'label'}
          onToggle={toggle('label')}
          onPick={(lid) => {
            setSub(null);
            if (lid !== t.labelId) api.setLabel(t.id, lid);
          }}
        />
        {more && (
          <ExpandRow icon="list" label="Thêm chi tiết" value={more} open={sub === 'more'} onToggle={toggle('more')} kind="more">
            {subs.length > 0 && (
              <div className="lc-subs">
                <h4>Các bước nhỏ</h4>
                {subs.map((s) => (
                  <button key={s.id} type="button" role="checkbox" aria-checked={s.done} className={'lc-sub' + (s.done ? ' done' : '')} onClick={() => api.toggleSubtask(t.id, s.id)}>
                    <span aria-hidden="true">{s.done ? '✓' : ''}</span>
                    {s.title}
                  </button>
                ))}
              </div>
            )}
            {links.map((lk, i) => (
              <a key={i} className="lc-link" href={lk.url} target="_blank" rel="noopener noreferrer">
                <Icon name="link" /> {displayLinkTitle(lk)}
              </a>
            ))}
            {repeat && <MoveRepeatEditor key={t.id} taskId={t.id} onDone={close} />}
          </ExpandRow>
        )}
        <div className="tm-tools">
          {timed && <MenuTool icon="box" label="Chưa xếp" onClick={() => api.unplace(t.id) && close()} />}
          {timed && !repeat && <MenuTool icon="clock" label="Bỏ giờ" full="Bỏ giờ, giữ ngày" onClick={() => api.unplace(t.id, true) && close()} />}
          {repeat && !done && <MenuTool icon="next" label="Bỏ buổi" full="Bỏ buổi này" onClick={run(() => useStore.getState().removeTask(t.id))} />}
          {repeat && series && <MenuTool icon="x" label="Dừng lặp" onClick={run(() => useStore.getState().stopRepeat(series.id))} />}
          <MenuTool icon="copy" label="Nhân bản" full="Nhân bản sang mai" onClick={run(() => api.duplicate(t.id))} />
          <MenuTool icon="trash" label={repeat && !done ? 'Xóa…' : 'Xóa'} bad onClick={() => api.remove(t.id)} />
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- Dời… (không cần kéo) ---------- */
/** Máy tính và điện thoại cùng một danh sách: lựa chọn bên trái, giờ mới bên phải.
 *  "Chọn giờ khác…" mở các giờ trống, sớm/muộn 15 phút, hôm trước/sau. */
function MoveSheet({ L, id }: { L: Lich; id: string }) {
  const { api, td, now } = L;
  const [more, setMore] = useState(false);
  const t = L.tasksById.get(id);
  if (!t?.date || t.start === undefined) return null;
  const close = () => api.setSheet(null);
  const go = (date: IsoDate, start: number) => {
    close();
    api.moveTo(id, date, start, { focus: true });
  };
  const base = t.date < td ? td : t.date;
  if (!more) {
    const nf = nextFreeIn(L.blockedOn(base).filter((e) => e.id !== id), base, td, now, t.duration);
    const at = (d: IsoDate, m: number) => (d === td ? fmtClock(m) : `${dayWord(d, td, wk(d))} ${fmtClock(m)}`);
    const ahead = base === td ? Math.ceil((now + 15) / 5) * 5 : t.start + 15;
    const tonight = 21 * 60;
    const opts: Array<[IconName, string, string, () => void, boolean?]> = [];
    if (nf !== null) opts.push(['clock', 'Giờ trống kế tiếp', at(base, nf), () => go(base, nf), true]);
    if (ahead + t.duration <= 1440) opts.push(['arrow', '15 phút sau', at(base, ahead), () => go(base, ahead)]);
    if (tonight + t.duration <= 1440 && (base !== td || tonight > now)) opts.push(['moon', base === td ? 'Tối nay' : `Tối ${dayWord(base, td, wk(base)).toLowerCase()}`, fmtClock(tonight), () => go(base, tonight)]);
    opts.push(['sun', base === td ? 'Ngày mai' : 'Hôm sau', at(addDays(base, 1), t.start), () => go(addDays(base, 1), t.start!)]);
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
  return <DoiGio L={L} t={t as Task & { date: IsoDate; start: number }} onGo={go} onClose={close} />;
}

/** "Chọn giờ khác": khuôn chọn lúc chung, giữ nguyên thời lượng. */
function DoiGio({ L, t, onGo, onClose }: { L: Lich; t: Task & { date: IsoDate; start: number }; onGo: (date: IsoDate, start: number) => void; onClose: () => void }) {
  const { td, now } = L;
  const banNgay = (d: IsoDate) => L.blockedOn(d).filter((e) => e.id !== t.id && !e.done);
  const { luc, doi, duoc } = useLuc({ date: t.date < td ? td : t.date, start: t.start, dur: t.duration }, banNgay, td, now);
  const xong = () => {
    if (duoc) onGo(luc.date, luc.start as number);
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="Dời việc"
      mid={460}
      className="ts-m hop"
      footer={
        <button type="button" className="ts-go" disabled={!duoc} onClick={xong}>
          {duoc ? `Dời tới ${fmtClock(luc.start as number)}` : 'Chọn giờ trước'}
        </button>
      }
    >
      <p className="hop-ten">{t.title}</p>
      <ChonLuc coDinh td={td} now={now} luc={luc} banNgay={banNgay} onChange={doi} onEnter={xong} />
    </Sheet>
  );
}

/* ---------- Thêm việc: chạm lưới, kéo một khoảng, phím N, menu ⋯, chạm khoảng trống ---------- */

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
  const input = useRef<HTMLTextAreaElement>(null);
  const narrow = useMedia('(max-width: 400px)');
  const [text, setText] = useState('');
  const [durPick, setDurPick] = useState<{ v: number; over: number | undefined } | null>(null);
  const [startPick, setStartPick] = useState<{ v: number; over: number | undefined } | null>(null);
  const [labPick, setLabPick] = useState<{ id: string; over: string | undefined } | null>(null);
  const [newLabel, setNewLabel] = useState(false);
  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text, { today: td, labels: data.labels, now }) : null), [text, td, now, data.labels]);
  // câu chỉ có giờ ("lúc 20h") được hiểu là hôm nay: khi khung ở ngày khác thì giữ ngày của khung, trừ khi người gõ nói rõ "hôm nay"
  const at = parsed?.date && (parsed.date !== td || date === td || /\bhom nay\b/.test(fold(text))) ? parsed.date : date;
  const from = startPick && parsed?.start === startPick.over ? startPick.v : (parsed?.start ?? start);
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
    if (!parsed || !ok) return chiO(input.current);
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
  const setTime = (s0: number, d0: number) => {
    setStartPick({ v: s0, over: parsed?.start });
    setDurPick({ v: d0, over: parsed?.duration });
  };
  const pickLabel = (id: string) => {
    setLabPick({ id, over: parsed?.labelId });
    // sau một nhịp: nếu vừa tạo nhãn trong bảng Nhãn mới thì bảng đó còn đang đóng, focus phải về ô gõ sau khi nó biến mất
    requestAnimationFrame(() => input.current?.focus());
  };

  return (
    <>
      <Sheet
        open
        mid={460}
        onClose={close}
        title="Thêm việc"
        initialFocus={input}
        className="lc-add hop"
        footer={
          <>
            <Button aria-disabled={!ok || undefined} onClick={submit}>
              {!ok && !issue ? 'Đặt tên trước' : at !== date ? `Thêm vào ${wk(at)} ${dm(at)} ${fmtClock(from)}` : `Thêm lúc ${fmtClock(from)}`}
            </Button>
            <Button variant="text" className="lc-add-more" aria-label="Chi tiết, mở form đầy đủ" onClick={details}>
              Chi tiết ›
            </Button>
          </>
        }
      >
        <p className="hop-ten">
          {WEEKDAY_NAME[weekday(at)]} {dm(at)}
        </p>
        {/* textarea một dòng: ô input cắt mất dấu mũ của chữ hoa ở phông có chân */}
        <textarea
          className="u-input"
          rows={1}
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value.replace(/\s*[\r\n]+\s*/g, ' '))}
          onKeyDown={(e) => {
            if (!isRealEnter(e)) return;
            e.preventDefault();
            submit();
          }}
          placeholder={narrow ? 'Ôn từ vựng 30 phút #học' : 'Ví dụ: Ôn từ vựng 30 phút #học thứ sáu'}
          aria-label="Tên việc"
          autoComplete="off"
          maxLength={300}
          enterKeyHint="done"
          {...(issue ? { 'aria-invalid': true } : {})}
        />
        <OGio from={from} dur={dur} trung={hit[0]?.title} them={hit.length - 1} onChange={(m, d) => m !== null && setTime(m, Math.max(5, Math.min(d, 1440 - m)))} onEnter={submit} />
        {/* nhãn hiện sẵn dạng thẻ màu (chấm + tên), chạm một lần là chọn — không giấu sau nút */}
        <div className="lc-labs" role="radiogroup" aria-label="Nhãn" data-ten={labNew ? `${labNew} (mới)` : data.labels.find((l) => l.id === (labId ?? 'canhan'))?.name}>
          {data.labels.map((lb) => {
            const on = !labNew && lb.id === (labId ?? 'canhan');
            return (
              <button key={lb.id} type="button" role="radio" aria-checked={on} aria-label={lb.name} title={tenKhiRe(lb.name)} style={{ ['--c' as string]: lb.color }} onClick={() => pickLabel(lb.id)}>
                <i />
                <span>{lb.name}</span>
              </button>
            );
          })}
          {labNew && (
            <button type="button" role="radio" aria-checked aria-label={`${labNew} (mới)`} style={{ ['--c' as string]: '#ffffff80' }}>
              <i />
              <span>{labNew} (mới)</span>
            </button>
          )}
          <button type="button" className="plus" aria-label="Nhãn mới" onClick={() => setNewLabel(true)}>
            + Nhãn mới
          </button>
        </div>
        {extras.length > 0 && <p className="lc-ex">{extras.join(' · ')}</p>}
        {issue && (
          <p className="lc-clash" role="alert">
            {issue}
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

/* ---------- chọn giờ cho một việc chưa xếp ---------- */
function PlaceSheet({ L, id }: { L: Lich; id: string }) {
  const t = L.tasksById.get(id);
  return t ? <ChonGio L={L} t={t} /> : null;
}

/** Ngày, giờ và các giờ còn trống nằm chung một hộp; mở ra đã điền sẵn giờ trống sớm nhất hợp hạn của việc. */
function ChonGio({ L, t }: { L: Lich; t: Task }) {
  const { api, td, now, data } = L;
  const banNgay = (d: IsoDate) => L.blockedOn(d).filter((e) => e.id !== t.id && !e.done);
  const [goiY] = useState(() => placeOptions(t, data.tasks, td, now)[0]);
  const ngay = t.date && t.date >= td ? t.date : (goiY?.date ?? td);
  const { luc, doi, duoc } = useLuc({ date: ngay, dur: t.duration }, banNgay, td, now);
  const close = () => api.setSheet(null);
  const xong = () => {
    if (!duoc) return;
    close();
    api.place(t.id, luc.date, luc.start as number);
  };
  return (
    <Sheet
      open
      onClose={close}
      title="Làm lúc nào?"
      mid={460}
      className="ts-m hop"
      footer={
        <button type="button" className="ts-go" disabled={!duoc} onClick={xong}>
          {duoc ? `Xếp vào ${fmtClock(luc.start as number)} ${dayWord(luc.date, td, wk(luc.date))}` : 'Chọn giờ trước'}
        </button>
      }
    >
      <p className="lc-ten">
        <b>{t.title}</b>
        {t.due && <span>Hạn {dayWord(t.due, td, wk(t.due))}</span>}
      </p>
      <ChonLuc td={td} now={now} luc={luc} banNgay={banNgay} coDinh onChange={doi} onEnter={xong} />
    </Sheet>
  );
}

/* ---------- khay chưa xếp giờ (mobile) ---------- */
export function TrayList({ L }: { L: Lich }) {
  const { api, td, tray } = L;
  // điện thoại: tên dài thì cắt một dòng, chạm vào tên để xem đủ
  const [xemTen, setXemTen] = useState<string | null>(null);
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
  if (!tray.length) return <p className="emptyTray">{L.data.tasks.length ? 'Việc nào cũng đã có giờ.' : 'Chưa có việc nào.'}</p>;
  return (
    <>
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
            {L.mobile ? (
              <button type="button" className="tiTen" aria-expanded={xemTen === t.id} onClick={() => setXemTen((x) => (x === t.id ? null : t.id))}>
                {t.title}
              </button>
            ) : (
              <b>{t.title}</b>
            )}
            <small>
              {t.date ? `${dayWord(t.date, td, wk(t.date))} · ` : ''}
              {fmtDuration(t.duration)}
              <UuTien t={t} today={td} />
            </small>
          </span>
          <button type="button" className="ti-b" aria-label={`Sửa “${t.title}”`} onClick={() => api.setSheet({ k: 'edit', id: t.id })}>
            <Icon name="pen" />
          </button>
          <button type="button" className="ti-b txt" aria-label={`Xếp giờ “${t.title}”`} onClick={() => api.setSheet({ k: 'place', id: t.id })}>
            Chọn giờ
          </button>
        </li>
      ))}
    </ul>
    </>
  );
}

function TraySheet({ L }: { L: Lich }) {
  return (
    <Sheet open onClose={() => L.api.setSheet(null)} title={L.tray.length ? `${L.tray.length} việc chưa xếp giờ` : 'Chưa xếp giờ'} className="lc-khay">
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
    <Sheet open onClose={close} title="Việc lặp lại">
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
            {picked.length ? `Dời sang ${dayWord(plan.to, td, wk(plan.to))}` : 'Chọn việc để dời'}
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
type ChoMoi = { date: IsoDate; start: number | null; /** người dùng đã tự chọn giờ */ tay?: boolean; /** không dời việc này */ bo?: boolean };

/** Dời việc lỡ: mỗi việc một giờ gợi ý sẵn, đổi được từng việc hoặc để lại, đồng ý mới dời. Một việc thì mở luôn phần chọn ngày giờ. */
function DoiSheet({ L }: { L: Lich }) {
  const { api, data, td, now } = L;
  // chốt lúc mở: giờ hiện trong hộp đúng là giờ sẽ dời
  const [cho, setCho] = useState<Record<string, ChoMoi>>(() => Object.fromEntries(rescuePlan(data.tasks, td, now).map((p) => [p.id, { date: p.date, start: p.start }])));
  const [mo, setMo] = useState<string | null>(null);
  const close = () => api.setSheet(null);
  const viec = Object.keys(cho).flatMap((id) => {
    const t = L.tasksById.get(id);
    return t && t.date !== undefined && t.start !== undefined ? [t as Task & { date: IsoDate; start: number }] : [];
  });
  const mot = viec.length === 1;
  /** việc khác trong ngày, kể cả các việc lỡ khác đang được dời tới ngày đó */
  const banNgay = (id: string) => (d: IsoDate): Ev[] => [
    ...L.blockedOn(d).filter((e) => !cho[e.id] && !e.done),
    ...viec.flatMap((t) => {
      const c = cho[t.id]!;
      return t.id !== id && !c.bo && c.date === d && c.start !== null ? [{ id: t.id, title: t.title, labelId: t.labelId, date: d, start: c.start, duration: t.duration, done: false }] : [];
    }),
  ];
  const doi = (t: Task, l: { date: IsoDate; start: number | null }) =>
    setCho((cu) => {
      const c = cu[t.id]!;
      const tay = c.tay || l.start !== c.start;
      // đổi ngày khi chưa tự chọn giờ: lấy giờ trống đầu tiên của ngày mới
      const start = l.date !== c.date && !tay ? (trongLuc(banNgay(t.id)(l.date), l.date, td, now, t.duration, 1)[0] ?? l.start) : l.start;
      return { ...cu, [t.id]: { date: l.date, start, tay } };
    });
  const duoc = (t: Task) => {
    const c = cho[t.id]!;
    return c.start !== null && c.start + t.duration <= 1440 && (c.date > td || (c.date === td && c.start + t.duration > now));
  };
  const luc = (c: ChoMoi) => (c.start === null ? 'Chọn giờ' : `${dayWord(c.date, td, wk(c.date))} ${fmtClock(c.start)}`);
  const hoa = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const di = viec.filter((t) => !cho[t.id]!.bo);
  const ok = di.length > 0 && di.every(duoc);
  const xong = () => ok && api.rescueGo(di.map((t) => ({ id: t.id, date: cho[t.id]!.date, start: cho[t.id]!.start as number })));
  const chon = (t: Task) => (
    <>
      <ChonLuc coDinh td={td} now={now} luc={{ date: cho[t.id]!.date, start: cho[t.id]!.start, dur: t.duration }} banNgay={banNgay(t.id)} onChange={(l) => doi(t, l)} onEnter={mot ? xong : undefined} />
      {cho[t.id]!.start !== null && !duoc(t) && cho[t.id]!.start! + t.duration <= 1440 && <p className="lc-doi-qua" role="alert">Giờ này đã qua, chọn giờ muộn hơn.</p>}
    </>
  );
  const cu = (t: { date: IsoDate; start: number }) => `Lỡ ${dayWord(t.date, td, wk(t.date))} ${fmtClock(t.start)}`;
  return (
    <Sheet
      open
      onClose={close}
      mid={460}
      className="lc-doi-h"
      title={mot ? 'Dời việc lỡ' : `Dời ${viec.length} việc lỡ`}
      footer={
        <div className="lc-doi-nut">
          <Button disabled={!ok} onClick={xong}>
            {!di.length ? 'Chưa có việc nào để dời' : !ok ? 'Chọn giờ trước' : mot ? `Dời sang ${luc(cho[di[0]!.id]!)}` : `Dời ${di.length} việc`}
          </Button>
          <Button variant="text" onClick={close}>
            Giữ nguyên
          </Button>
        </div>
      }
    >
      {mot ? (
        <>
          <p className="lc-doi-ten">
            <b>{viec[0]!.title}</b>
            <small>{cu(viec[0]!)}</small>
          </p>
          {chon(viec[0]!)}
        </>
      ) : (
        <ul className="lc-doi">
          {viec.map((t) => {
            const c = cho[t.id]!;
            const dang = mo === t.id;
            return (
              <li key={t.id}>
                <div className="h">
                  <span>
                    <b title={t.title}>{t.title}</b>
                    <small>{cu(t)}</small>
                  </span>
                  <button
                    type="button"
                    className={'g' + (c.bo ? ' bo' : '')}
                    aria-expanded={dang}
                    aria-label={c.bo ? `Không dời ${t.title}. Bấm để chọn giờ` : `Đổi giờ ${t.title}, đang là ${luc(c)}`}
                    onClick={() => {
                      if (c.bo) setCho((x) => ({ ...x, [t.id]: { ...c, bo: false } }));
                      setMo(dang ? null : t.id);
                    }}
                  >
                    {c.bo ? 'Không dời' : hoa(luc(c))}
                    <Icon name={dang ? 'check' : 'pen'} />
                  </button>
                </div>
                {dang && (
                  <div className="lc-doi-chon">
                    {chon(t)}
                    <button
                      type="button"
                      className="khong"
                      onClick={() => {
                        setCho((x) => ({ ...x, [t.id]: { ...c, bo: true } }));
                        setMo(null);
                      }}
                    >
                      Không dời việc này
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}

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
    case 'doi':
      return <DoiSheet L={L} />;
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

