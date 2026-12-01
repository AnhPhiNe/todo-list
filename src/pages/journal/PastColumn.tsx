import type { CSSProperties } from 'react';
import { dayLabel, dayShort, draftDiffers, draftHasText, entryQuote, listEntries, matrixRange, MOODS, moodDef, moodMatrix } from '../../lib/journal';
import { WEEKDAY_SHORT, type IsoDate } from '../../lib/time';
import type { Drafts } from '../../store/journal';
import type { JournalEntry } from '../../store/types';
import { EmptyState } from '../../components/EmptyState';

interface Props {
  entries: JournalEntry[];
  drafts: Drafts;
  today: IsoDate;
  /** ngày đang xem hoặc sửa; null là trang hôm nay */
  selected: IsoDate | null;
  filter: number | null;
  onFilter: (m: number | null) => void;
  onPick: (date: IsoDate) => void;
  onWriteFirst: () => void;
}

type Item =
  | { kind: 'entry'; date: IsoDate; entry: JournalEntry; editing: boolean }
  | { kind: 'draft'; date: IsoDate; mood: number | null; quote: string };

/** Cột trái: nhịp tâm trạng 4 tuần, lọc theo cảm xúc, các trang đã lưu và các nháp chưa khép. */
export function PastColumn({ entries, drafts, today, selected, filter, onFilter, onPick, onWriteFirst }: Props) {
  const cells = moodMatrix(entries, today);
  const range = matrixRange(today);
  const sel = selected ?? today;

  const items: Item[] = listEntries(entries, filter).map((entry) => {
    const d = drafts[entry.date];
    return { kind: 'entry', date: entry.date, entry, editing: !!d && draftDiffers(d, entry, entry.date) };
  });
  // nháp của ngày đã qua mà chưa có trang nào: vẫn phải thấy được để không mất chữ
  if (filter === null) {
    for (const [date, d] of Object.entries(drafts)) {
      if (date >= today || entries.some((e) => e.date === date)) continue;
      if (d.mood === null && !draftHasText(d)) continue;
      items.push({ kind: 'draft', date, mood: d.mood, quote: [d.answers[0], d.free, d.answers[1], d.answers[2]].find((s) => s.trim())?.trim() ?? 'Chưa viết gì thêm.' });
    }
  }
  items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const counts = MOODS.map((_, i) => entries.filter((e) => e.mood === i).length);
  const total = entries.length;

  return (
    <aside className="past" aria-label="Các ngày đã viết">
      <div className="mcard">
        <div className="pk">
          Tâm trạng 4 tuần
          <span>
            {dayShort(range.from)} – {dayShort(range.to)}
          </span>
        </div>
        <div className="mstrip" role="group" aria-label="Tâm trạng 28 ngày">
          {WEEKDAY_SHORT.map((w) => (
            <span key={w} aria-hidden="true">
              {w}
            </span>
          ))}
          {cells.map((c) => {
            const cls = ['c', c.isToday ? 't' : '', c.state === 'future' ? 'f' : c.state === 'empty' ? 'e' : 'm', c.date === sel && c.state === 'mood' ? 'sel' : '', filter !== null && c.state === 'mood' && c.mood !== filter ? 'dim' : '']
              .filter(Boolean)
              .join(' ');
            if (c.state === 'empty') {
              // ngày đã qua chưa viết: bấm để viết bù
              return (
                <button key={c.date} type="button" className={cls} title={`${dayLabel(c.date)} · chưa viết. Bấm để viết bù`} aria-label={`${dayLabel(c.date)}, chưa viết. Viết bù`} onClick={() => onPick(c.date)} />
              );
            }
            if (c.state !== 'mood') {
              return <i key={c.date} className={cls} title={dayLabel(c.date)} />;
            }
            const md = moodDef(c.mood ?? 2);
            return (
              <button
                key={c.date}
                type="button"
                className={cls}
                style={{ background: md.color }}
                title={`${dayLabel(c.date)} · ${md.name}`}
                aria-label={`${dayLabel(c.date)}, ${md.name}`}
                aria-current={c.date === sel ? 'date' : undefined}
                onClick={() => onPick(c.date)}
              />
            );
          })}
        </div>
        <div className="mfilts" role="group" aria-label="Lọc theo tâm trạng">
          <button type="button" className={'mf-all' + (filter === null ? ' on' : '')} aria-pressed={filter === null} onClick={() => onFilter(null)}>
            Tất cả
          </button>
          {MOODS.map((m, i) => (
            <button
              key={m.name}
              type="button"
              className={'mf-dot' + (filter === i ? ' on' : '')}
              aria-pressed={filter === i}
              title={`Lọc ngày ${m.name} (${counts[i]})`}
              aria-label={`Lọc ngày ${m.name}, ${counts[i]} trang`}
              onClick={() => onFilter(filter === i ? null : i)}
            >
              <i style={{ background: m.color }} />
            </button>
          ))}
          <span className="mf-lbl">{filter === null ? '' : MOODS[filter].name}</span>
        </div>
      </div>

      <div className="pk">
        Ký ức đã lưu<span>{filter === null ? total : items.length} trang</span>
      </div>
      <div className="elist">
        {items.map((it) => {
          const isSel = it.date === sel;
          const mood = it.kind === 'entry' ? it.entry.mood : it.mood;
          const md = mood === null ? null : moodDef(mood);
          return (
            <button
              key={it.date}
              type="button"
              className={'en' + (isSel ? ' sel' : '')}
              style={{ '--ec': md?.color ?? '#FFE5A6' } as CSSProperties}
              aria-current={isSel ? 'true' : undefined}
              onClick={() => onPick(it.date)}
            >
              <span className="eh">
                <b>{it.date === today ? 'Hôm nay' : dayLabel(it.date)}</b>
                <small>{md ? md.name : 'Chưa chọn'}</small>
              </span>
              <p>“{it.kind === 'entry' ? entryQuote(it.entry) : it.quote}”</p>
              {it.kind === 'draft' && <span className="tag">Nháp chưa khép</span>}
              {it.kind === 'entry' && it.editing && <span className="tag">Đang sửa dở</span>}
            </button>
          );
        })}
        {!items.length && total === 0 && (
          <div className="nil">
            <EmptyState
              art="journal"
              title="Chưa có trang nào"
              description="Trang đầu tiên bắt đầu từ hôm nay."
              action={
                <button type="button" className="b sm w" onClick={onWriteFirst}>
                  Viết trang đầu tiên
                </button>
              }
            />
          </div>
        )}
        {!items.length && total > 0 && (
          <div className="nil">
            <p>Chưa có trang nào ở trạng thái này.</p>
            <button type="button" className="b sm" onClick={() => onFilter(null)}>
              Xem tất cả
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
