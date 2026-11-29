import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { dayLabel, draftDiffers, draftIsEmpty, streak } from '../lib/journal';
import { addDays, type IsoDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import { deleteEntry, resetDraftsFromStorage, useDrafts } from '../store/journal';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { Compose } from './journal/Compose';
import { Glyph, LOCK } from './journal/parts';
import { PastColumn } from './journal/PastColumn';
import { ReadView } from './journal/ReadView';
import './nhat-ky.css';

/** Trang Nhật ký: khép lại ngày bằng một cảm xúc và vài dòng, xem lại và sửa các ngày đã viết. */
export function JournalPage() {
  const entries = useStore((s) => s.data.journal);
  const signedIn = useAuth((s) => Boolean(s.user));
  const { today: clockToday, now } = useClock();
  // trước 4 giờ sáng vẫn là ngày hôm qua (đang khuya, chưa đi ngủ), để chữ đang gõ không bị đổi sang trang mới
  const td = now < 240 ? addDays(clockToday, -1) : clockToday;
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
    // ngày đã qua chưa có trang nào: mở thẳng khung viết bù
    setEditing(date !== td && !entries.some((e) => e.date === date));
  };

  const todayEntry = entries.find((e) => e.date === td);

  // Esc rời khỏi trang ngày cũ đang viết hoặc sửa, nếu chưa có gì dở dang
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      if (!selDate) return;
      const d = drafts[selDate];
      if (d && draftDiffers(d, selEntry, selDate)) return;
      setSel(null);
      setEditing(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return (
    <div className="pg-journal" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Nhật ký" sub={shown ? dayLabel(shown) : 'góc lặng cuối ngày'}>
        <span className="chip" title={signedIn ? 'Nhật ký được đồng bộ riêng tư trong tài khoản của bạn' : 'Nhật ký chỉ lưu trên máy của bạn'}>
          <Glyph d={LOCK} />
          {signedIn ? 'Đồng bộ riêng tư' : 'Riêng tư trên máy'}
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
