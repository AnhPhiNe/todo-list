import { useMemo, useState, type CSSProperties, type ReactElement } from 'react';
import { dayLabel, draftDiffers, draftHasText, entryQuote, listEntries, MOODS, moodDef } from '../../lib/journal';
import { fromIso, toIso, WEEKDAY_SHORT, type IsoDate } from '../../lib/time';
import type { Drafts } from '../../store/journal';
import type { JournalEntry } from '../../store/types';
import { Dot, IC } from '../recap/parts';

interface Props {
  entries: JournalEntry[];
  drafts: Drafts;
  today: IsoDate;
  /** ngày đang xem hoặc sửa; null là trang hôm nay */
  selected: IsoDate | null;
  /** ngày đang chạm ở lịch (hiện tóm tắt một dòng) */
  peek: IsoDate | null;
  onPeek: (d: IsoDate) => void;
  filter: number | null;
  onFilter: (m: number | null) => void;
  onPick: (date: IsoDate) => void;
}

const p2 = (n: number) => String(n).padStart(2, '0');
const dm = (d: IsoDate) => `${p2(fromIso(d).getDate())}/${p2(fromIso(d).getMonth() + 1)}`;
/** "T6 11/12" */
export const shortDay = (d: IsoDate, today: IsoDate) => (d === today ? 'Hôm nay' : `${WEEKDAY_SHORT[(fromIso(d).getDay() + 6) % 7]} ${dm(d)}`);
const LIST_MORE = 6;

type Item = { kind: 'entry'; date: IsoDate; mood: number; quote: string; editing: boolean } | { kind: 'draft'; date: IsoDate; mood: number | null; quote: string };

/** Cột phải: lịch tâm trạng theo tháng, tóm tắt ngày chạm, và các ngày trước (mỗi ngày một dòng). */
export function PastColumn({ entries, drafts, today, selected, peek, onPeek, filter, onFilter, onPick }: Props) {
  const [monOff, setMonOff] = useState(0);
  const [all, setAll] = useState(false);
  const [filtOpen, setFiltOpen] = useState(false);
  const byDate = useMemo(() => new Map(entries.map((e) => [e.date, e])), [entries]);

  const cur = fromIso(today);
  const first = new Date(cur.getFullYear(), cur.getMonth() + monOff, 1);
  const len = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  // tháng xa nhất lùi được: tháng của trang cũ nhất (hoặc nháp cũ nhất)
  const oldest = [...entries.map((e) => e.date), ...Object.keys(drafts)].reduce<IsoDate>((a, b) => (b < a ? b : a), today);
  const o = fromIso(oldest);
  const minOff = Math.max(-36, (o.getFullYear() - cur.getFullYear()) * 12 + (o.getMonth() - cur.getMonth()));
  const sel = selected ?? today;

  const items: Item[] = listEntries(entries, filter)
    .filter((e) => e.date < today)
    .map((e) => {
      const d = drafts[e.date];
      return { kind: 'entry' as const, date: e.date, mood: e.mood, quote: entryQuote(e), editing: !!d && draftDiffers(d, e, e.date) };
    });
  // nháp của ngày đã qua mà chưa có trang nào: vẫn phải thấy được để không mất chữ
  if (filter === null) {
    for (const [date, d] of Object.entries(drafts)) {
      if (date >= today || byDate.has(date)) continue;
      if (d.mood === null && !draftHasText(d)) continue;
      items.push({ kind: 'draft', date, mood: d.mood, quote: [d.answers[0], d.free, d.answers[1], d.answers[2]].find((s) => s.trim())?.trim() ?? 'Chưa viết gì thêm.' });
    }
  }
  items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const shown = all ? items : items.slice(0, LIST_MORE);
  const counts = MOODS.map((_, i) => entries.filter((e) => e.mood === i).length);
  const total = entries.length;

  const cells: ReactElement[] = [];
  for (let i = 0; i < lead; i++) cells.push(<span key={`l${i}`} />);
  for (let dom = 1; dom <= len; dom++) {
    const date = toIso(new Date(first.getFullYear(), first.getMonth(), dom));
    if (date > today) {
      cells.push(
        <span key={date} className="cd fut">
          <i className="c">{dom}</i>
        </span>,
      );
      continue;
    }
    const e = byDate.get(date);
    const dim = filter !== null && e && e.mood !== filter;
    cells.push(
      <button
        key={date}
        type="button"
        className={'cd' + (date === today ? ' td' : '') + (peek === date ? ' sel' : '') + (dim ? ' dimmed' : '')}
        aria-label={`${dayLabel(date)}, ${e ? moodDef(e.mood).name : 'chưa viết'}`}
        aria-pressed={peek === date}
        aria-current={date === sel ? 'date' : undefined}
        onClick={() => onPeek(date)}
      >
        <i className={'c' + (e ? ' m' : '')} style={e ? ({ '--c': `var(--m${e.mood})` } as CSSProperties) : undefined}>
          {dom}
        </i>
      </button>,
    );
  }

  const pe = peek ? byDate.get(peek) : undefined;
  const peekLine = !peek ? (
    <p className="nkPick dim">{total === 0 ? 'Các trang bạn viết sẽ nằm ở đây.' : 'Chạm một ngày để xem tóm tắt.'}</p>
  ) : pe ? (
    <div className="nkPick">
      <span className="nkPd">{shortDay(peek, today)}</span>
      <Dot color={`var(--m${pe.mood})`} />
      <span className="tx">{entryQuote(pe)}</span>
      <button type="button" className="vLink" onClick={() => onPick(peek)}>
        {peek === today ? 'Xem' : 'Đọc'}
        {IC.next}
      </button>
    </div>
  ) : (
    <div className="nkPick">
      <span className="nkPd">{shortDay(peek, today)}</span>
      <span className="tx dim">{peek === today ? 'Hôm nay chưa khép lại' : 'Chưa viết'}</span>
      <button type="button" className="vLink" onClick={() => onPick(peek)}>
        {peek === today ? 'Viết' : 'Viết bù'}
        {IC.next}
      </button>
    </div>
  );

  const monLabel = `Tháng ${first.getMonth() + 1}/${first.getFullYear()}`;
  return (
    <>
      <section className="vSec" aria-label="Lịch tâm trạng">
        <div className="vSecHd">
          <h2>Tâm trạng</h2>
          <div className="nkMon">
            <button type="button" className="ar" aria-label="Tháng trước" disabled={monOff <= minOff} onClick={() => setMonOff(monOff - 1)}>
              ‹
            </button>
            <span aria-live="polite">{monLabel}</span>
            <button type="button" className="ar" aria-label="Tháng sau" disabled={monOff >= 0} onClick={() => setMonOff(monOff + 1)}>
              ›
            </button>
          </div>
        </div>
        <div className="cl-h" aria-hidden="true">
          {WEEKDAY_SHORT.map((w) => (
            <i key={w}>{w}</i>
          ))}
        </div>
        <div className="cl" role="group" aria-label={monLabel}>
          {cells}
        </div>
        {peekLine}
        <div className="nkLeg" aria-hidden="true">
          <span>Mệt</span>
          {MOODS.map((m, i) => (
            <i key={m.name} className="dot" style={{ '--c': `var(--m${i})` } as CSSProperties} />
          ))}
          <span>Tuyệt</span>
        </div>
      </section>

      {(total > 0 || items.length > 0) && (
      <section className="vSec" aria-label="Các ngày trước">
        <div className="vSecHd">
          <h2>Các ngày trước</h2>
          <button type="button" className="vLink nkFilt" aria-expanded={filtOpen} onClick={() => setFiltOpen((v) => !v)}>
            {filter === null ? 'Lọc' : `Lọc · ${MOODS[filter].name}`}
          </button>
        </div>
        {filtOpen && (
          <div className="nkTags" role="group" aria-label="Lọc theo tâm trạng">
            <button type="button" aria-pressed={filter === null} className={filter === null ? 'on' : ''} onClick={() => onFilter(null)}>
              Tất cả{filter === null ? ' ✓' : ''}
            </button>
            {MOODS.map((m, i) => (
              <button
                key={m.name}
                type="button"
                aria-pressed={filter === i}
                aria-label={`Lọc ngày ${m.name}, ${counts[i]} ngày`}
                className={filter === i ? 'on' : ''}
                style={{ '--c': `var(--m${i})` } as CSSProperties}
                onClick={() => onFilter(filter === i ? null : i)}
              >
                <i className="dot" />
                {m.name}
                {filter === i ? ' ✓' : ''}
              </button>
            ))}
          </div>
        )}
        {shown.length > 0 && (
          <ul className="vRows">
            {shown.map((it) => {
              const isSel = it.date === sel && selected !== null;
              const quote = it.quote;
              return (
                <li key={it.date}>
                  <button
                    type="button"
                    className={'vRow nkRw' + (isSel ? ' on' : '')}
                    aria-current={isSel ? 'true' : undefined}
                    aria-label={`${dayLabel(it.date)}, ${it.mood === null ? 'chưa chọn tâm trạng' : moodDef(it.mood).name}${it.kind === 'draft' ? ', nháp chưa khép' : it.editing ? ', đang sửa dở' : ''}. ${quote}`}
                    onClick={() => onPick(it.date)}
                  >
                    <span className="nkPd num">{shortDay(it.date, today)}</span>
                    <Dot color={it.mood === null ? '#ffffff40' : `var(--m${it.mood})`} />
                    <span className="tx">
                      <b>{quote}</b>
                    </span>
                    {(it.kind === 'draft' || it.editing) && <span className="rt">Nháp</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {items.length > LIST_MORE && (
          <button type="button" className="vMore" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? 'Thu gọn' : `Xem thêm ${items.length - LIST_MORE}`}
          </button>
        )}
        {!items.length && total > 0 && (
          <p className="vOk dim">
            Chưa có trang nào ở trạng thái này.{' '}
            <button type="button" className="vMore" onClick={() => onFilter(null)}>
              Xem tất cả
            </button>
          </p>
        )}
      </section>
      )}
    </>
  );
}

