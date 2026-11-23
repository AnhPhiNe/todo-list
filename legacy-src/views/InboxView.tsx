import { useState } from 'react';
import type { InboxItem, Priority } from '../types';
import { PRIO_LABEL, PRIO_ORD } from '../utils/dates';
import { Ic } from '../components/IconSprite';

const DUR_OPTS = [15, 25, 30, 45, 60] as const;

export function InboxView({
  items,
  onAddInbox,
  onDeleteInbox,
  onScheduleItem,
  onScheduleAllToday,
}: {
  items: InboxItem[];
  onAddInbox: (text: string, note: string, prio: Priority, duration: number) => void;
  onDeleteInbox: (id: number) => void;
  onScheduleItem: (id: number, targetOffset: 0 | 1) => void;
  onScheduleAllToday: () => void;
}) {
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [prio, setPrio] = useState<Priority>('mid');
  const [dur, setDur] = useState<number>(30);
  const [onlyHigh, setOnlyHigh] = useState(false);

  const sorted = [...items]
    .filter((x) => (!onlyHigh ? true : x.prio === 'high'))
    .sort((a, b) => PRIO_ORD[a.prio] - PRIO_ORD[b.prio] || b.id - a.id);

  const hiCnt = items.filter((x) => x.prio === 'high').length;
  const pDot = prio === 'high' ? 'var(--coral)' : prio === 'mid' ? 'var(--mid)' : 'var(--mute)';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    onAddInbox(clean, note.trim(), prio, dur);
    setText('');
    setNote('');
  };

  return (
    <section className="sec-view fade-in" aria-label="Hộp việc chưa xếp lịch">
      <div className="sec-h">
        <div>
          <h2>Hộp việc (Inbox)</h2>
          <p>Ghi nhanh mọi ý tưởng chợt nhớ mà chưa cần chọn giờ — khi sẵn sàng chỉ cần 1 chạm để đẩy vào lịch</p>
        </div>

        <div className="ctrl-row">
          {items.length > 0 && (
            <button
              type="button"
              className="ibx-ai-all-btn"
              onClick={onScheduleAllToday}
              title="Tự động xếp toàn bộ việc trong hộp vào các khung giờ còn trống hôm nay"
            >
              <Ic name="sparkles" /> Đưa tất cả vào Hôm nay (AI xếp giờ)
            </button>
          )}
        </div>
      </div>

      <div className="ibx-sheet">
        {/* 2-TIER CAPTURE BOX */}
        <form className="ibx-form" onSubmit={handleSubmit}>
          <div className="ibx-form-main">
            <span className="qa-plus" aria-hidden="true">
              <Ic name="plus" />
            </span>
            <input
              type="text"
              className="ibx-inp"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ghi nhanh một việc hoặc ý tưởng chưa xếp giờ..."
              maxLength={90}
              autoComplete="off"
            />
          </div>
          <input
            type="text"
            className="ibx-note-inp"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú ngắn (tùy chọn)..."
            maxLength={140}
            autoComplete="off"
          />
          <div className="ibx-form-bar">
            <div className="qa-opts">
              <button
                type="button"
                className={`qa-chip ${prio === 'high' ? 'is-hi' : ''}`}
                onClick={() => setPrio((p) => (p === 'high' ? 'mid' : p === 'mid' ? 'low' : 'high'))}
              >
                <span className="dot" style={{ background: pDot }} />
                {PRIO_LABEL[prio]}
              </button>
              <button
                type="button"
                className="qa-chip tnum"
                onClick={() => {
                  const idx = DUR_OPTS.indexOf(dur as (typeof DUR_OPTS)[number]);
                  setDur(DUR_OPTS[(idx + 1) % DUR_OPTS.length]);
                }}
              >
                <Ic name="clock" />
                Dự kiến {dur}p
              </button>
            </div>
            <button type="submit" className="qa-submit" disabled={!text.trim()}>
              Lưu vào Hộp
            </button>
          </div>
        </form>

        {/* FILTER STRIP */}
        <div className="ibx-ribbon">
          <div className="ptabs">
            <button type="button" className={`ptab ${!onlyHigh ? 'on' : ''}`} onClick={() => setOnlyHigh(false)}>
              Tất cả <span className="tnum">({items.length})</span>
            </button>
            <button type="button" className={`ptab ${onlyHigh ? 'on' : ''}`} onClick={() => setOnlyHigh(true)}>
              Ưu tiên cao <span className="tnum">({hiCnt})</span>
            </button>
          </div>
          <span className="ibx-hint">Mẹo: Nhấn <b>→ Hôm nay</b> sẽ tự tìm khung giờ trống tiếp theo không bị trùng</span>
        </div>

        {/* ITEMS LIST */}
        <div className="ibx-list">
          {sorted.length > 0 ? (
            sorted.map((item) => {
              const dotColor =
                item.prio === 'high' ? 'var(--coral)' : item.prio === 'mid' ? 'var(--mid)' : '#8ea598';
              return (
                <div key={item.id} className="ibx-row">
                  <span className="ibx-dot" style={{ borderColor: dotColor }} aria-hidden="true" />
                  <div className="ibx-body">
                    <div className="ibx-title-line">
                      <b>{item.text}</b>
                      <span className="ibx-dur tnum">{item.duration || 30}p</span>
                      {item.prio === 'high' && <span className="ibx-hi-tag">Ưu tiên</span>}
                    </div>
                    {item.note && <p className="ibx-note">{item.note}</p>}
                  </div>
                  <div className="ibx-acts">
                    <button
                      type="button"
                      className="ibx-act-btn primary"
                      onClick={() => onScheduleItem(item.id, 0)}
                      title="Đẩy vào danh sách Việc hôm nay tại khung giờ trống gần nhất"
                    >
                      <Ic name="arrow-r" /> Hôm nay
                    </button>
                    <button
                      type="button"
                      className="ibx-act-btn"
                      onClick={() => onScheduleItem(item.id, 1)}
                      title="Đẩy sang lịch Ngày mai"
                    >
                      Ngày mai
                    </button>
                    <button
                      type="button"
                      className="insp-ic-btn danger"
                      onClick={() => onDeleteInbox(item.id)}
                      aria-label="Xóa khỏi hộp việc"
                      title="Xóa khỏi hộp việc"
                    >
                      <Ic name="trash" />
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="ibx-empty">
              <span className="insp-empty-ic">
                <Ic name="inbox" />
              </span>
              <b>Hộp việc đang sạch bóng!</b>
              <p>Mọi ý tưởng đã được đưa vào lịch trình hoặc hoàn thành. Gõ phía trên bất cứ khi nào bạn chợt nhớ việc mới.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
