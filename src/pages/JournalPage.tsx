import { useSapLai } from '../ui/sapLai';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dayLabel, draftDiffers, draftIsEmpty, journalDay, streak } from '../lib/journal';
import { fmtG, periodOf, totalsOf } from '../lib/recap';
import { fromIso, WEEKDAY_NAME, WEEKDAY_SHORT, type IsoDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import { deleteEntry, resetDraftsFromStorage, useDrafts } from '../store/journal';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { Compose } from './journal/Compose';
import { Glyph, LOCK } from './journal/parts';
import { PastColumn } from './journal/PastColumn';
import { ReadView } from './journal/ReadView';
import { useHuong, useTruot } from '../ui/truot';
import './recap/base.css';
import './nhat-ky.css';

const p2 = (n: number) => String(n).padStart(2, '0');
const wd = (d: IsoDate) => (fromIso(d).getDay() + 6) % 7;
const dm = (d: IsoDate) => `${p2(fromIso(d).getDate())}/${p2(fromIso(d).getMonth() + 1)}`;

/** Trang Nhật ký cho cả máy tính và điện thoại: khép lại ngày bằng một cảm xúc và vài dòng, xem lại và sửa các ngày đã viết. */
export function JournalPage() {
  const data = useStore((s) => s.data);
  const entries = data.journal;
  const signedIn = useAuth((s) => Boolean(s.user));
  const { today: clockToday, now } = useClock();
  // trước 4 giờ sáng vẫn là ngày hôm qua (đang khuya, chưa đi ngủ), để chữ đang gõ không bị đổi sang trang mới
  const td = journalDay(clockToday, now);
  const drafts = useDrafts();

  /** ngày đang xem hoặc sửa; null là trang hôm nay */
  const [sel, setSel] = useState<IsoDate | null>(null);
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState<number | null>(null);
  const [peek, setPeek] = useState<IsoDate | null>(null);
  /** điện thoại (đợt wow 21/12): tab Hôm nay (viết) và Đã viết (lịch tâm trạng, các ngày trước) */
  const [tab, setTab] = useState<'viet' | 'da'>('viet');
  const rootRef = useRef<HTMLDivElement>(null);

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
    if (rootRef.current) rootRef.current.scrollTop = 0;
  }, [shown, writing]);

  const pick = (date: IsoDate) => {
    setSel(date === td ? null : date);
    setPeek(date);
    setTab('viet');
    // ngày đã qua chưa có trang nào: mở thẳng khung viết bù
    setEditing(date !== td && !entries.some((e) => e.date === date));
  };
  const goToday = () => {
    setSel(null);
    setEditing(false);
    setPeek(null);
  };

  const todayEntry = entries.find((e) => e.date === td);

  // Esc rời khỏi trang ngày cũ đang viết hoặc sửa, nếu chưa có gì dở dang
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      if (!selDate) return;
      const d = drafts[selDate];
      if (d && draftDiffers(d, selEntry, selDate)) return;
      goToday();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // dòng tóm tắt ngày hôm nay: 3 việc · 1g20 · 3/5 thói quen
  const summary = useMemo(() => {
    const t = totalsOf(data, periodOf('ngay', td, 0), td);
    if (!t.any) return null;
    return `${t.done} việc · ${fmtG(t.minutes)}${t.habitTotal ? ` · ${t.habitMet}/${t.habitTotal} thói quen` : ''}`;
  }, [data, td]);

  const title = (d: IsoDate) => `${WEEKDAY_NAME[wd(d)]} ${dm(d)}`;
  const short = (d: IsoDate) => `${WEEKDAY_SHORT[wd(d)]} ${dm(d)}`;
  const writeTitle = writeDate === td ? `${td === clockToday ? 'Hôm nay' : 'Đêm qua'} · ${short(td)}` : `${entries.some((e) => e.date === writeDate) ? 'Sửa' : 'Viết bù'} ${short(writeDate)}`;

  const vung = useRef<HTMLDivElement>(null);
  useTruot(vung, tab, useHuong(tab === 'viet' ? 0 : 1));
  const trai = useRef<HTMLDivElement>(null);
  useTruot(trai, `${reading ? 'doc' : 'viet'}:${reading ? selDate : writeDate}`);
  useSapLai(rootRef);
  return (
    <div className="v2pg pg-journal" ref={rootRef}>
      <div className="v2in">
        <header className="vHead">
          <h1>Nhật ký</h1>
          <p className="lock" title={signedIn ? 'Nhật ký được đồng bộ riêng tư trong tài khoản của bạn' : 'Nhật ký chỉ lưu trên máy của bạn'}>
            <Glyph d={LOCK} size={15} />
            Chỉ bạn đọc · Trợ lý không xem
          </p>
          <div className="nkTabs" role="tablist" aria-label="Nhật ký">
            <button type="button" role="tab" aria-selected={tab === 'viet'} onClick={() => setTab('viet')}>
              {shown ? 'Đang xem' : 'Hôm nay'}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'da'} onClick={() => setTab('da')}>
              Đã viết
            </button>
          </div>
        </header>
        <div style={{ height: 16 }} />
        <div className="vPanel">
          <div ref={vung} className="vCols" data-tab={tab}>
            <div ref={trai} aria-label="Khép lại ngày">
              {reading && selEntry ? (
                <ReadView
                  entry={selEntry}
                  title={title(selEntry.date)}
                  hasDraft={!!selDraft && draftDiffers(selDraft, selEntry, selEntry.date)}
                  onBack={goToday}
                  onEdit={() => setEditing(true)}
                  onDelete={() => {
                    deleteEntry(selEntry.date, `Đã xóa trang ${dayLabel(selEntry.date)}`);
                    goToday();
                  }}
                />
              ) : (
                <Compose
                  key={writeDate}
                  date={writeDate}
                  isToday={writeDate === td}
                  entry={writeDate === td ? todayEntry : selEntry}
                  streakDays={streak(entries, td)}
                  title={writeTitle}
                  summary={writeDate === td ? summary : null}
                  onLeave={() => setEditing(false)}
                  onBack={goToday}
                />
              )}
            </div>
            <div>
              <PastColumn entries={entries} drafts={drafts} today={td} selected={shown} peek={peek} onPeek={setPeek} filter={filter} onFilter={setFilter} onPick={pick} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
