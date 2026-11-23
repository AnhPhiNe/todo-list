import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { dayLabel, draftDiffers, draftIsEmpty, streak } from '../lib/journal';
import type { IsoDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import { deleteEntry, resetDraftsFromStorage, useDrafts } from '../store/journal';
import { useStore } from '../store/store';
import { Compose } from './journal/Compose';
import { Glyph, LOCK } from './journal/parts';
import { PastColumn } from './journal/PastColumn';
import { ReadView } from './journal/ReadView';
import './nhat-ky.css';

/** Trang Nhật ký: khép lại ngày bằng một cảm xúc và vài dòng, xem lại và sửa các ngày đã viết. */
export function JournalPage() {
  const entries = useStore((s) => s.data.journal);
  const { today: td, now } = useClock();
  const drafts = useDrafts();

  /** ngày đang xem hoặc sửa; null là trang hôm nay */
  const [sel, setSel] = useState<IsoDate | null>(null);
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState<number | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    resetDraftsFromStorage(td);
    // chỉ dọn nháp quá cũ một lần khi mở trang
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Chọn ngày nào cũng phải dẫn tới một nơi hiển thị được: sau nửa đêm, sau khi xóa hoặc hoàn tác thì quay về hôm nay.
  const selDate = sel && sel !== td ? sel : null;
  const selEntry = selDate ? entries.find((e) => e.date === selDate) : undefined;
  const selDraft = selDate ? drafts[selDate] : undefined;
  const writing = selDate !== null && (editing || (!selEntry && !!selDraft && !draftIsEmpty(selDraft)));
  const reading = selDate !== null && !writing && !!selEntry;
  const shown: IsoDate | null = writing || reading ? selDate : null;
  const writeDate = shown && writing ? shown : td;

  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [shown, writing]);

  const pick = (date: IsoDate) => {
    setSel(date === td ? null : date);
    setEditing(false);
  };

  const todayEntry = entries.find((e) => e.date === td);

  return (
    <div className="pg-journal" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Nhật ký" sub={shown ? dayLabel(shown) : 'góc lặng cuối ngày'}>
        <span className="chip" title="Nhật ký chỉ lưu trên máy của bạn">
          <Glyph d={LOCK} />
          Riêng tư trên máy
        </span>
      </PageHeader>
      <div className="body">
        <PastColumn
          entries={entries}
          drafts={drafts}
          today={td}
          selected={shown}
          filter={filter}
          onFilter={setFilter}
          onPick={pick}
          onWriteFirst={() => {
            pick(td);
            requestAnimationFrame(() => mainRef.current?.querySelector<HTMLButtonElement>('.moods button')?.focus());
          }}
        />
        <section className="main" ref={mainRef} aria-label="Khép lại ngày">
          {reading && selEntry ? (
            <ReadView
              entry={selEntry}
              hasDraft={!!selDraft && draftDiffers(selDraft, selEntry, selEntry.date)}
              onBack={() => pick(td)}
              onEdit={() => setEditing(true)}
              onDelete={() => {
                deleteEntry(selEntry.date, `Đã xóa trang ${dayLabel(selEntry.date)}`);
                setSel(null);
              }}
            />
          ) : (
            <Compose
              key={writeDate}
              date={writeDate}
              isToday={writeDate === td}
              entry={writeDate === td ? todayEntry : selEntry}
              now={now}
              streakDays={streak(entries, td)}
              onLeave={() => setEditing(false)}
            />
          )}
        </section>
      </div>
    </div>
  );
}
